import { RoleKey } from '@prisma/client';
import { requireAdmin } from '@/lib/auth-guards';
import { getAdminUsers, type UserDirectorySearch } from '@/lib/server/admin-users';
import { getSignupDepartmentOptions } from '@/lib/queries';
import { userRoleLabel } from '@/lib/query-labels';
import { PageShell } from '@/components/layout/page-shell';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { UserRoleForm } from './user-role-form';
import { DepartmentGrantForm } from '@/components/department-editors/grant-form';

export default async function UserDirectory({ searchParams }: { searchParams: Promise<UserDirectorySearch> }) {
  await requireAdmin();
  const [data, departments] = await Promise.all([getAdminUsers(await searchParams), getSignupDepartmentOptions()]);
  const { q, role, active, page, count, users } = data;
  const href = (target: number) => '/admin/users?' + new URLSearchParams({ q, role, active: active ? '1' : '', page: String(target) });
  return <PageShell className="space-y-6 py-8">
    <a href="/admin" className="text-brand-800 underline">חזרה לניהול האתר</a>
    <h1 className="text-3xl font-bold">ניהול משתמשים והרשאות</h1>
    <p className="max-w-3xl leading-7">חפשו לפי שם או מייל, סננו לפי תפקיד ועדכנו את תפקיד המשתמש והרשאות העריכה למחלקות שלו.</p>
    <form action="/admin/users" className="flex flex-wrap items-end gap-3 rounded-2xl border border-brand-100 bg-brand-50 p-4">
      <label className="min-w-0 flex-1 basis-64 font-bold">חיפוש לפי שם או מייל<input name="q" defaultValue={q} maxLength={150} placeholder="שם או כתובת דוא״ל" className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3" /></label>
      <label className="font-bold">תפקיד<select aria-label="תפקיד" name="role" defaultValue={role} className="mt-2 block min-h-12 max-w-full rounded-lg border border-slate-300 bg-white px-3"><option value="">כל התפקידים</option>{Object.values(RoleKey).map(key => <option key={key} value={key}>{key === 'STUDENT' ? 'סטודנט/ית / סטאז׳ר/ית' : userRoleLabel(key)}</option>)}</select></label>
      <label className="flex min-h-12 items-center gap-2"><input type="checkbox" name="active" value="1" defaultChecked={active} />בעלי הרשאת עריכה בלבד</label>
      <button className="min-h-12 rounded-lg bg-brand-800 px-6 font-bold text-white">חיפוש וסינון</button>
      <a href="/admin/users" className="flex min-h-12 items-center px-2 text-brand-800 underline">איפוס</a>
    </form>
    <p role="status" className="text-sm text-slate-600">{count} משתמשים נמצאו · עמוד {page} מתוך {Math.max(1, Math.ceil(count / 25))}</p>
    {users.map(user => {
      const metadata = user.auditEntries[0]?.metadata as { onboarding?: { departmentId?: string } } | null;
      return <Card key={user.id} data-user-id={user.id}>
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-xl font-bold">{user.fullName}</h2><p className="break-all text-sm text-slate-600">{user.email}</p></div><div className="flex flex-wrap gap-2"><Badge>{userRoleLabel(user.roleKey)}</Badge><Badge tone={user.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>{user.verificationStatus === 'VERIFIED' ? 'מאומת' : user.verificationStatus === 'REJECTED' ? 'נדחה' : user.emailVerified ? 'ממתין לאישור' : 'ממתין לאימות מייל'}</Badge></div></div>
        {user.roleKey !== 'REPRESENTATIVE' && <UserRoleForm userId={user.id} currentRole={user.roleKey} />}
        <a href={`/admin/usage?user=${encodeURIComponent(user.id)}${user.roleKey==='ADMIN'?'&admins=1':''}`} className="mt-3 inline-flex min-h-11 items-center text-brand-800 underline">צפייה בנתוני השימוש של המשתמש</a>
        <details className="mt-5 border-t border-brand-100 pt-4"><summary className="cursor-pointer font-bold text-brand-800">הרשאות עריכת מחלקה · {user.departmentEditorGrants.length} פעילות</summary><DepartmentGrantForm userId={user.id} departments={departments} suggestedDepartmentId={metadata?.onboarding?.departmentId} grants={user.departmentEditorGrants.map(g => ({ departmentId: g.departmentId, label: `${g.department.institution.name} · ${g.department.name}` }))} /></details>
      </Card>;
    })}
    {!users.length && <p className="rounded-xl bg-slate-50 p-5">לא נמצאו משתמשים התואמים לחיפוש ולסינון. נסו שם, מייל או תפקיד אחרים.</p>}
    <nav aria-label="עמודי משתמשים" className="flex gap-6">{page > 1 && <a className="min-h-12 underline" href={href(page - 1)}>הקודם</a>}{page * 25 < count && <a className="min-h-12 underline" href={href(page + 1)}>הבא</a>}</nav>
  </PageShell>;
}
