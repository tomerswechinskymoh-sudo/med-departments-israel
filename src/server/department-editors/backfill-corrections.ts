import { Prisma, PrismaClient } from '@prisma/client';
import { departmentValues, lockDepartment } from './corrections';
import { correctionLabels, type CorrectionValues } from '@/lib/department-correction-fields';
import { editableMetricDefinitions, editorMetricValue } from '@/lib/department-editor-fields';

// Retain only the latest recorded edit for each field that still matches the
// live value. Never resurrect an edit already replaced by an import or another edit.
export async function backfillCorrections(db: PrismaClient, apply = false) {
  const events = await db.auditLog.findMany({ where: { action: 'department_editor.data_updated', entityType: 'Department' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
  const seen = new Set<string>();
  let matchedFields = 0, reviews = 0;
  for (const event of events) {
    if (!event.entityId || !event.actorUserId) continue;
    const metadata = event.metadata as { changes?: CorrectionValues; before?: CorrectionValues & { metrics?: Parameters<typeof editorMetricValue>[0] } } | null;
    const fields = Object.keys(metadata?.changes ?? {}).filter(key => {
      const id = `${event.entityId}:${key}`;
      if (!correctionLabels[key] || seen.has(id)) return false;
      seen.add(id); return true;
    });
    if (!fields.length) continue;
    await db.$transaction(async tx => {
      await lockDepartment(tx, event.entityId!);
      if (!await tx.department.findUnique({ where: { id: event.entityId! }, select: { id: true } })) return;
      const current = await departmentValues(tx, event.entityId!);
      const existing = await tx.departmentFieldOverride.findMany({ where: { departmentId: event.entityId! }, select: { fieldKey: true } });
      const matching = fields.filter(key => !existing.some(row => row.fieldKey === key) && JSON.stringify(current[key]) === JSON.stringify(metadata!.changes![key]));
      if (!matching.length) return;
      matchedFields += matching.length; reviews++;
      if (!apply) return;
      const changes = Object.fromEntries(matching.map(key => [key, current[key]]));
      const previous = Object.fromEntries(matching.map(key => [key, key !== 'residentsCount' && key in editableMetricDefinitions ? editorMetricValue(metadata?.before?.metrics ?? [], key as keyof typeof editableMetricDefinitions) : metadata?.before?.[key] ?? null]));
      const review = await tx.departmentEditReview.create({ data: { id: `legacy-${event.id}`, departmentId: event.entityId!, submittedByUserId: event.actorUserId!, changes, previousValues: previous as Prisma.InputJsonValue, previousOverrides: [], createdAt: event.createdAt } });
      for (const [fieldKey, value] of Object.entries(changes)) await tx.departmentFieldOverride.create({ data: { departmentId: event.entityId!, fieldKey, value: value === null ? Prisma.JsonNull : value, editedByUserId: event.actorUserId!, reviewId: review.id } });
    }, { timeout: 30000 });
  }
  return { events: events.length, matchedFields, reviews, applied: apply };
}
