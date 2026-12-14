import { permanentDepartmentDisplay, permanentDepartmentDataSelect } from '@/lib/permanent-departments';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAuth } from '@/lib/auth-guards';
import { prisma } from '@/lib/prisma';
import { getDepartmentHref } from '@/lib/utils';
import { canEditDepartment } from '@/server/department-editors/service';
import { editableMetricDefinitions, editorMetricValue } from '@/lib/department-editor-fields';
import { PageShell } from '@/components/layout/page-shell';
import { Card } from '@/components/ui/card';
import { DepartmentDataForm } from '@/components/department-editors/data-form';
import { CommitteeForm } from '@/components/department-editors/committee-form';
export const dynamic = 'force-dynamic';
export default async function EditDepartment({ params }: { params: Promise<{ departmentId: string }> }) {
  const session = await requireAuth();
  const { departmentId } = await params;
  if (!await canEditDepartment(session.userId, departmentId)) return <PageShell className="space-y-4 py-10"><h1 className="text-2xl font-bold">אין הרשאת עריכה למחלקה זו</h1><p>ייתכן שההרשאה בוטלה. אפשר לבדוק את רשימת המחלקות שלך באזור האישי.</p><Link className="underline" href="/my-departments">למחלקות שלי</Link></PageShell>;
  const rawDepartment = await prisma.department.findUnique({ where: { id: departmentId }, include: { fieldOverrides: permanentDepartmentDataSelect.fieldOverrides, institution: true, specialty: true, metrics: true, yearlyMetrics: { where: { year: 2026 } }, committees: { orderBy: { date: 'desc' } } } });
  const department = rawDepartment ? permanentDepartmentDisplay(rawDepartment) : null;
  if (!department) notFound();
  const initialValues: Record<string, string> = Object.fromEntries(['shortSummary', 'about', 'contactName', 'publicContactEmail', 'publicContactPhone'].map(key => [key, (department[key as keyof typeof department] as string | null) ?? '']));
  for (const key of Object.keys(editableMetricDefinitions) as (keyof typeof editableMetricDefinitions)[]) initialValues[key] = String(editorMetricValue(department.metrics, key) ?? '');
  initialValues.residentsCount = String(department.residentsCount ?? editorMetricValue(department.metrics, 'residentsCount') ?? '');
  if (!initialValues.expectedOpenings) {
    const yearly = department.yearlyMetrics.find(m => m.metricKey === 'newResidents' || m.metricKey === 'מספר מתמחים חדשים 2026');
    initialValues.expectedOpenings = yearly?.rawValue ?? yearly?.value?.toString() ?? '';
  }
  return <PageShell className="space-y-6 py-8"><div className="flex flex-wrap gap-5"><Link className="underline" href="/my-departments">למחלקות שלי</Link><Link className="underline" href={getDepartmentHref(department)}>לעמוד הציבורי</Link></div><h1 className="text-3xl font-bold">עריכת {department.name}</h1><p>{department.institution.name} · {department.specialty.name}</p><Card><DepartmentDataForm departmentId={department.id} initialVersion={department.updatedAt.toISOString()} initialValues={initialValues} /></Card><Card className="space-y-5"><h2 className="text-2xl font-bold">ועדות קרובות</h2><p className="text-sm text-slate-600">ועדות פעילות מוצגות בעמוד המחלקה עד מועדן. אפשר לעדכן פרטים או להסירן מהתצוגה.</p><CommitteeForm departmentId={department.id} />{department.committees.map(c => <CommitteeForm key={c.id} departmentId={department.id} initial={{ id: c.id, version: c.updatedAt.toISOString(), title: c.title, date: c.date.toISOString().slice(0, 10), details: c.details, contactInfo: c.contactInfo, active: c.active }} />)}</Card></PageShell>;
}
