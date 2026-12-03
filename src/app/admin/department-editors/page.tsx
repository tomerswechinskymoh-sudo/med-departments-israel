import Link from 'next/link';
import { Prisma } from '@prisma/client';
import { requireAdmin } from '@/lib/auth-guards';
import { prisma } from '@/lib/prisma';
import { getSignupDepartmentOptions } from '@/lib/queries';
import { PageShell } from '@/components/layout/page-shell';
import { Card } from '@/components/ui/card';
import { DepartmentGrantForm } from '@/components/department-editors/grant-form';
export const dynamic = 'force-dynamic';
export default async function DepartmentEditorsAdmin({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; active?: string }> }) {
  await requireAdmin();
  const search = await searchParams;
  const q = (search.q ?? '').trim().slice(0, 150);
  const page = Math.min(10000, Math.max(1, Number.parseInt(search.page ?? '1') || 1));
  const where: Prisma.UserWhereInput = { ...(q ? { OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] } : {}), ...(search.active === '1' ? { departmentEditorGrants: { some: { active: true } } } : {}) };
  const [users, count, departments] = await Promise.all([
    prisma.user.findMany({ where, take: 25, skip: (page - 1) * 25, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], select: { id: true, fullName: true, email: true, roleKey: true, auditEntries: { where: { action: 'auth.registration' }, orderBy: { createdAt: 'desc' }, take: 1, select: { metadata: true } }, departmentEditorGrants: { where: { active: true }, include: { department: { select: { name: true, institution: { select: { name: true } } } } } } } }),
    prisma.user.count({ where }), getSignupDepartmentOptions()
  ]);
  function pageHref(target: number) { return '/admin/department-editors?' + new URLSearchParams({ q, active: search.active ?? '', page: String(target) }); }
  return <PageShell className="space-y-6 py-8"><Link href="/admin" className="text-brand-800 underline">חזרה לניהול האתר</Link><h1 className="text-3xl font-bold">הרשאות עריכת מחלקה</h1><p className="max-w-3xl leading-7">בחר משתמש ומחלקה כדי לאפשר עדכון נתונים ופרסום ועדות בעמוד המחלקה. השינויים מתפרסמים לאחר שמירה. ניתן לבטל את ההרשאה בכל עת. התפקיד הרגיל של המשתמש נשמר.</p>
    <form className="flex flex-wrap items-end gap-3"><label className="flex-1 font-bold">חיפוש משתמש<input name="q" defaultValue={q} placeholder="שם או כתובת דוא״ל" className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3" /></label><label className="flex min-h-12 items-center gap-2"><input type="checkbox" name="active" value="1" defaultChecked={search.active === '1'} />בעלי הרשאת עריכה בלבד</label><button className="min-h-12 rounded-lg bg-brand-800 px-6 font-bold text-white">חיפוש</button></form>
    <p className="text-sm text-slate-600">{count} משתמשים · עמוד {page}</p>
    {users.map(user => {
      const metadata = user.auditEntries[0]?.metadata as { onboarding?: { departmentId?: string } } | null;
      return <Card key={user.id}><h2 className="text-xl font-bold">{user.fullName}</h2><p className="break-all text-sm text-slate-600">{user.email}</p><DepartmentGrantForm userId={user.id} departments={departments} suggestedDepartmentId={metadata?.onboarding?.departmentId} grants={user.departmentEditorGrants.map(g => ({ departmentId: g.departmentId, label: `${g.department.institution.name} · ${g.department.name}` }))} /></Card>;
    })}
    {!users.length && <p>לא נמצאו משתמשים.</p>}
    <nav aria-label="עמודי משתמשים" className="flex gap-6">{page > 1 && <Link className="underline" href={pageHref(page - 1)}>הקודם</Link>}{page * 25 < count && <Link className="underline" href={pageHref(page + 1)}>הבא</Link>}</nav>
  </PageShell>;
}
