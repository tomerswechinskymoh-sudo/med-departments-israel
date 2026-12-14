import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { correctionSchema, type CorrectionValues } from '@/lib/department-correction-fields';
import { CorrectionError, lockDepartment, recordCorrection, reapplyCorrections } from './corrections';
import { escapeHtml, getBaseUrl, sendTransactionalEmail } from '@/lib/services/email';
import { correctionProtectionEnds, IMPORT_POLICY_KEY, importPolicyContext, importResponseFields } from '@/lib/department-correction-policy';
import { lastDepartmentEditor } from './last-editor';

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
  const now = new Date();
  const overrides = await tx.departmentFieldOverride.findMany({ where: { departmentId }, include: { review: { select: { createdAt: true } } } });
  // Missing/blank cells are not newer data. Keep the last saved value until a
  // subsequent upload actually supplies a replacement for that field.
  const replaced = overrides.filter(row => !absentFromFile && row.fieldKey in incoming && incoming[row.fieldKey] !== null && incoming[row.fieldKey] !== '' && correctionProtectionEnds(row.review.createdAt) <= now);
  if (replaced.length) await tx.departmentFieldOverride.deleteMany({ where: { departmentId, fieldKey: { in: replaced.map(row => row.fieldKey) } } });
  const retained = overrides.filter(row => !replaced.includes(row));
  const editor = await lastDepartmentEditor(tx, departmentId);
  if (!overrides.length && !editor) return;
  await tx.departmentImportReview.updateMany({ where: { departmentId, status: { in: ['PENDING', 'IMPORTED'] }, batchId: { not: batchId } }, data: { status: 'SUPERSEDED', resolvedAt: now } });
  // One message per department/upload, only to its latest department editor.
  // The edit history survives expiration, so later imports still notify them.
  if (editor && !await tx.departmentImportReview.findFirst({ where: { batchId, departmentId }, select: { id: true } })) {
    await tx.departmentImportReview.create({ data: {
      batchId, departmentId, recipientUserId: editor.userId, absentFromFile,
      status: retained.length ? 'PENDING' : 'IMPORTED',
      currentValues: json(Object.fromEntries(overrides.map(row => [row.fieldKey, row.value]))),
      importedValues: json(Object.fromEntries(overrides.filter(row => row.fieldKey in incoming).map(row => [row.fieldKey, incoming[row.fieldKey]]))),
      versions: json({ ...Object.fromEntries(retained.map(row => [row.fieldKey, overrideVersion(row)])), [IMPORT_POLICY_KEY]: {
        lastEditorUpdateAt: editor.editedAt.toISOString(), retainedFields: retained.map(row => row.fieldKey), replacedFields: replaced.map(row => row.fieldKey),
      } }),
    } });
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
    const fields = importResponseFields(review.currentValues as object, review.versions);
    if (JSON.stringify(fields.sort()) !== JSON.stringify(Object.keys(actions).sort())) throw new CorrectionError(400, 'יש לבחור פעולה לכל אחד מהשדות.');
    const overrides = await tx.departmentFieldOverride.findMany({ where: { departmentId: review.departmentId, fieldKey: { in: fields } } });
    if (overrides.length !== fields.length || overrides.some(row => overrideVersion(row) !== (review.versions as Record<string, string>)[row.fieldKey])) throw new CorrectionError(409, 'הנתונים השתנו מאז משלוח המייל. הנתונים העדכניים נשמרו; אפשר לעדכן אותם בעמוד עריכת המחלקה.');
    const incoming = review.importedValues as CorrectionValues;
    const changes: CorrectionValues = {};
    for (const field of fields) {
      if (actions[field] === 'IMPORT') {
        if (!(field in incoming)) throw new CorrectionError(400, 'אין בקובץ ערך זמין לשדה שנבחר.');
        changes[field] = incoming[field];
      } else if (actions[field] === 'KEEP') changes[field] = (review.currentValues as CorrectionValues)[field];
      else throw new CorrectionError(400, 'בחירה לא תקינה.');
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
  const rows = await db.departmentImportReview.findMany({ where: { ...(batchId ? { batchId } : {}), status: { in: ['PENDING', 'IMPORTED'] }, OR: [{ emailState: { in: ['PENDING', 'FAILED'] } }, { emailState: 'SENDING', emailLeaseAt: { lt: new Date(Date.now() - 5 * 60_000) } }] }, orderBy: { createdAt: 'asc' } });
  let sent = 0, failed = 0, skipped = 0;
  for (const row of rows) {
    if (sent + failed > 0) await new Promise(resolve => setTimeout(resolve, 600));
    const claim = await db.departmentImportReview.updateMany({ where: { id: row.id, status: row.status, emailState: row.emailState, emailAttempts: row.emailAttempts }, data: { emailState: 'SENDING', emailLeaseAt: new Date(), emailAttempts: { increment: 1 } } });
    if (!claim.count) continue;
    try {
      const recipient = await db.user.findUnique({ where: { id: row.recipientUserId }, select: { email: true } });
      const latestEditor = await lastDepartmentEditor(db, row.departmentId);
      if (!recipient || latestEditor?.userId !== row.recipientUserId || !await canRespondToImport(db, row.recipientUserId, row.departmentId)) {
        await db.departmentImportReview.update({ where: { id: row.id }, data: { emailState: 'SKIPPED', lastEmailError: 'הנמען אינו העורך האחרון או שאין לו הרשאת עריכה פעילה; נדרש טיפול מנהל.' } }); skipped++; continue;
      }
      const department = await db.department.findUniqueOrThrow({ where: { id: row.departmentId }, select: { name: true, institution: { select: { name: true } } } });
      const url = `${getBaseUrl()}/my-departments/import-updates/${row.id}`;
      const label = `${department.institution.name} · ${department.name}`;
      const context = importPolicyContext(row.versions);
      const editedAt = new Date(context?.lastEditorUpdateAt ?? latestEditor.editedAt);
      const lastEditDate = editedAt.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' });
      const lines = [
        `משרד הבריאות עדכן את נתוני ${label} באתר התמחות.org.`,
        `העדכון האחרון של המחלקה בידי בכיר: ${lastEditDate}.`,
        'אנחנו מזמינים אותך לעיין בנתונים ולעדכן את פרטי המחלקה אם יש צורך.',
        'עריכה שמורה גוברת על נתוני הקובץ למשך שנתיים מתאריך העריכה. לאחר שנתיים נתון חדש בקובץ גובר על העריכה. שדה שלא נמסר בקובץ נשמר.',
        ...(context?.replacedFields.length ? ['נתונים שעריכתם בוצעה לפני שנתיים או יותר הוחלפו לפי הקובץ החדש; אפשר לעיין בשינויים ולעדכן מחדש.'] : []),
        ...(row.absentFromFile ? ['המחלקה אינה מופיעה בקובץ החדש; העריכות השמורות לא הוחלפו.'] : []),
        'נדרשת התחברות לחשבון בעל הרשאת עריכה.',
      ];
      const text = [...lines, url].join('\n');
      const result = await sendTransactionalEmail({ to: recipient.email, subject: `משרד הבריאות עדכן את נתוני המחלקה — ${label}`, text, html: `<div dir="rtl">${lines.map(line => `<p>${escapeHtml(line)}</p>`).join('')}<p><a href="${escapeHtml(url)}">לעיון בעדכון ולעריכת המחלקה</a></p></div>`, idempotencyKey: `department-import-${row.id}` });
      if (!result.delivered) throw new Error('Email provider did not deliver');
      await db.departmentImportReview.update({ where: { id: row.id }, data: { emailState: 'SENT', emailSentAt: new Date(), lastEmailError: null } }); sent++;
    } catch {
      await db.departmentImportReview.update({ where: { id: row.id }, data: { emailState: 'FAILED', lastEmailError: 'שליחת המייל נכשלה. הנתונים נשמרו וניתן לנסות שוב מפאנל הניהול.' } }); failed++;
    }
  }
  return { sent, failed, skipped, remaining: await db.departmentImportReview.count({ where: { ...(batchId ? { batchId } : {}), status: { in: ['PENDING', 'IMPORTED'] }, emailState: 'PENDING' } }) };
}
