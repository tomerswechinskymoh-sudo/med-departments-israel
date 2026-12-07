import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { PageShell } from '@/components/layout/page-shell';
import { ImportReviewForm } from '@/components/department-editors/import-review-form';
import { canRespondToImport, overrideVersion } from '@/server/department-editors/import-reviews';
import type { CorrectionValues } from '@/lib/department-correction-fields';
export const dynamic = 'force-dynamic';
export default async function ImportUpdate({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const session = await getSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(`/my-departments/import-updates/${id}`)}`);
  const record = await prisma.departmentImportReview.findUnique({ where: { id: id }, include: { department: { include: { institution: true, fieldOverrides: true } } } });
  if (!record || record.recipientUserId !== session.userId || !await canRespondToImport(prisma, session.userId, record.departmentId)) notFound();
  const stale = Object.entries(record.versions as Record<string, string>).some(([key, version]) => !record.department.fieldOverrides.some(row => row.fieldKey === key && overrideVersion(row) === version));
  return <PageShell className="space-y-6 py-8"><Link href="/my-departments" className="underline">למחלקות שלי</Link><h1 className="text-3xl font-bold">האם נתוני המחלקה עדיין עדכניים?</h1><p>{record.department.institution.name} · {record.department.name}</p><p>קובץ שהועלה ב־{record.createdAt.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' })}. הנתונים הידניים נשמרו ולא נדרסו בייבוא.</p>{record.absentFromFile && <p>המחלקה אינה מופיעה בקובץ החדש. אפשר לאשר את הנתון הקיים או לערוך אותו באתר.</p>}{record.status !== 'PENDING' && <p role="status">{record.status === 'RESPONDED' ? 'הבקשה כבר טופלה.' : 'בקשה זו הוחלפה בעדכון חדש.'}</p>}{stale && <p role="status">הנתונים נערכו מאז המייל. ההשוואה מוצגת לתיעוד בלבד; אפשר להמשיך לעריכת הנתונים העדכניים.</p>}<ImportReviewForm id={record.id} departmentId={record.departmentId} current={record.currentValues as CorrectionValues} incoming={record.importedValues as CorrectionValues} pending={record.status === 'PENDING' && !stale} /></PageShell>;
}
