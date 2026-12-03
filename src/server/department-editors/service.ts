import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { committeeSchema, departmentSaveSchema, editableMetricDefinitions, editorGrantSchema } from '@/lib/department-editor-fields';

export class EditorError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const denied = () => new EditorError(403, 'אין לך הרשאת עריכה למחלקה זו, או שההרשאה בוטלה.');
export async function canEditDepartment(userId: string, departmentId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { roleKey: true, verificationStatus: true, departmentEditorGrants: { where: { departmentId, active: true }, select: { departmentId: true } } } });
  return Boolean(user && user.verificationStatus !== 'REJECTED' && (user.roleKey === 'ADMIN' || user.departmentEditorGrants.length));
}
async function lockEditor(tx: Prisma.TransactionClient, userId: string, departmentId: string) {
  // Grant changes and saves lock the same user row: revocation cannot race a save.
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
  const user = await tx.user.findUnique({ where: { id: userId }, select: { roleKey: true, verificationStatus: true } });
  if (!user || user.verificationStatus === 'REJECTED') throw denied();
  if (user.roleKey !== 'ADMIN' && !await tx.departmentEditorGrant.findFirst({ where: { userId, departmentId, active: true } })) throw denied();
}
export async function setEditorGrant(actorUserId: string, userId: string, input: unknown) {
  const values = editorGrantSchema.parse(input);
  return prisma.$transaction(async tx => {
    const actor = await tx.user.findUnique({ where: { id: actorUserId }, select: { roleKey: true, verificationStatus: true } });
    if (actor?.roleKey !== 'ADMIN' || actor.verificationStatus === 'REJECTED') throw denied();
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user || !await tx.department.findUnique({ where: { id: values.departmentId }, select: { id: true } })) throw new EditorError(404, 'המשתמש או המחלקה לא נמצאו.');
    const where = { userId_departmentId: { userId, departmentId: values.departmentId } };
    const before = await tx.departmentEditorGrant.findUnique({ where });
    const result = await tx.departmentEditorGrant.upsert({ where, create: { userId, ...values }, update: { active: values.active } });
    await tx.auditLog.create({ data: { actorUserId, action: values.active ? 'department_editor.granted' : 'department_editor.revoked', entityType: 'User', entityId: userId, metadata: { departmentId: values.departmentId, before: before?.active ?? false, after: values.active } } });
    return result;
  }, { timeout: 20000, maxWait: 10000 });
}
export async function saveDepartmentEdits(userId: string, departmentId: string, input: unknown) {
  const { version, changes } = departmentSaveSchema.parse(input);
  return prisma.$transaction(async tx => {
    await lockEditor(tx, userId, departmentId);
    await tx.$queryRaw`SELECT id FROM "Department" WHERE id = ${departmentId} FOR UPDATE`;
    const before = await tx.department.findUnique({ where: { id: departmentId }, include: { metrics: true } });
    if (!before) throw new EditorError(404, 'המחלקה לא נמצאה.');
    if (before.updatedAt.toISOString() !== version) throw new EditorError(409, 'נתוני המחלקה השתנו. יש לרענן את העמוד לפני שמירה.');
    const data: Prisma.DepartmentUpdateInput = { updatedAt: new Date() };
    for (const field of ['shortSummary', 'about', 'contactName', 'publicContactEmail', 'publicContactPhone', 'residentsCount'] as const) {
      if (field in changes) Object.assign(data, { [field]: changes[field] });
    }
    for (const field of Object.keys(editableMetricDefinitions) as (keyof typeof editableMetricDefinitions)[]) {
      if (!(field in changes)) continue;
      const definition = editableMetricDefinitions[field];
      const raw = changes[field];
      const numbers = typeof raw === 'string' ? raw.split(/[-–]/).map(Number) : null;
      const value = numbers ? numbers.reduce((a, b) => a + b, 0) / numbers.length : raw as number | null;
      const metricData = { value, rawValue: raw === null ? null : String(raw), unit: definition.unit, sourceNotes: 'נתון שעודכן על ידי עורך מורשה של המחלקה', lastUpdated: new Date() };
      await tx.departmentMetric.updateMany({ where: { departmentId, metricKey: { in: [...definition.aliases] } }, data: metricData });
      await tx.departmentMetric.upsert({ where: { departmentId_metricKey: { departmentId, metricKey: definition.key } }, create: { departmentId, metricKey: definition.key, label: definition.label, ...metricData }, update: metricData });
    }
    const updated = await tx.department.update({ where: { id: departmentId }, data });
    await tx.auditLog.create({ data: { actorUserId: userId, action: 'department_editor.data_updated', entityType: 'Department', entityId: departmentId, metadata: JSON.parse(JSON.stringify({ before: { shortSummary: before.shortSummary, about: before.about, contactName: before.contactName, publicContactEmail: before.publicContactEmail, publicContactPhone: before.publicContactPhone, residentsCount: before.residentsCount, metrics: before.metrics.filter(m => Object.entries(editableMetricDefinitions).some(([field, d]) => field in changes && ([d.key, ...d.aliases] as string[]).includes(m.metricKey))) }, changes })) } });
    return { version: updated.updatedAt.toISOString(), slug: updated.slug };
  }, { timeout: 20000, maxWait: 10000 });
}
export async function saveDepartmentCommittee(userId: string, departmentId: string, input: unknown) {
  const { id, version, date, ...values } = committeeSchema.parse(input);
  return prisma.$transaction(async tx => {
    await lockEditor(tx, userId, departmentId);
    if (id) await tx.$queryRaw`SELECT id FROM "DepartmentCommittee" WHERE id = ${id} FOR UPDATE`;
    const before = id ? await tx.departmentCommittee.findFirst({ where: { id, departmentId } }) : null;
    if (id && !before) throw new EditorError(404, 'הוועדה לא נמצאה במחלקה זו.');
    if (before && before.updatedAt.toISOString() !== version) throw new EditorError(409, 'פרטי הוועדה השתנו. יש לרענן את העמוד.');
    if (values.active && date < new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())) throw new EditorError(400, 'לפרסום ועדה יש לבחור תאריך מהיום והלאה.');
    const data = { ...values, date: new Date(date + 'T00:00:00Z') };
    const result = id ? await tx.departmentCommittee.update({ where: { id }, data }) : await tx.departmentCommittee.create({ data: { departmentId, ...data } });
    await tx.auditLog.create({ data: { actorUserId: userId, action: 'department_editor.committee_saved', entityType: 'DepartmentCommittee', entityId: result.id, metadata: JSON.parse(JSON.stringify({ departmentId, before, after: result })) } });
    return result;
  }, { timeout: 20000, maxWait: 10000 });
}
