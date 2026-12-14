import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
export const pendingCorrectionWhere: Prisma.DepartmentEditReviewWhereInput = { status: 'PENDING_REVIEW', overrides: { some: {} } };
export function correctionHistoryWhere(department: string, status = 'APPROVED'): Prisma.DepartmentEditReviewWhereInput {
  const completed: Prisma.DepartmentEditReviewWhereInput = status === 'REJECTED' ? { status: 'REJECTED' }
    : status === 'SUPERSEDED' ? { status: 'PENDING_REVIEW', overrides: { none: {} } } : { status: 'APPROVED' };
  const q = department.trim().slice(0, 200);
  return { ...completed, ...(q ? { department: { OR: [
    { name: { contains: q, mode: 'insensitive' } }, { institution: { name: { contains: q, mode: 'insensitive' } } },
  ] } } : {}) };
}
const include = {
  department: { select: { name: true, institution: { select: { name: true } } } }, overrides: { select: { fieldKey: true } },
} satisfies Prisma.DepartmentEditReviewInclude;
export async function getCorrectionAdminData(search: { page?: string; historyPage?: string; historyDepartment?: string; historyStatus?: string }) {
  const pageNumber = (s?: string) => Math.max(1, Math.min(10000, Number.parseInt(s ?? '1') || 1));
  const page = pageNumber(search.page), historyPage = pageNumber(search.historyPage);
  const historyStatus = ['REJECTED', 'SUPERSEDED'].includes(search.historyStatus ?? '') ? search.historyStatus! : 'APPROVED';
  const historyDepartment = (search.historyDepartment ?? '').trim().slice(0, 200);
  const historyWhere = correctionHistoryWhere(historyDepartment, historyStatus);
  const [reviews, count, history, historyCount, imports] = await Promise.all([
    prisma.departmentEditReview.findMany({ where: pendingCorrectionWhere, take: 20, skip: (page - 1) * 20, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include }),
    prisma.departmentEditReview.count({ where: pendingCorrectionWhere }),
    prisma.departmentEditReview.findMany({ where: historyWhere, take: 20, skip: (historyPage - 1) * 20, orderBy: [{ reviewedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }], include }),
    prisma.departmentEditReview.count({ where: historyWhere }),
    prisma.departmentImportReview.findMany({ take: 50, orderBy: { createdAt: 'desc' }, include: { department: { select: { name: true, institution: { select: { name: true } } } } } }),
  ]);
  const ids = [...new Set([...reviews, ...history].flatMap(r => [r.submittedByUserId, ...(r.reviewedByUserId ? [r.reviewedByUserId] : [])]).concat(imports.map(r => r.recipientUserId)))];
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } });
  return { reviews, count, history, historyCount, imports, names: new Map(users.map(u => [u.id, u.fullName])), page, historyPage, historyStatus, historyDepartment };
}
