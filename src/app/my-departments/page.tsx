import Link from 'next/link';
import { requireAuth } from '@/lib/auth-guards';
import { prisma } from '@/lib/prisma';
import { PageShell } from '@/components/layout/page-shell';
import { Card } from '@/components/ui/card';
export const dynamic = 'force-dynamic';
export default async function MyDepartments() {
  const session = await requireAuth();
  const grants = await prisma.departmentEditorGrant.findMany({ where: { userId: session.userId, active: true }, include: { department: { select: { name: true, specialty: { select: { name: true } }, institution: { select: { name: true } } } } }, orderBy: { createdAt: 'asc' } });
  return <PageShell className="space-y-6 py-8"><Link className="underline" href="/dashboard">חזרה לאזור האישי</Link><h1 className="text-3xl font-bold">עריכת המחלקה שלי</h1><p>עדכון נתונים ופרסום ועדות במחלקות שניתנה לך הרשאה לערוך.</p>{grants.map(g => <Card key={g.departmentId}><h2 className="text-xl font-bold">{g.department.institution.name} · {g.department.name}</h2><p className="mt-2 text-slate-600">{g.department.specialty.name}</p><Link className="mt-4 inline-flex min-h-12 items-center rounded-lg bg-brand-800 px-5 font-bold text-white" href={`/my-departments/${g.departmentId}`}>עריכת נתונים וועדות</Link></Card>)}{!grants.length && <p>אין כרגע מחלקות עם הרשאת עריכה לחשבון שלך.</p>}</PageShell>;
}
