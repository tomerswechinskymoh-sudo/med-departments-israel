import { prisma } from '@/lib/prisma';
import { professionalStatusAfterRoleChange, type ManagedUserRole } from '@/lib/user-roles';

export class UserRoleError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function setManagedUserRole(actorId: string, userId: string, role: ManagedUserRole) {
  return prisma.$transaction(async tx => {
    const actor = await tx.user.findUnique({ where: { id: actorId }, select: { roleKey: true, verificationStatus: true } });
    if (actor?.roleKey !== 'ADMIN' || actor.verificationStatus === 'REJECTED') throw new UserRoleError(403, 'גישה נדחתה.');
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const before = await tx.user.findUnique({ where: { id: userId }, select: { roleKey: true, roleStatus: true } });
    if (!before) throw new UserRoleError(404, 'המשתמש לא נמצא.');
    const roleStatus = professionalStatusAfterRoleChange(before.roleKey, before.roleStatus, role);
    const updated = await tx.user.update({ where: { id: userId }, data: { roleKey: role, roleStatus }, select: { id: true, roleKey: true, roleStatus: true } });
    await tx.auditLog.create({ data: { actorUserId: actorId, action: 'admin.user_role_updated', entityType: 'User', entityId: userId, metadata: { before, role: updated.roleKey, roleStatus } } });
    return updated;
  }, { timeout: 20000, maxWait: 10000 });
}
