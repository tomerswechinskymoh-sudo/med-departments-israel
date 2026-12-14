'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { correctionLabels, correctionValueText, type CorrectionValues } from '@/lib/department-correction-fields';
export function ImportReviewForm({ id, departmentId, current, incoming, pending, responseFields = Object.keys(current), replacedFields = [] }: { id: string; departmentId: string; current: CorrectionValues; incoming: CorrectionValues; pending: boolean; responseFields?: string[]; replacedFields?: string[] }) {
  const router = useRouter();
  const [actions, setActions] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  return <form className="space-y-5" onSubmit={async e => {
    e.preventDefault(); setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/department-editor/import-updates/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actions }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error);
      setMessage('הבחירות נשמרו ונתוני המחלקה עודכנו.'); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'השמירה נכשלה.'); }
    finally { setBusy(false); }
  }}><div className="space-y-4">{Object.keys(current).map(field => <fieldset key={field} disabled={!pending || busy} className="min-w-0 rounded-xl border p-4"><legend className="px-2 font-bold">{correctionLabels[field] ?? field}</legend><div className="grid gap-4 md:grid-cols-2"><div><p className="font-semibold">הנתון שהזנת</p><p className="whitespace-pre-wrap break-words leading-7">{correctionValueText(current[field])}</p></div><div><p className="font-semibold">הנתון בקובץ החדש</p><p className="whitespace-pre-wrap break-words leading-7">{field in incoming ? correctionValueText(incoming[field]) : 'לא נמסר נתון לשדה זה בקובץ החדש'}</p></div></div>{replacedFields.includes(field) && <p className="mt-3 font-semibold">חלפו שנתיים מתאריך העריכה; הנתון בקובץ החדש הוחל באתר.</p>}{pending && responseFields.includes(field) && <div className="mt-4 space-y-2"><label className="flex items-start gap-2"><input type="radio" name={field} required value="KEEP" checked={actions[field] === 'KEEP'} onChange={() => setActions(a => ({ ...a, [field]: 'KEEP' }))} className="mt-1" />הנתון שלי עדיין עדכני — להשאיר אותו</label><label className="flex items-start gap-2"><input type="radio" name={field} value="IMPORT" disabled={!(field in incoming)} checked={actions[field] === 'IMPORT'} onChange={() => setActions(a => ({ ...a, [field]: 'IMPORT' }))} className="mt-1" />לעדכן לפי הקובץ החדש</label></div>}</fieldset>)}</div><div className="flex flex-wrap gap-3">{pending && responseFields.length > 0 && <button disabled={busy} className="min-h-12 rounded-lg bg-brand-800 px-5 font-bold text-white">{busy ? 'שומר...' : 'שמירת הבחירות'}</button>}<Link href={`/my-departments/${departmentId}`} className="inline-flex min-h-12 items-center rounded-lg border px-5 font-bold">יש עדכון אחר — לעריכת המחלקה</Link></div><p role="status">{message}</p></form>;
}
