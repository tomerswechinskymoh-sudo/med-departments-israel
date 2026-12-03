'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
type Department = { id: string; name: string; institution: { id: string; name: string }; specialty: { name: string } };
export function DepartmentGrantForm({ userId, departments, grants, suggestedDepartmentId }: { userId: string; departments: Department[]; grants: { departmentId: string; label: string }[]; suggestedDepartmentId?: string }) {
  const suggested = departments.find(d => d.id === suggestedDepartmentId);
  const [institutionId, setInstitutionId] = useState(suggested?.institution.id ?? '');
  const [departmentId, setDepartmentId] = useState(suggested?.id ?? '');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const router = useRouter();
  const institutions = [...new Map(departments.map(d => [d.institution.id, d.institution])).values()];
  async function save(id: string, active: boolean) {
    setPending(true); setMessage('');
    try {
      const response = await fetch(`/api/admin/department-editors/${userId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ departmentId: id, active }) });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error);
      setMessage(payload.message); router.refresh();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'עדכון ההרשאה נכשל.'); }
    finally { setPending(false); }
  }
  return <div className="mt-4 space-y-3">
    {grants.length ? <ul className="space-y-2">{grants.map(g => <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 p-3" key={g.departmentId}><span>{g.label}</span><button type="button" disabled={pending} onClick={() => save(g.departmentId, false)} className="min-h-11 rounded-lg border border-rose-300 px-3 font-bold text-rose-800">ביטול הרשאה</button></li>)}</ul> : <p className="text-sm text-slate-500">ללא הרשאות עריכת מחלקה</p>}
    <form onSubmit={e => { e.preventDefault(); if (departmentId) void save(departmentId, true); }}>
      <fieldset disabled={pending} className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
        <label className="text-sm font-bold">בית חולים / מוסד<select aria-label="בית חולים / מוסד" value={institutionId} onChange={e => { setInstitutionId(e.target.value); setDepartmentId(''); }} className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3"><option value="">בחירת מוסד</option>{institutions.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
        <label className="text-sm font-bold">מחלקה לעריכה<select aria-label="מחלקה לעריכה" required value={departmentId} onChange={e => setDepartmentId(e.target.value)} className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3"><option value="">בחירת מחלקה</option>{departments.filter(d => d.institution.id === institutionId).map(d => <option key={d.id} value={d.id}>{d.specialty.name} · {d.name}</option>)}</select></label>
        <button disabled={!departmentId || pending || grants.some(g => g.departmentId === departmentId)} className="self-end min-h-12 rounded-lg bg-brand-800 px-4 font-bold text-white disabled:opacity-50">מתן הרשאת עריכה</button>
      </fieldset>
    </form>
    <p role="status" className="text-sm">{message}</p>
  </div>;
}
