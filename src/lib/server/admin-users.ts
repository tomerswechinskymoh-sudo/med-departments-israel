import { Prisma, RoleKey } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export type UserDirectorySearch = Record<string, string | string[] | undefined>;
export function userDirectoryFilters(search: UserDirectorySearch) {
  const q = (typeof search.q === 'string' ? search.q : '').trim().slice(0, 150);
  const role = typeof search.role === 'string' && Object.values(RoleKey).includes(search.role as RoleKey) ? search.role as RoleKey : '';
  const page = Math.min(10000, Math.max(1, Number.parseInt(typeof search.page === 'string' ? search.page : '1') || 1));
  const active = search.active === '1';
  const where: Prisma.UserWhereInput = {
    ...(q ? { OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] } : {}),
    ...(role ? { roleKey: role } : {}),
    ...(active ? { departmentEditorGrants: { some: { active: true } } } : {})
  };
  return { q, role, page, active, where };
}
export async function getAdminUsers(search: UserDirectorySearch) {
  const filters = userDirectoryFilters(search);
  const count = await prisma.user.count({ where: filters.where });
  const page = Math.min(filters.page, Math.max(1, Math.ceil(count / 25)));
  const users = await prisma.user.findMany({ where: filters.where, take: 25, skip: (page - 1) * 25,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    select: { id: true, fullName: true, email: true, roleKey: true, verificationStatus: true, emailVerified: true,
      auditEntries: { where: { action: 'auth.registration' }, orderBy: { createdAt: 'desc' }, take: 1, select: { metadata: true } },
      departmentEditorGrants: { where: { active: true }, include: { department: { select: { name: true, institution: { select: { name: true } } } } } }
    }
  });
  return { ...filters, page, count, users };
}
