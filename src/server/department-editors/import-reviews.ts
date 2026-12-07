import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { correctionSchema, type CorrectionValues } from '@/lib/department-correction-fields';
import { CorrectionError, lockDepartment, recordCorrection, reapplyCorrections } from './corrections';
import { escapeHtml, getBaseUrl, sendTransactionalEmail } from '@/lib/services/email';

type Tx = Prisma.TransactionClient;
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
export const overrideVersion = (row: { reviewId: string; revision: number }) => `${row.reviewId}:${row.revision}`;
export async function canRespondToImport(tx: Pick<Tx, 'user' | 'departmentEditorGrant'>, userId: string, departmentId: string) {
  const user = await tx.user.findUnique({ where: { id: userId }, select: { roleKey: true, verificationStatus: true } });
  return Boolean(user && user.verificationStatus !== 'REJECTED' && (user.roleKey === 'ADMIN' || await tx.departmentEditorGrant.findFirst({ where: { userId, departmentId, active: true } })));
}

// Called inside the import row transaction, after reading the new source and
// before commit. The imported file remains in DataImportBatch as source evidence.
export async function preserveDepartmentImport(tx: Tx, departmentId: string, batchId: string, incoming: CorrectionValues, absentFromFile = false) {
  const overrides = await tx.departmentFieldOverride.findMany({ where: { departmentId } });
  for (const recipientUserId of new Set(overrides.map(row => row.editedByUserId))) {
    const owned = overrides.filter(row => row.editedByUserId === recipientUserId);
    await tx.departmentImportReview.updateMany({ where: { departmentId, recipientUserId, status: 'PENDING', batchId: { not: batchId } }, data: { status: 'SUPERSEDED', resolvedAt: new Date() } });
    await tx.departmentImportReview.upsert({ where: { batchId_departmentId_recipientUserId: { batchId, departmentId, recipientUserId } }, create: {
      batchId, departmentId, recipientUserId, absentFromFile,
      currentValues: json(Object.fromEntries(owned.map(row => [row.fieldKey, row.value]))),
      importedValues: json(Object.fromEntries(owned.filter(row => row.fieldKey in incoming).map(row => [row.fieldKey, incoming[row.fieldKey]]))),
      versions: json(Object.fromEntries(owned.map(row => [row.fieldKey, overrideVersion(row)]))),
    }, update: {} });
  }
  await reapplyCorrections(tx, departmentId);
}

export async function respondToImport(userId: string, id: string, actions: Record<string, 'KEEP' | 'IMPORT'>) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const reference = await tx.departmentImportReview.findUniqueOrThrow({ where: { id } });
    if (reference.recipientUserId !== userId || !await canRespondToImport(tx, userId, reference.departmentId)) throw new CorrectionError(403, 'אין הרשאה לאישור זה.');
    await lockDepartment(tx, reference.departmentId);
    const review = await tx.departmentImportReview.findUniqueOrThrow({ where: { id } });
    if (review.status !== 'PENDING') throw new CorrectionError(409, 'הבקשה כבר טופלה או הוחלפה בייבוא חדש.');
    const fields = Object.keys(review.currentValues as object);
    if (JSON.stringify(fields.sort()) !== JSON.stringify(Object.keys(actions).sort())) throw new CorrectionError(400, 'יש לבחור פעולה לכל אחד מהשדות.');
    const overrides = await tx.departmentFieldOverride.findMany({ where: { departmentId: review.departmentId, fieldKey: { in: fields } } });
    if (overrides.length !== fields.length || overrides.some(row => overrideVersion(row) !== (review.versions as Record<string, string>)[row.fieldKey])) throw new CorrectionError(409, 'הנתונים השתנו מאז משלוח המייל. הנתונים העדכניים נשמרו; אפשר לעדכן אותם בעמוד עריכת המחלקה.');
    const incoming = review.importedValues as CorrectionValues;
    const changes: CorrectionValues = {};
    for (const field of fields) {
      if (actions[field] === 'IMPORT') {
        if (!(field in incoming)) throw new CorrectionError(400, 'אין בקובץ ערך זמין לשדה שנבחר.');
        changes[field] = incoming[field];
      } else if (actions[field] !== 'KEEP') throw new CorrectionError(400, 'בחירה לא תקינה.');
    }
    if (Object.keys(changes).length) {
      const parsed = correctionSchema.safeParse(changes);
      if (!parsed.success) throw new CorrectionError(400, 'נתון בקובץ אינו בפורמט תקין. אפשר לתקן אותו בעמוד עריכת המחלקה.');
      await recordCorrection(tx, userId, review.departmentId, parsed.data);
    }
    await tx.departmentImportReview.update({ where: { id }, data: { status: 'RESPONDED', response: json(actions), resolvedAt: new Date() } });
    await tx.auditLog.create({ data: { actorUserId: userId, action: 'department_import.responded', entityType: 'Department', entityId: review.departmentId, metadata: { importReviewId: id, batchId: review.batchId, actions } } });
    return review.departmentId;
  }, { timeout: 30000, maxWait: 10000 });
}

export async function sendDepartmentImportEmails(db: Prisma.TransactionClient | typeof prisma = prisma, batchId?: string) {
  const rows = await db.departmentImportReview.findMany({ where: { ...(batchId ? { batchId } : {}), status: 'PENDING', OR: [{ emailState: { in: ['PENDING', 'FAILED'] } }, { emailState: 'SENDING', emailLeaseAt: { lt: new Date(Date.now() - 5 * 60_000) } }] }, orderBy: { createdAt: 'asc' } });
  let sent = 0, failed = 0, skipped = 0;
  for (const row of rows) {
    if (sent + failed > 0) await new Promise(resolve => setTimeout(resolve, 600));
    const claim = await db.departmentImportReview.updateMany({ where: { id: row.id, status: 'PENDING', emailState: row.emailState, emailAttempts: row.emailAttempts }, data: { emailState: 'SENDING', emailLeaseAt: new Date(), emailAttempts: { increment: 1 } } });
    if (!claim.count) continue;
    try {
      const recipient = await db.user.findUnique({ where: { id: row.recipientUserId }, select: { email: true } });
      if (!recipient || !await canRespondToImport(db, row.recipientUserId, row.departmentId)) {
        await db.departmentImportReview.update({ where: { id: row.id }, data: { emailState: 'SKIPPED', lastEmailError: 'אין לנמען הרשאת עריכה פעילה; נדרש טיפול מנהל.' } }); skipped++; continue;
      }
      const department = await db.department.findUniqueOrThrow({ where: { id: row.departmentId }, select: { name: true, institution: { select: { name: true } } } });
      const url = `${getBaseUrl()}/my-departments/import-updates/${row.id}`;
      const label = `${department.institution.name} · ${department.name}`;
      const text = `הועלה קובץ נתונים חדש לאתר התמחות.org עבור ${label}. האם הנתונים שעדכנת במחלקה עדיין העדכניים ביותר?\nהנתונים שהזנת נשארו באתר. בקישור אפשר להשוות לנתוני הקובץ, לאשר שהנתון הקיים עדיין נכון, לערוך אותו או לבחור את נתון הקובץ. נדרשת התחברות לחשבון בעל ההרשאה.\n${row.absentFromFile ? 'המחלקה אינה מופיעה בקובץ החדש; התיקונים הידניים נשמרו.\n' : ''}${url}`;
      const result = await sendTransactionalEmail({ to: recipient.email, subject: `בדיקת עדכניות נתוני המחלקה — ${label}`, text, html: `<div dir="rtl"><p>${escapeHtml(text.split('\n')[0])}</p><p>הנתונים שהזנת נשארו באתר. אפשר לאשר שהם עדיין עדכניים, לערוך אותם או לאמץ את נתוני הקובץ החדש.</p>${row.absentFromFile ? '<p>המחלקה אינה מופיעה בקובץ החדש.</p>' : ''}<p><a href="${escapeHtml(url)}">להשוואה ואישור הנתונים במחלקה שלך</a></p><p>נדרשת התחברות לחשבון בעל הרשאת עריכה.</p></div>`, idempotencyKey: `department-import-${row.id}` });
      if (!result.delivered) throw new Error('Email provider did not deliver');
      await db.departmentImportReview.update({ where: { id: row.id }, data: { emailState: 'SENT', emailSentAt: new Date(), lastEmailError: null } }); sent++;
    } catch {
      await db.departmentImportReview.update({ where: { id: row.id }, data: { emailState: 'FAILED', lastEmailError: 'שליחת המייל נכשלה. הנתונים נשמרו וניתן לנסות שוב מפאנל הניהול.' } }); failed++;
    }
  }
  return { sent, failed, skipped, remaining: await db.departmentImportReview.count({ where: { ...(batchId ? { batchId } : {}), status: 'PENDING', emailState: 'PENDING' } }) };
}
