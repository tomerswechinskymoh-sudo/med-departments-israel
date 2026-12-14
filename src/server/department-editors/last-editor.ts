import { Prisma } from '@prisma/client';

// A department grant must have existed at the time of the edit. Administrator-only
// edits and rejected changes do not replace the last department editor's date.
export async function lastDepartmentEditor(db: Pick<Prisma.TransactionClient, '$queryRaw'>, departmentId: string) {
  const rows = await db.$queryRaw<{ userId: string; editedAt: Date }[]>(Prisma.sql`
    SELECT r.submitted_by_user_id AS "userId", r.created_at AS "editedAt"
    FROM "DepartmentEditReview" r
    JOIN "DepartmentEditorGrant" g ON g.user_id = r.submitted_by_user_id
      AND g.department_id = r.department_id AND g.created_at <= r.created_at
    WHERE r.department_id = ${departmentId}
      AND r.status IN ('PENDING_REVIEW', 'APPROVED')
      AND r.reviewed_by_user_id IS DISTINCT FROM r.submitted_by_user_id
    ORDER BY r.created_at DESC, r.id DESC LIMIT 1
  `);
  return rows[0] ?? null;
}
