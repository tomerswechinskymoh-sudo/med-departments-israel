import { RoleKey } from '@prisma/client';

export const SPECIALIST_ROLE_LABEL = 'רופא בכיר / מומחה';
export type ManagedUserRole = 'STUDENT' | 'RESIDENT' | 'SPECIALIST' | 'ADMIN';

export function registrationRole(roleStatus: string | null): RoleKey {
  if (roleStatus === 'specialist') return RoleKey.SPECIALIST;
  if (roleStatus === 'resident' || roleStatus === 'post_intern') return RoleKey.RESIDENT;
  return RoleKey.STUDENT;
}

export function approvedRegistrationRole(currentRole: RoleKey, roleStatus: string | null): RoleKey {
  if (currentRole === RoleKey.ADMIN || currentRole === RoleKey.REPRESENTATIVE) return currentRole;
  if (['specialist', 'resident', 'post_intern'].includes(roleStatus ?? '')) return registrationRole(roleStatus);
  return currentRole;
}

export function professionalStatusAfterRoleChange(currentRole: RoleKey, currentStatus: string | null, nextRole: ManagedUserRole) {
  if (nextRole === 'SPECIALIST') return 'specialist';
  if (nextRole === currentRole || nextRole === 'ADMIN') return currentStatus;
  if (nextRole === 'RESIDENT') return 'resident';
  return currentStatus && ['medical_student', 'intern', 'other'].includes(currentStatus) ? currentStatus : 'medical_student';
}
