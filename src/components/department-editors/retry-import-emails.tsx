'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
export function RetryImportEmails() {
  const router = useRouter(); const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  return <div><button disabled={busy} className="min-h-12 rounded-lg border px-4 font-bold" onClick={async () => { setBusy(true); try { const r = await fetch('/api/admin/department-corrections/emails', { method: 'POST' }); const d = await r.json(); if (!r.ok) throw new Error(d.error); setMessage(`נשלחו: ${d.sent}; נכשלו: ${d.failed}; ללא הרשאה: ${d.skipped}; ממתינים: ${d.remaining}`); router.refresh(); } catch { setMessage('השליחה נכשלה. אפשר לנסות שוב.'); } finally { setBusy(false); } }}>{busy ? 'שולח...' : 'שליחת מיילים ממתינים וניסיון חוזר לנכשלים'}</button><p role="status">{message}</p></div>;
}
