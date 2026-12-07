'use client';
import { useState } from 'react';
import { departmentSaveSchema } from '@/lib/department-editor-fields';
const fields = [
  { key: 'residentsCount', label: 'כמות מתמחים', kind: 'integer' },
  { key: 'seniorPhysiciansCount', label: 'מספר בכירים ממוצע', kind: 'number' },
  { key: 'professorsAmongSeniors', label: 'שיעור פרופסורים מתוך הבכירים (%)', kind: 'percentage' },
  { key: 'departmentBoardPassA', label: 'אחוז מעבר שלב א׳ במחלקה', kind: 'percentage' },
  { key: 'departmentBoardPassB', label: 'אחוז מעבר שלב ב׳ במחלקה', kind: 'percentage' },
  { key: 'expectedOpenings', label: 'תקנים צפויים ב־2027', kind: 'text' },
  { key: 'shortSummary', label: 'תיאור קצר של המחלקה', kind: 'textarea' },
  { key: 'about', label: 'תיאור המחלקה', kind: 'textarea' },
  { key: 'contactName', label: 'שם איש/אשת הקשר', kind: 'text' },
  { key: 'publicContactEmail', label: 'דוא״ל ליצירת קשר', kind: 'email' },
  { key: 'publicContactPhone', label: 'טלפון ליצירת קשר', kind: 'tel' }
] as const;
const fieldGroups: { id: string; title: string; description: string; keys: readonly string[] }[] = [
  { id: 'department-description', title: 'תיאור המחלקה', description: 'אפשר לעדכן את התיאור הקצר ואת התיאור המפורט של המחלקה.', keys: ['shortSummary', 'about'] },
  { id: 'department-contact', title: 'פרטי קשר', description: 'פרטים ציבוריים ליצירת קשר עם המחלקה: שם איש או אשת קשר, דוא״ל וטלפון.', keys: ['contactName', 'publicContactEmail', 'publicContactPhone'] },
  { id: 'department-metrics', title: 'נתונים ומדדים', description: 'שיעורי המעבר הם של נבחני המחלקה; נתוני הבחינות הארציים נשארים בנפרד. בתקנים הצפויים אפשר להזין מספר או טווח, למשל 3–5.', keys: ['residentsCount', 'seniorPhysiciansCount', 'professorsAmongSeniors', 'departmentBoardPassA', 'departmentBoardPassB', 'expectedOpenings'] },
];
export function DepartmentDataForm({ departmentId, initialVersion, initialValues }: { departmentId: string; initialVersion: string; initialValues: Record<string, string> }) {
  const [values, setValues] = useState(initialValues);
  const [baseline, setBaseline] = useState(initialValues);
  const [version, setVersion] = useState(initialVersion);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  return <form className="space-y-5" onSubmit={async event => {
    event.preventDefault(); setMessage(''); setFailed(false);
    const changes: Record<string, unknown> = {};
    for (const field of fields) {
      if (values[field.key] === baseline[field.key]) continue;
      const value = values[field.key].trim();
      if (['integer', 'number'].includes(field.kind) && !value) { setFailed(true); setMessage('יש להזין מספר בכמות המתמחים או הבכירים. אפשר להזין 0.'); return; }
      changes[field.key] = ['integer', 'number', 'percentage'].includes(field.kind) ? (value === '' ? null : Number(value)) : (value === '' && ['contactName', 'publicContactEmail', 'publicContactPhone'].includes(field.key) ? null : value);
    }
    const parsed = departmentSaveSchema.safeParse({ version, changes });
    if (!parsed.success) { setFailed(true); setMessage(parsed.error.issues[0]?.message ?? 'יש לבדוק את הנתונים.'); return; }
    setPending(true);
    try {
      const response = await fetch(`/api/department-editor/${departmentId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed.data) });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error);
      setVersion(payload.version); setBaseline(values); setMessage(payload.message);
    } catch (e) { setFailed(true); setMessage(e instanceof Error ? e.message : 'השמירה נכשלה.'); }
    finally { setPending(false); }
  }}>
    <div><h2 className="text-2xl font-bold">נתוני המחלקה</h2><p className="mt-2 text-sm leading-6 text-slate-600">אפשר לערוך את תיאור המחלקה, פרטי הקשר והמדדים. השינויים יופיעו בעמוד המחלקה לאחר שמירה.</p></div>
    <nav aria-label="מקטעי עריכת המחלקה" className="flex flex-wrap gap-3"><p className="text-sm leading-6">השינויים מתפרסמים מיד ונשמרים לבדיקת מנהל האתר. לאחר העלאת קובץ נתונים חדש יישלח אליך מייל להשוואה ואישור הנתונים שערכת.</p>
    {fieldGroups.map(group => <a key={group.id} href={`#${group.id}`} className="inline-flex min-h-11 items-center rounded-lg border border-brand-100 px-4 text-sm font-semibold underline">{group.title}</a>)}</nav>
    <p className="text-sm leading-6">השינויים מתפרסמים מיד ונשמרים לבדיקת מנהל האתר. לאחר העלאת קובץ נתונים חדש יישלח אליך מייל להשוואה ואישור הנתונים שערכת.</p>
    {fieldGroups.map(group => <fieldset key={group.id} id={group.id} disabled={pending} aria-describedby={`${group.id}-help`} className="min-w-0 scroll-mt-36 rounded-xl border border-brand-100 p-4">
      <legend className="px-2 text-xl font-bold">{group.title}</legend>
      <p id={`${group.id}-help`} className="mb-4 text-sm leading-6 text-slate-600">{group.description}</p>
      <div className="grid gap-4 md:grid-cols-2">{fields.filter(field => group.keys.includes(field.key)).map(field => <label className={`block text-sm font-bold ${field.kind === 'textarea' ? 'md:col-span-2' : ''}`} key={field.key}><span>{field.label}</span>{field.kind === 'textarea' ? <textarea name={field.key} value={values[field.key]} onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))} rows={field.key === 'about' ? 7 : 3} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /> : <input dir={field.key === "expectedOpenings" || ["integer", "number", "percentage", "email", "tel"].includes(field.kind) ? "ltr" : "auto"} name={field.key} type={['integer', 'number', 'percentage'].includes(field.kind) ? 'number' : field.kind} min={0} max={field.kind === 'percentage' ? 100 : 10000} step={field.kind === 'integer' ? 1 : 'any'} value={values[field.key]} onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))} className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3 font-normal" />}</label>)}</div>
    </fieldset>)}
    <div className="flex flex-wrap items-center gap-3"><button disabled={pending} className="min-h-12 rounded-lg bg-brand-800 px-5 font-bold text-white disabled:opacity-50">{pending ? 'שומר...' : 'שמירת נתוני המחלקה'}</button><p role="status" className={failed ? 'text-rose-700' : 'text-emerald-800'}>{message}</p></div>
  </form>;
}
