'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { correctionLabels, correctionValueText, type CorrectionValues } from '@/lib/department-correction-fields';
export function CorrectionReviewForm({ id, version, before, proposed, finalValues, activeFields, readOnly = false, onReviewed }: { id: string; version: string; before: CorrectionValues; proposed: CorrectionValues; finalValues: CorrectionValues; activeFields: string[]; readOnly?: boolean; onReviewed?: () => void }) {
  const router = useRouter();
  const active = !readOnly && activeFields.length > 0;
  const [values, setValues] = useState(finalValues), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  async function submit(decision: 'APPROVE' | 'REJECT') {
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/admin/department-corrections/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version, decision, changes: Object.fromEntries(activeFields.map(key => [key, values[key]])) }) });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error);
      setMessage(payload.message); onReviewed?.(); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'השמירה נכשלה.'); }
    finally { setBusy(false); }
  }
  return <div id={`correction-${id}`} className="space-y-4"><div className="relative overflow-x-auto"><table className="w-full border-collapse text-sm"><thead><tr>{['שדה', 'לפני השינוי', 'תיקון העורך', readOnly ? 'הערך שנשמר' : 'הערך לאישור'].map(h => <th key={h} className="border p-3 text-start">{h}</th>)}</tr></thead><tbody>{Object.keys(proposed).map(key => <tr key={key}><th className="border p-3 text-start">{correctionLabels[key] ?? key}</th><td className="max-w-sm whitespace-pre-wrap break-words border p-3">{correctionValueText(before[key])}</td><td className="max-w-sm whitespace-pre-wrap break-words border p-3">{correctionValueText(proposed[key])}</td><td className="min-w-56 border p-3">{readOnly ? <p className="whitespace-pre-wrap break-words">{correctionValueText(finalValues[key])}</p> : <label><span className="sr-only">{correctionLabels[key]} לאישור</span><textarea aria-label={`${correctionLabels[key]} לאישור`} disabled={!activeFields.includes(key) || busy} value={values[key] ?? ''} onChange={e => setValues(v => ({ ...v, [key]: typeof proposed[key] === 'number' || ['residentsCount', 'seniorPhysiciansCount', 'professorsAmongSeniors', 'departmentBoardPassA', 'departmentBoardPassB'].includes(key) ? e.target.value === '' ? null : Number(e.target.value) : e.target.value === '' && ['contactName', 'publicContactEmail', 'publicContactPhone'].includes(key) ? null : e.target.value }))} className="min-h-20 w-full rounded border p-2" /></label>}</td></tr>)}</tbody></table></div>{active ? <div className="flex flex-wrap gap-3"><button disabled={busy} onClick={() => submit('APPROVE')} className="min-h-12 rounded-lg bg-brand-800 px-4 font-bold text-white">אישור ושמירת הערכים</button><button disabled={busy} onClick={() => submit('REJECT')} className="min-h-12 rounded-lg border px-4">דחייה והחזרת הערכים הקודמים</button></div> : <p className="text-sm text-slate-600">העריכה נשמרה ביומן לצפייה ואינה דורשת אישור נוסף. שינוי נוסף יש לשמור כעריכה חדשה.</p>}<p role="status">{message}</p></div>;
}
