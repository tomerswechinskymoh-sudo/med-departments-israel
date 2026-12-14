'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { normalizeUsagePath, normalizeUsageTarget, usageActions, type UsageAction, type usageEventSchema } from '@/lib/usage-analytics';
import type { z } from 'zod';
type Event = z.infer<typeof usageEventSchema>;
type State = { enabled: boolean; identity: string; signedIn: boolean; privacySignal: boolean };
const visitKey = 'hitmachut_usage_visit';
const noticeKey = 'hitmachut_usage_notice_v1';
const textActions: Record<string, UsageAction> = { 'חיפוש':'search', 'חיפוש ביומן':'search', 'כניסה':'login', 'התחברות':'login', 'התנתקות':'logout', 'הרשמה':'signup', 'המשך':'next', 'הבא':'next', 'הקודם':'previous', 'חזרה':'previous', 'ביטול':'cancel', 'שמירה':'save', 'שמירת נתוני המחלקה':'save', 'הוספה להשוואה':'compare', 'הסרה מההשוואה':'compare', 'הוספת חוויה':'experience' };
export function UsageTracking() {
  const pathname = usePathname(), search = useSearchParams().toString();
  const queue = useRef<Event[]>([]), stateRef = useRef<State | null>(null), lastView = useRef('');
  const fallbackVisit = useRef({ id: '', last: 0, scope: '' });
  const [state, setState] = useState<State | null>(null), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  function visit(identity: string) {
    let previous = fallbackVisit.current;
    try { previous = JSON.parse(sessionStorage.getItem(visitKey) ?? 'null') ?? previous; } catch { /* Storage is optional. */ }
    const now = Date.now();
    if (!/^[a-f0-9-]{36}$/.test(previous.id) || previous.scope !== identity || typeof previous.last!=='number' || now-previous.last > 30*60_000) previous = { id: crypto.randomUUID(), last: now, scope: identity };
    previous.last = now; fallbackVisit.current = previous;
    try { sessionStorage.setItem(visitKey, JSON.stringify(previous)); } catch { /* Keep only the in-memory visit. */ }
    return previous.id;
  }
  function flush(beacon = false) {
    const current = stateRef.current;
    if (!current?.enabled || !queue.current.length) return;
    const events = queue.current.splice(0,25), identity = current.identity;
    const body = JSON.stringify({ identity, events });
    if (beacon && navigator.sendBeacon?.('/api/usage/events', new Blob([body], { type: 'application/json' }))) return;
    void fetch('/api/usage/events', { method:'POST', headers:{'Content-Type':'application/json'}, body, keepalive:true }).then(response => {
      if (response.status === 409) { queue.current=[]; stateRef.current=null; }
    }).catch(() => {
      if (stateRef.current?.enabled && stateRef.current.identity === identity) queue.current=[...events.filter(e => Date.now()-new Date(e.occurredAt).getTime()<120000),...queue.current].slice(0,100);
    });
  }
  function collect(kind: Event['kind'], action: UsageAction | null = null, element: Event['element'] = null, target: string | null = null) {
    const current=stateRef.current;
    if (!current?.enabled) return;
    const path=normalizeUsagePath(location.pathname+location.search); if (!path) return;
    queue.current.push({ id:crypto.randomUUID(), sessionId:visit(current.identity), kind, path, action, element, target, occurredAt:new Date().toISOString() });
    if (queue.current.length >= 5) flush();
  }
  useEffect(() => {
    let cancelled=false;
    flush();
    void fetch('/api/usage/preferences', { cache:'no-store' }).then(r => r.ok ? r.json() : null).then((next: State | null) => {
      if (cancelled || !next?.identity) return;
      if (stateRef.current?.identity !== next.identity || !next.enabled) queue.current=[];
      if (navigator.doNotTrack === '1' || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) { next.enabled=false; next.privacySignal=true; }
      stateRef.current=next;setState(next);
      try { if (localStorage.getItem(noticeKey) !== 'seen') setOpen(true); } catch { setOpen(true); }
      const page=normalizeUsagePath(pathname+(search ? '?'+search : ''));
      if (page && next.enabled && lastView.current !== next.identity+':'+page) { lastView.current=next.identity+':'+page;collect('PAGE_VIEW'); }
    }).catch(() => { stateRef.current=null;queue.current=[]; });
    return () => { cancelled=true; };
  // Collection functions read refs so navigation never recreates event listeners.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname,search]);
  useEffect(() => {
    const click = (event: MouseEvent) => {
      if (event.button>1) return;
      if (!(event.target instanceof Element) || event.target.closest('[data-usage-ignore]')) return;
      const control=event.target.closest('a,button,summary,select,input[type="checkbox"],input[type="radio"],[role="button"]');
      if (!(control instanceof HTMLElement)) return;
      const type=control instanceof HTMLInputElement ? control.type : control.tagName.toLowerCase();
      const element: Event['element'] = type==='a' ? 'link' : type==='summary' ? 'summary' : type==='select' ? 'select' : type==='checkbox' || type==='radio' ? type : 'button';
      const explicit=control.dataset.usageAction;
      // Raw control text, form labels and input values are never transmitted.
      const known=textActions[(control.textContent ?? '').replace(/\s+/g,' ').trim()];
      const action: UsageAction = explicit && explicit in usageActions ? explicit as UsageAction : known ?? (control instanceof HTMLButtonElement && control.type==='submit' ? 'submit' : element==='summary' ? 'expand' : element as UsageAction);
      const related = action==='favorite'||action==='compare' ? control.closest('.department-card,.compare-selectable')?.querySelector<HTMLAnchorElement>('a[href^="/departments/"]') : null;
      const target=normalizeUsageTarget(control instanceof HTMLAnchorElement ? control.href : related?.href);
      collect('CLICK', action, element, target);
    };
    const hidden = () => { if (document.visibilityState==='hidden') flush(true); };
    const leaving = () => flush(true);
    const settings = () => setOpen(true);
    const timer=window.setInterval(()=>flush(),5000);
    document.addEventListener('click',click,true);document.addEventListener('auxclick',click,true);document.addEventListener('visibilitychange',hidden);
    window.addEventListener('pagehide',leaving);window.addEventListener('usage-preferences',settings);
    return () => { clearInterval(timer);document.removeEventListener('click',click,true);document.removeEventListener('auxclick',click,true);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',leaving);window.removeEventListener('usage-preferences',settings); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function dismiss() { setOpen(false);try { localStorage.setItem(noticeKey,'seen'); } catch { /* The notice can be shown again. */ } }
  async function change(enabled: boolean) {
    if (!state) return;
    const old=state;stateRef.current={...old,enabled:false};queue.current=[];setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/usage/preferences',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled})});
      if (!response.ok) throw new Error();
      const next={...old,enabled:enabled && !old.privacySignal};stateRef.current=next;setState(next);lastView.current='';dismiss();
    } catch { setMessage('ההעדפה לא נשמרה. המדידה מושהית בדף זה; נסו שוב.');setState({...old,enabled:false}); }
    finally { setBusy(false); }
  }
  if (!open || !state) return null;
  return <aside data-usage-ignore role="region" aria-label="העדפות מדידת שימוש" className="fixed inset-x-3 bottom-3 z-[90] mx-auto max-w-xl rounded-2xl border border-brand-200 bg-white p-4 text-sm shadow-xl sm:p-5">
    <h2 className="text-lg font-bold">מדידת השימוש באתר</h2>
    <p className="mt-2 leading-6">האתר מתעד עמודים ולחיצות לשיפור השירות. בזמן התחברות הפעולות משויכות לחשבון ומוצגות למנהלי האתר. תוכן טפסים, תשובות, סיסמאות ומסמכים אינם נאספים במדידה. הדשבורד מציג עד 90 יום; נתונים ישנים מנוקים אוטומטית במהלך פעילות האתר.</p>
    <p className="mt-2">מצב המדידה: <strong>{state.enabled ? 'פעילה' : 'כבויה'}</strong>{state.privacySignal ? ' · זוהתה בקשת פרטיות של הדפדפן.' : ''} <Link className="underline" href="/privacy#browser-storage">פרטים במדיניות הפרטיות</Link></p>
    <div className="mt-3 flex flex-wrap gap-3"><button disabled={busy || state.privacySignal} onClick={()=>change(!state.enabled)} className="min-h-11 rounded-lg border px-4 font-bold">{busy?'שומר…':state.enabled?'כיבוי המדידה':'הפעלת המדידה'}</button><button onClick={dismiss} className="min-h-11 rounded-lg bg-brand-800 px-4 font-bold text-white">סגירה</button></div>
    <p role="status">{message}</p>
  </aside>;
}
