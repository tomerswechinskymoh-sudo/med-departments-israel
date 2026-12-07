import { recordCorrection, lockDepartment } from '@/server/department-editors/corrections';
import type { CorrectionValues } from '@/lib/department-correction-fields';
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/auth';
import { hasValidSameOrigin } from '@/lib/security';
import { prisma } from '@/lib/prisma';
import { revalidatePublicDataCache } from '@/lib/public-data-cache-invalidation';
import { academicMetricDefinitions, departmentAcademicSchema, departmentAcademicValues } from '@/lib/department-academic-metrics';

export async function PATCH(request: Request, { params }: { params: Promise<{ departmentId: string }> }) {
  const session = await getSession();
  if (session?.role !== 'admin' || !hasValidSameOrigin(request)) return NextResponse.json({ error: 'גישה נדחתה.' }, { status: 403 });
  const parsed = departmentAcademicSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'יש להזין אחוז בין 0 ל־100, או להשאיר שדה ריק.' }, { status: 400 });
  const { departmentId } = await params;
  const department = await prisma.department.findUnique({ where: { id: departmentId }, select: { id: true, slug: true } });
  if (!department) return NextResponse.json({ error: 'המחלקה לא נמצאה.' }, { status: 404 });
  const values = await prisma.$transaction(async tx => {
    await lockDepartment(tx, departmentId);
    const before = await tx.departmentMetric.findMany({ where: { departmentId, metricKey: { in: academicMetricDefinitions.map(metric => metric.key) } } });
    const changes: CorrectionValues = {};
    const previous = departmentAcademicValues(before);
    for (const { key } of academicMetricDefinitions) {
      if (parsed.data[key] !== previous[key]) changes[key] = parsed.data[key];
    }
    if (Object.keys(changes).length) await recordCorrection(tx, session.userId, departmentId, changes, session.userId);
    await tx.auditLog.create({ data: { actorUserId: session.userId, action: 'admin.department_academic_metrics_updated', entityType: 'Department', entityId: departmentId, metadata: { before: departmentAcademicValues(before), after: parsed.data } } });
    return parsed.data;
  }, { timeout: 30000 });
  revalidatePublicDataCache();
  revalidatePath(`/departments/${department.slug}`);
  revalidatePath(`/admin/departments/${departmentId}`);
  return NextResponse.json({ values }, { headers: { 'Cache-Control': 'no-store' } });
}
