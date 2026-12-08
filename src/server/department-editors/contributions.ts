import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
export type DepartmentContribution = { departmentId: string; updatedAt: string };

// Credit requires a department grant that already existed when the edit was
// submitted, plus at least one still-published field from that edit. Import
// timestamps and administrator-only edits do not establish participation.
export async function getDepartmentContributions(departmentIds: string[]): Promise<DepartmentContribution[]> {
  const ids = [...new Set(departmentIds)];
  if (!ids.length) return [];
  const rows = await prisma.$queryRaw<{ departmentId: string; updatedAt: Date }[]>(Prisma.sql`
    SELECT r.department_id AS "departmentId", MAX(r.created_at) AS "updatedAt"
    FROM "DepartmentEditReview" r
    JOIN "DepartmentFieldOverride" o ON o.review_id = r.id AND o.department_id = r.department_id
    JOIN "DepartmentEditorGrant" g ON g.user_id = r.submitted_by_user_id AND g.department_id = r.department_id AND g.created_at <= r.created_at
    WHERE r.department_id IN (${Prisma.join(ids)})
      AND r.status IN ('PENDING_REVIEW', 'APPROVED')
      AND r.reviewed_by_user_id IS DISTINCT FROM r.submitted_by_user_id
    GROUP BY r.department_id
  `);
  return rows.map(row => ({ departmentId: row.departmentId, updatedAt: row.updatedAt.toISOString() }));
}
