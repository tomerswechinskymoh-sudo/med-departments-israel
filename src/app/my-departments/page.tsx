import Link from 'next/link';
import { requireAuth } from '@/lib/auth-guards';
import { prisma } from '@/lib/prisma';
import { PageShell } from '@/components/layout/page-shell';
import { Card } from '@/components/ui/card';
export const dynamic = 'force-dynamic';
export default async function MyDepartments() {
  const session = await requireAuth();
  const grants = await prisma.departmentEditorGrant.findMany({ where: { userId: session.userId, active: true }, include: { department: { select: { name: true, specialty: { select: { name: true } }, institution: { select: { name: true } } } } }, orderBy: { createdAt: 'asc' } });
  const checks = await prisma.departmentImportReview.findMany({ where: { recipientUserId: session.userId, status: "PENDING", ...(session.role === "admin" ? {} : { departmentId: { in: grants.map(g => g.departmentId) } }) }, orderBy: { createdAt: "desc" }, include: { department: { select: { name: true, institution: { select: { name: true } } } } } });
  return <PageShell className="space-y-6 py-8"><Link className="underline" href="/dashboard">חזרה לאזור האישי</Link><h1 className="text-3xl font-bold">עריכת המחלקה שלי</h1><p>עריכת תיאור המחלקה, פרטי קשר, נתונים ופרסום ועדות במחלקות שניתנה לך הרשאה לערוך.</p>{checks.length > 0 && <section className="space-y-3"><h2 className="text-xl font-bold">נתונים הממתינים לאישור לאחר העלאת קובץ</h2>{checks.map(c => <Card key={c.id}><Link className="underline" href={`/my-departments/import-updates/${c.id}`}>{c.department.institution.name} · {c.department.name} — השוואה ואישור</Link></Card>)}</section>}{grants.map(g => <Card key={g.departmentId}><h2 className="text-xl font-bold">{g.department.institution.name} · {g.department.name}</h2><p className="mt-2 text-slate-600">{g.department.specialty.name}</p><div className="mt-4 flex flex-wrap gap-3"><Link className="inline-flex min-h-12 items-center rounded-lg bg-brand-800 px-5 font-bold text-white" href={`/my-departments/${g.departmentId}#department-description`}>עריכת תיאור ופרטי קשר</Link><Link className="inline-flex min-h-12 items-center rounded-lg border border-brand-100 px-5 font-bold" href={`/my-departments/${g.departmentId}#department-metrics`}>עריכת נתונים וועדות</Link></div></Card>)}{!grants.length && <p>אין כרגע מחלקות עם הרשאת עריכה לחשבון שלך.</p>}</PageShell>;
}
