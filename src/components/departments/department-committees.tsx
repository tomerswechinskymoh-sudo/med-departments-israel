import { prisma } from '@/lib/prisma';
export async function DepartmentCommittees({ departmentIds }: { departmentIds: string[] }) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const committees = await prisma.departmentCommittee.findMany({ where: { departmentId: { in: departmentIds }, active: true, date: { gte: new Date(today + 'T00:00:00Z') } }, select: { id: true, title: true, date: true, details: true, contactInfo: true, department: { select: { name: true } } }, orderBy: [{ date: 'asc' }, { id: 'asc' }] });
  if (!committees.length) return null;
  return <section aria-labelledby="department-committees-title" className="space-y-4 rounded-xl border border-brand-100 bg-white p-5"><h2 id="department-committees-title" className="text-2xl font-bold">ועדות קרובות במחלקה</h2>{committees.map(c => <article key={c.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4"><div className="flex flex-wrap justify-between gap-3"><h3 className="text-lg font-bold">{c.title}</h3><time dateTime={c.date.toISOString().slice(0, 10)} className="font-bold text-brand-800">{c.date.toLocaleDateString('he-IL', { timeZone: 'UTC' })}</time></div>{departmentIds.length > 1 && <p className="mt-2 text-sm text-slate-600">{c.department.name}</p>}<p className="mt-3 whitespace-pre-wrap break-words leading-7">{c.details}</p>{c.contactInfo && <p className="mt-3 whitespace-pre-wrap break-words text-sm">פרטי התקשרות: {c.contactInfo}</p>}</article>)}</section>;
}

// Array profiles retain their shared overview; show individually edited department
// descriptions alongside it without replacing another department's description.
export async function ArrayDepartmentDescriptions({ departmentIds }: { departmentIds: string[] }) {
  const { Prisma } = await import('@prisma/client');
  const edited = await prisma.auditLog.findMany({ where: { action: 'department_editor.data_updated', entityId: { in: departmentIds }, OR: [{ metadata: { path: ['changes', 'about'], not: Prisma.DbNull } }, { metadata: { path: ['changes', 'shortSummary'], not: Prisma.DbNull } }] }, select: { entityId: true }, distinct: ['entityId'] });
  if (!edited.length) return null;
  const departments = await prisma.department.findMany({ where: { id: { in: edited.flatMap(row => row.entityId ? [row.entityId] : []) } }, select: { id: true, name: true, about: true, shortSummary: true }, orderBy: { name: 'asc' } });
  return <div className="mt-4 space-y-4">{departments.map(d => <section key={d.id} className="rounded-lg border border-brand-100 p-4"><h3 className="font-bold">מידע מהמחלקה: {d.name}</h3>{d.shortSummary && <p className="mt-2 whitespace-pre-wrap break-words">{d.shortSummary}</p>}{d.about && <p className="mt-2 whitespace-pre-wrap break-words leading-7">{d.about}</p>}</section>)}</div>;
}
