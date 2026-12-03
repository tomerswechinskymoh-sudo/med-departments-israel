'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
type Committee = { id?: string; version?: string; title: string; date: string; details: string; contactInfo: string | null; active: boolean };
const blank: Committee = { title: 'ועדת קבלה להתמחות', date: '', details: '', contactInfo: '', active: true };
export function CommitteeForm({ departmentId, initial }: { departmentId: string; initial?: Committee }) {
  const [values, setValues] = useState<Committee>(initial ?? blank);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const router = useRouter();
  async function save(active: boolean) {
    setPending(true); setMessage('');
    try {
      const response = await fetch(`/api/department-editor/${departmentId}/committees`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...values, active }) });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error);
      setMessage(payload.message);
      if (!values.id) setValues({ ...blank });
      else setValues({ ...values, active, version: payload.committee.updatedAt });
      router.refresh();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'השמירה נכשלה.'); }
    finally { setPending(false); }
  }
  return <form className="space-y-4 rounded-xl border border-slate-200 p-4" onSubmit={e => { e.preventDefault(); void save(true); }}>
    <h3 className="text-lg font-bold">{initial ? (values.active ? 'ועדה שפורסמה' : 'ועדה שאינה מוצגת לציבור') : 'הוספת ועדה קרובה'}</h3>
    <fieldset disabled={pending} className="grid gap-4 md:grid-cols-2">
      <label className="text-sm font-bold">כותרת הוועדה<input required name="committeeTitle" minLength={3} maxLength={150} value={values.title} onChange={e => setValues(v => ({ ...v, title: e.target.value }))} className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3 font-normal" /></label>
      <label className="text-sm font-bold">תאריך הוועדה<input required name="committeeDate" type="date" value={values.date} onChange={e => setValues(v => ({ ...v, date: e.target.value }))} className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3 font-normal" /></label>
      <label className="text-sm font-bold md:col-span-2">פרטים למועמדים<textarea required name="committeeDetails" minLength={3} maxLength={4000} rows={3} value={values.details} onChange={e => setValues(v => ({ ...v, details: e.target.value }))} className="mt-2 w-full rounded-lg border border-slate-300 p-3 font-normal" /></label>
      <label className="text-sm font-bold md:col-span-2">פרטי התקשרות לוועדה<input name="committeeContact" maxLength={500} value={values.contactInfo ?? ''} onChange={e => setValues(v => ({ ...v, contactInfo: e.target.value }))} className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3 font-normal" /></label>
    </fieldset>
    <div className="flex flex-wrap gap-3"><button disabled={pending} className="min-h-12 rounded-lg bg-brand-800 px-4 font-bold text-white disabled:opacity-50">{initial ? 'שמירה ופרסום הוועדה' : 'פרסום ועדה'}</button>{values.id && values.active && <button type="button" disabled={pending} onClick={() => save(false)} className="min-h-12 rounded-lg border border-rose-300 px-4 font-bold text-rose-800">הסרה מהתצוגה</button>}</div><p role="status" className="text-sm">{message}</p>
  </form>;
}
