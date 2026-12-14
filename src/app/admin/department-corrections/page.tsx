import { PendingCorrections } from '@/components/department-editors/pending-corrections';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth-guards';
import { PageShell } from '@/components/layout/page-shell';
import { Card } from '@/components/ui/card';
import { CorrectionReviewForm } from '@/components/department-editors/correction-review-form';
import { RetryImportEmails } from '@/components/department-editors/retry-import-emails';
import { correctionLabels, type CorrectionValues } from '@/lib/department-correction-fields';
import { getCorrectionAdminData } from '@/server/department-editors/admin-history';
import { importPolicyContext } from '@/lib/department-correction-policy';
export const dynamic = 'force-dynamic';
const statusLabels: Record<string, string> = { PENDING_REVIEW: 'ממתין לבדיקה', APPROVED: 'אושר', REJECTED: 'נדחה', PENDING: 'ממתין לתשובת העורך', IMPORTED: 'הנתונים עודכנו מהקובץ', RESPONDED: 'העורך השיב', SUPERSEDED: 'הוחלף בייבוא חדש', UPDATED: 'הנתונים נערכו באתר', SENT: 'נשלח', FAILED: 'שליחה נכשלה', SKIPPED: 'לא נשלח: אין נמען מורשה מתאים', SENDING: 'בשליחה' };
const dateText = (date: Date | string) => new Date(date).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' });
type Search = { page?: string; historyPage?: string; historyDepartment?: string; historyStatus?: string; history?: string; status?: string };
export default async function CorrectionsAdmin({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin();
  const search = await searchParams;
  const data = await getCorrectionAdminData({ ...search, historyStatus: search.historyStatus ?? search.status });
  const { reviews, count, history, historyCount, imports, names, page, historyPage, historyStatus, historyDepartment } = data;
  const historyOpen = Boolean(search.history || search.historyPage || search.historyDepartment || search.historyStatus || ['APPROVED', 'REJECTED'].includes(search.status ?? ''));
  const historyHref = (next: number) => `/admin/department-corrections?${new URLSearchParams({ history: '1', historyPage: String(next), historyDepartment, historyStatus })}#correction-history`;
  return <PageShell className="space-y-6 py-8">
    <Link href="/admin" className="underline">חזרה לניהול האתר</Link>
    <h1 className="text-3xl font-bold">תיקוני מחלקות ועדכוני קבצים</h1>
    <p>תיקוני עורכים מתפרסמים מיד. ברשימה זו מופיעות רק עריכות שטרם טופלו. אחרי אישור הן עוברות ליומן שבתחתית העמוד ואינן דורשות אישור נוסף.</p>
    <p>עריכה שמורה גוברת על נתוני הקובץ במשך שנתיים מתאריך עריכת הבכיר. לאחר מכן נתון חדש בקובץ גובר עליה; שדה שלא נמסר בקובץ נשמר. בכל ייבוא נשלחת הודעה רק לבכיר שערך לאחרונה, ובה מועד העדכון האחרון של המחלקה בידי בכיר.</p>
    <PendingCorrections count={count} page={page} reviews={reviews.map(r => ({ id: r.id, departmentId: r.departmentId, heading: `${r.department.institution.name} · ${r.department.name}`, author: names.get(r.submittedByUserId) ?? 'משתמש שאינו זמין', date: dateText(r.createdAt), version: r.updatedAt.toISOString(), before: r.previousValues as CorrectionValues, proposed: r.changes as CorrectionValues, finalValues: (r.finalChanges ?? r.changes) as CorrectionValues, activeFields: r.overrides.map(row => row.fieldKey) }))} />
    <section className="space-y-4">
      <h2 className="text-2xl font-bold">מיילים ותשובות לאחר ייבוא — 50 האחרונים</h2>
      <RetryImportEmails />
      {imports.map(r => {
        const context = importPolicyContext(r.versions);
        return <Card key={r.id} className="space-y-2"><h3 className="font-bold">{r.department.institution.name} · {r.department.name}</h3>
          <p>{names.get(r.recipientUserId) ?? 'משתמש שאינו זמין'} · {dateText(r.createdAt)} · {statusLabels[r.status] ?? r.status} · מייל: {statusLabels[r.emailState] ?? r.emailState}</p>
          {context && <p>עדכון אחרון בידי בכיר: {dateText(context.lastEditorUpdateAt)}{context.replacedFields.length > 0 && ` · ${context.replacedFields.length} שדות הוחלפו לאחר שנתיים`}</p>}
          {r.lastEmailError && <p>{r.lastEmailError}</p>}
          {r.response && <p>בחירות: {Object.entries(r.response as Record<string, string>).map(([key, value]) => `${correctionLabels[key] ?? key}: ${value === 'KEEP' ? 'השארת הנתון הידני' : 'אימוץ נתון הקובץ'}`).join(' · ')}</p>}
        </Card>;
      })}
    </section>
    <details id="correction-history" open={historyOpen} className="rounded-xl border p-4">
      <summary className="cursor-pointer text-xl font-bold">יומן עריכות שאושרו — חיפוש והיסטוריה</summary>
      <div className="mt-5 space-y-5">
        <p>העריכות וההחלטות נשמרות לתיעוד. אין צורך לאשר אותן שוב. שינוי נוסף בנתון נשמר כעריכה חדשה.</p>
        <form className="flex flex-wrap items-end gap-3" action="/admin/department-corrections#correction-history">
          <input type="hidden" name="history" value="1" />
          <label className="space-y-1">חיפוש לפי מחלקה או בית חולים<input name="historyDepartment" defaultValue={historyDepartment} maxLength={200} className="block rounded border p-3" /></label>
          <label className="space-y-1">מצב העריכה<select name="historyStatus" defaultValue={historyStatus} className="block rounded border p-3"><option value="APPROVED">אושרו</option><option value="REJECTED">נדחו</option><option value="SUPERSEDED">הוחלפו בעריכות חדשות</option></select></label>
          <button className="min-h-12 rounded border px-4">חיפוש ביומן</button>
        </form>
        <p>{historyCount} עריכות · עמוד {historyPage}</p>
        {history.map(r => <Card key={r.id} className="space-y-3" data-history-correction={r.id}>
          <h3 className="text-xl font-bold">{r.department.institution.name} · {r.department.name}</h3>
          <p>נערך על ידי {names.get(r.submittedByUserId) ?? 'משתמש שאינו זמין'} · {dateText(r.createdAt)} · {r.status === 'PENDING_REVIEW' ? 'הוחלף בעדכון חדש' : statusLabels[r.status]}</p>
          {r.reviewedAt && <p>טופל בידי {names.get(r.reviewedByUserId ?? '') ?? 'מנהל'} · {dateText(r.reviewedAt)}</p>}
          <CorrectionReviewForm id={r.id} version={r.updatedAt.toISOString()} before={r.previousValues as CorrectionValues} proposed={r.changes as CorrectionValues} finalValues={(r.finalChanges ?? r.changes) as CorrectionValues} activeFields={[]} readOnly />
          <Link href={`/my-departments/${r.departmentId}`} className="underline">לעריכה חדשה של המחלקה</Link>
        </Card>)}
        {!history.length && <p>אין עריכות התואמות לחיפוש.</p>}
        <nav aria-label="עמודי יומן העריכות" className="flex gap-5">{historyPage > 1 && <Link href={historyHref(historyPage - 1)}>הקודם ביומן</Link>}{historyPage * 20 < historyCount && <Link href={historyHref(historyPage + 1)}>הבא ביומן</Link>}</nav>
      </div>
    </details>
  </PageShell>;
}
