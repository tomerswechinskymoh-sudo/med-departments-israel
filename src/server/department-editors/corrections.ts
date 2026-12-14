import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { correctionLabels, correctionSchema, type CorrectionValues } from '@/lib/department-correction-fields';
import { editableMetricDefinitions, editorMetricValue } from '@/lib/department-editor-fields';
import { permanentDepartmentDisplay, permanentDepartmentDataSelect } from '@/lib/permanent-departments';

type Tx = Prisma.TransactionClient;
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const jsonValue = (value: unknown) => value === null ? Prisma.JsonNull : json(value);
export class CorrectionError extends Error { constructor(public status: number, message: string) { super(message); } }
export async function lockDepartment(tx: Tx, departmentId: string) {
  await tx.$queryRaw`SELECT id FROM "Department" WHERE id = ${departmentId} FOR UPDATE`;
}
export async function departmentValues(tx: Tx, departmentId: string): Promise<CorrectionValues> {
  const record = await tx.department.findUniqueOrThrow({ where: { id: departmentId }, include: { metrics: true, fieldOverrides: permanentDepartmentDataSelect.fieldOverrides } });
  const d = permanentDepartmentDisplay(record);
  const values: CorrectionValues = {};
  for (const field of Object.keys(correctionLabels)) {
    values[field] = field in editableMetricDefinitions ? editorMetricValue(d.metrics, field as keyof typeof editableMetricDefinitions) : (d as unknown as CorrectionValues)[field];
  }
  values.residentsCount = d.residentsCount;
  return values;
}
export async function applyCorrectionValues(tx: Tx, departmentId: string, values: CorrectionValues) {
  const data: Record<string, unknown> = { updatedAt: new Date() };
  for (const [field, raw] of Object.entries(values)) {
    if (!correctionLabels[field]) continue;
    if (!(field in editableMetricDefinitions) || field === 'residentsCount') data[field] = raw;
    const definition = editableMetricDefinitions[field as keyof typeof editableMetricDefinitions];
    if (!definition) continue;
    const numbers = typeof raw === 'string' ? raw.split(/[-–]/).map(Number) : null;
    const value = numbers ? numbers.reduce((a, b) => a + b, 0) / numbers.length : raw as number | null;
    const metric = { value, rawValue: raw === null ? null : String(raw), unit: definition.unit, sourceNotes: 'נתון שעודכן על ידי עורך מורשה של המחלקה', lastUpdated: new Date() };
    await tx.departmentMetric.updateMany({ where: { departmentId, metricKey: { in: [...definition.aliases] } }, data: metric });
    await tx.departmentMetric.upsert({ where: { departmentId_metricKey: { departmentId, metricKey: definition.key } }, create: { departmentId, metricKey: definition.key, label: definition.label, ...metric }, update: metric });
  }
  return tx.department.update({ where: { id: departmentId }, data });
}
async function invalidateImportChecks(tx: Tx, departmentId: string, fields: string[]) {
  const pending = await tx.departmentImportReview.findMany({ where: { departmentId, status: 'PENDING' }, select: { id: true, versions: true } });
  const ids = pending.filter(row => fields.some(field => field in (row.versions as object))).map(row => row.id);
  if (ids.length) await tx.departmentImportReview.updateMany({ where: { id: { in: ids } }, data: { status: 'UPDATED', resolvedAt: new Date() } });
}
export async function recordCorrection(tx: Tx, userId: string, departmentId: string, changes: CorrectionValues, approvedBy?: string) {
  await lockDepartment(tx, departmentId);
  const before = await departmentValues(tx, departmentId);
  const fields = Object.keys(changes);
  const previousOverrides = await tx.departmentFieldOverride.findMany({ where: { departmentId, fieldKey: { in: fields } } });
  const review = await tx.departmentEditReview.create({ data: {
    departmentId, submittedByUserId: userId,
    previousValues: json(Object.fromEntries(fields.map(key => [key, before[key] ?? null]))), previousOverrides: json(previousOverrides), changes: json(changes),
    ...(approvedBy ? { status: 'APPROVED', reviewedByUserId: approvedBy, reviewedAt: new Date(), finalChanges: json(changes) } : {}),
  } });
  for (const [fieldKey, value] of Object.entries(changes)) {
    await tx.departmentFieldOverride.upsert({ where: { departmentId_fieldKey: { departmentId, fieldKey } }, create: { departmentId, fieldKey, value: jsonValue(value), editedByUserId: userId, reviewId: review.id }, update: { value: jsonValue(value), editedByUserId: userId, reviewId: review.id, revision: { increment: 1 } } });
  }
  await applyCorrectionValues(tx, departmentId, changes);
  await invalidateImportChecks(tx, departmentId, fields);
  return review;
}
export async function reapplyCorrections(tx: Tx, departmentId: string) {
  const overrides = await tx.departmentFieldOverride.findMany({ where: { departmentId } });
  if (overrides.length) await applyCorrectionValues(tx, departmentId, Object.fromEntries(overrides.map(row => [row.fieldKey, row.value])) as CorrectionValues);
  return overrides;
}
export async function reviewCorrection(adminId: string, id: string, version: string, decision: 'APPROVE' | 'REJECT', proposed?: unknown) {
  return prisma.$transaction(async tx => {
    const admin = await tx.user.findUnique({ where: { id: adminId }, select: { roleKey: true, verificationStatus: true } });
    if (admin?.roleKey !== 'ADMIN' || admin.verificationStatus === 'REJECTED') throw new CorrectionError(403, 'גישה נדחתה.');
    const reference = await tx.departmentEditReview.findUniqueOrThrow({ where: { id } });
    await lockDepartment(tx, reference.departmentId);
    const review = await tx.departmentEditReview.findUniqueOrThrow({ where: { id } });
    if (review.status !== 'PENDING_REVIEW') throw new CorrectionError(409, 'התיקון כבר טופל ונשמר ביומן העריכות. אין צורך לאשר אותו שוב.');
    if (review.updatedAt.toISOString() !== version) throw new CorrectionError(409, 'התיקון השתנה. רעננו את העמוד.');
    const fields = Object.keys(review.changes as object);
    const active = await tx.departmentFieldOverride.findMany({ where: { departmentId: review.departmentId, fieldKey: { in: fields }, reviewId: id } });
    const activeFields = active.map(row => row.fieldKey).sort();
    if (!active.length || (proposed && JSON.stringify(Object.keys(proposed as object).sort()) !== JSON.stringify(activeFields))) throw new CorrectionError(409, 'נשמר תיקון חדש יותר. יש לבדוק את התיקון העדכני כדי לא לדרוס אותו.');
    if (decision === 'REJECT') {
      for (const row of active) {
        const previous = (review.previousOverrides as unknown as { fieldKey: string; value: unknown; editedByUserId: string; reviewId: string }[]).find(p => p.fieldKey === row.fieldKey);
        const where = { departmentId_fieldKey: { departmentId: row.departmentId, fieldKey: row.fieldKey } };
        if (previous) {
          await tx.departmentFieldOverride.update({ where, data: { value: jsonValue(previous.value), editedByUserId: previous.editedByUserId, reviewId: previous.reviewId, revision: { increment: 1 } } });
          // A previous multi-field review may have been rejected for its other
          // active fields. Restoring this field reopens it for an explicit review.
          await tx.departmentEditReview.updateMany({ where: { id: previous.reviewId, status: 'REJECTED' }, data: { status: 'PENDING_REVIEW', reviewedByUserId: null, reviewedAt: null } });
        }
        else await tx.departmentFieldOverride.delete({ where });
      }
      await applyCorrectionValues(tx, review.departmentId, Object.fromEntries(activeFields.map(key => [key, (review.previousValues as CorrectionValues)[key]])));
    } else {
      const changes = correctionSchema.parse(proposed ?? Object.fromEntries(activeFields.map(key => [key, (review.changes as CorrectionValues)[key]]))) as CorrectionValues;
      if (JSON.stringify(Object.keys(changes).sort()) !== JSON.stringify(activeFields)) throw new CorrectionError(400, 'יש לבדוק רק את השדות שבתיקון זה.');
      for (const row of active.filter(row => JSON.stringify(row.value) !== JSON.stringify(changes[row.fieldKey]))) await tx.departmentFieldOverride.update({ where: { departmentId_fieldKey: { departmentId: row.departmentId, fieldKey: row.fieldKey } }, data: { value: jsonValue(changes[row.fieldKey]), revision: { increment: 1 } } });
      await applyCorrectionValues(tx, review.departmentId, changes);
      await tx.departmentEditReview.update({ where: { id }, data: { finalChanges: json({ ...(review.finalChanges as object ?? review.changes as object), ...changes }) } });
    }
    const changedFields = decision === "REJECT" ? activeFields : active.filter(row => JSON.stringify(row.value) !== JSON.stringify((proposed as CorrectionValues | undefined ?? review.changes as CorrectionValues)[row.fieldKey])).map(row => row.fieldKey);
    await invalidateImportChecks(tx, review.departmentId, changedFields);
    await tx.departmentEditReview.update({ where: { id }, data: { status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', reviewedByUserId: adminId, reviewedAt: new Date() } });
    await tx.auditLog.create({ data: { actorUserId: adminId, action: `department_correction.${decision.toLowerCase()}`, entityType: 'Department', entityId: review.departmentId, metadata: { reviewId: id, ...(decision === 'APPROVE' ? { values: json(proposed ?? review.changes) } : {}) } } });
    return review.departmentId;
  }, { timeout: 30000, maxWait: 10000 });
}
