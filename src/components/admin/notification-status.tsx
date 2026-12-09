'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { DAILY_EMAIL_WARNING_THRESHOLD, FREE_DAILY_EMAIL_LIMIT, RESEND_USAGE_URL } from '@/lib/email-quota';
export function NotificationStatus({ pending, recipient }: { pending: number; recipient: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  async function retry() {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/admin/notifications/retry', { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error();
      setMessage(`נשלחו ${result.sent} התראות. ${result.failed ? `${result.failed} עדיין ממתינות לניסיון נוסף.` : ''}`); router.refresh();
    } catch { setMessage('השליחה לא הושלמה. אפשר לנסות שוב.'); }
    finally { setBusy(false); }
  }
  return <div className="rounded-xl border border-brand-100 bg-white p-4 text-sm leading-7"><p>התראות על משתמשים שממתינים לאישור וחוויות חדשות נשלחות אל <span dir="ltr" className="break-all font-semibold">{recipient}</span>.</p><p>במסלול החינמי תישלח לאותה כתובת גם התראה אחת ביום כשהשימוש מגיע ל־{DAILY_EMAIL_WARNING_THRESHOLD} מתוך {FREE_DAILY_EMAIL_LIMIT} מיילים. <a href={RESEND_USAGE_URL} target="_blank" rel="noopener noreferrer" className="font-semibold underline">בדיקת המכסה ושדרוג</a></p>{pending > 0 && <div className="mt-2 flex flex-wrap items-center gap-3"><span>{pending} התראות טרם נשלחו</span><button onClick={retry} disabled={busy} className="min-h-11 rounded-lg border border-brand-200 px-4 font-bold disabled:opacity-50">{busy ? 'שולח…' : 'ניסיון שליחה נוסף'}</button></div>}{message && <p role="status">{message}</p>}</div>;
}
