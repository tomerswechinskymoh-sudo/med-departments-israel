import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { PageShell } from '@/components/layout/page-shell';
import { ImportReviewForm } from '@/components/department-editors/import-review-form';
import { canRespondToImport, overrideVersion } from '@/server/department-editors/import-reviews';
import { importPolicyContext, importResponseFields } from '@/lib/department-correction-policy';
import { lastDepartmentEditor } from '@/server/department-editors/last-editor';
import type { CorrectionValues } from '@/lib/department-correction-fields';
export const dynamic = 'force-dynamic';
export default async function ImportUpdate({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const session = await getSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(`/my-departments/import-updates/${id}`)}`);
  const record = await prisma.departmentImportReview.findUnique({ where: { id: id }, include: { department: { include: { institution: true, fieldOverrides: true } } } });
  if (!record || record.recipientUserId !== session.userId || !await canRespondToImport(prisma, session.userId, record.departmentId)) notFound();
  const context = importPolicyContext(record.versions);
  const responseFields = importResponseFields(record.currentValues as object, record.versions);
  const latest = context ? null : await lastDepartmentEditor(prisma, record.departmentId);
  const lastEditAt = context?.lastEditorUpdateAt ?? latest?.editedAt;
  const stale = responseFields.some(key => !record.department.fieldOverrides.some(row => row.fieldKey === key && overrideVersion(row) === (record.versions as Record<string, unknown>)[key]));
  return <PageShell className="space-y-6 py-8"><Link href="/my-departments" className="underline">למחלקות שלי</Link><h1 className="text-3xl font-bold">האם נתוני המחלקה עדיין עדכניים?</h1><p>{record.department.institution.name} · {record.department.name}</p><p>קובץ שהועלה ב־{record.createdAt.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' })}. עריכות שמורות גוברות על נתוני הקובץ למשך שנתיים מתאריך עריכתן. לאחר מכן נתון חדש בקובץ גובר עליהן; שדה שלא נמסר בקובץ נשמר.</p>{lastEditAt && <p>עדכון אחרון של המחלקה בידי בכיר: {new Date(lastEditAt).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}</p>}{record.absentFromFile && <p>המחלקה אינה מופיעה בקובץ החדש. אפשר לאשר את הנתון הקיים או לערוך אותו באתר.</p>}{record.status !== 'PENDING' && <p role="status">{record.status === 'RESPONDED' ? 'הבקשה כבר טופלה.' : record.status === 'IMPORTED' ? 'נתוני הקובץ הוחלו באתר. אפשר לעדכן מחדש בעמוד עריכת המחלקה.' : 'בקשה זו הוחלפה בעדכון חדש.'}</p>}{stale && <p role="status">הנתונים נערכו מאז המייל. ההשוואה מוצגת לתיעוד בלבד; אפשר להמשיך לעריכת הנתונים העדכניים.</p>}<ImportReviewForm id={record.id} departmentId={record.departmentId} current={record.currentValues as CorrectionValues} incoming={record.importedValues as CorrectionValues} pending={record.status === 'PENDING' && !stale} responseFields={responseFields} replacedFields={context?.replacedFields} /></PageShell>;
}
