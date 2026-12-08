import { PrismaClient } from '@prisma/client';

// Only an explicitly recorded professional status is evidence. Do not infer it
// from a name, email, department grant, or verification status, and do not alter
// administrator or representative access.
export async function backfillSpecialistRoles(db: PrismaClient, apply = false) {
  const candidates = await db.user.findMany({ where: { roleStatus: 'specialist', roleKey: { in: ['STUDENT', 'RESIDENT'] } }, select: { id: true }, orderBy: { id: 'asc' } });
  if (!apply) return { eligible: candidates.length, changed: 0, applied: false };
  let changed = 0;
  for (const candidate of candidates) {
    const result = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${candidate.id} FOR UPDATE`;
      const before = await tx.user.findUniqueOrThrow({ where: { id: candidate.id }, select: { roleKey: true, roleStatus: true } });
      if (before.roleStatus !== 'specialist' || !['STUDENT', 'RESIDENT'].includes(before.roleKey)) return false;
      await tx.user.update({ where: { id: candidate.id }, data: { roleKey: 'SPECIALIST' } });
      await tx.auditLog.create({ data: { action: 'admin.specialist_role_corrected', entityType: 'User', entityId: candidate.id, metadata: { before, role: 'SPECIALIST', roleStatus: 'specialist', source: 'recorded_professional_status', authorization: 'explicit_site_owner_request' } } });
      return true;
    }, { timeout: 20000, maxWait: 10000 });
    if (result) changed++;
  }
  return { eligible: candidates.length, changed, applied: true };
}
