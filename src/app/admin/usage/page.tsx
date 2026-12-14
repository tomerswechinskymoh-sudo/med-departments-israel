import Link from 'next/link';
import { after } from 'next/server';
import { requireAdmin } from '@/lib/auth-guards';
import { PageShell } from '@/components/layout/page-shell';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/dashboard/stat-card';
import { getUsageDashboard, type UsageSearch } from '@/server/usage-analytics/dashboard';
import { pruneUsageEvents } from '@/server/usage-analytics/collection';
import { usageActionText, usagePathText, usagePageLabel } from '@/lib/usage-analytics';
export const dynamic='force-dynamic';
const dateText=(d:Date)=>d.toLocaleString('he-IL',{timeZone:'Asia/Jerusalem'});
const count=(n:number)=>n.toLocaleString('he-IL');
const cell='border-b border-slate-100 px-3 py-3 text-start align-top';
export default async function UsageDashboard({searchParams}:{searchParams:Promise<UsageSearch>}) {
  const session=await requireAdmin(),search=await searchParams;
  const data=await getUsageDashboard(session.userId,search);
  after(async()=>{try{await pruneUsageEvents();}catch{/* Cleanup retries on subsequent activity. */}});
  const href=(changes:Record<string,string|number|null>)=>{
    const params=new URLSearchParams({from:data.dates.from,to:data.dates.to,...(data.q?{q:data.q}:{}),...(data.selected?{user:data.selected}:{}),...(data.includeAdmins?{admins:'1'}:{})});
    for(const [key,value]of Object.entries(changes)){if(value===null)params.delete(key);else params.set(key,String(value));}
    return '/admin/usage?'+params;
  };
  const chartMax=Math.max(1,...data.daily.map(d=>d.views+d.clicks));
  return <PageShell className="space-y-6 py-8">
    <Link href="/admin" className="underline">חזרה לניהול האתר</Link>
    <div><h1 className="text-3xl font-bold">נתוני שימוש באתר</h1><p className="mt-2 leading-7 text-slate-600">עמודים ולחיצות שדווחו מדפדפנים, עם פירוט לפי משתמש מחובר. ביקורי אורחים מוצגים בנפרד. משתמש שכיבה מדידה לא נכלל, והדיווח עשוי להיות חלקי.</p><p className="text-sm text-slate-600">הנתונים נאספים מהפעלת המדידה ונשמרים למשך 12 חודשים. השעות לפי ישראל. התוכן זמין למנהלי האתר בלבד.</p></div>
    <Card className="space-y-4"><form className="flex flex-wrap items-end gap-3" action="/admin/usage">
      <label>מתאריך<input type="date" name="from" defaultValue={data.dates.from} min={data.dates.earliest} max={data.dates.today} className="block min-h-11 rounded border p-2"/></label>
      <label>עד תאריך<input type="date" name="to" defaultValue={data.dates.to} min={data.dates.earliest} max={data.dates.today} className="block min-h-11 rounded border p-2"/></label>
      {data.selected&&<input type="hidden" name="user" value={data.selected}/>}
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="admins" value="1" defaultChecked={data.includeAdmins}/>כולל פעילות מנהלים</label>
      <button className="min-h-11 rounded bg-brand-800 px-5 font-bold text-white">הצגת הנתונים</button>
    </form><nav className="flex flex-wrap gap-4" aria-label="טווחי תאריכים">{[7,30,90].map(days=><Link key={days} className="underline" href={'/admin/usage?'+new URLSearchParams({days:String(days),...(data.includeAdmins?{admins:'1'}:{}),...(data.selected?{user:data.selected}:{})})}>{days} הימים האחרונים</Link>)}<Link className="underline" href={'/admin/usage?'+new URLSearchParams({months:'12',...(data.includeAdmins?{admins:'1'}:{}),...(data.selected?{user:data.selected}:{})})}>12 החודשים האחרונים</Link></nav></Card>
    {data.selected&&<Card className="space-y-2"><h2 className="text-xl font-bold">{data.selectedUser?.fullName??'המשתמש אינו זמין'}</h2>{data.selectedUser&&<p><bdi>{data.selectedUser.email}</bdi></p>}<p>הנתונים והפעולות למטה מתייחסים למשתמש שנבחר.</p><Link className="underline" href={href({user:null,page:null,eventPage:null})}>חזרה לכל המשתמשים</Link></Card>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><StatCard label="משתמשים פעילים" value={data.totals.users}/><StatCard label="צפיות בעמודים" value={data.totals.views}/><StatCard label="לחיצות" value={data.totals.clicks}/><StatCard label="ביקורים" value={data.totals.visits}/><StatCard label="ביקורי אורחים" value={data.totals.guests}/></div>
    <Card className="space-y-4"><h2 className="text-xl font-bold">{data.monthly?'פעילות לפי חודש':'פעילות לפי יום'}</h2><p className="text-sm">מספר צפיות ולחיצות בתקופה שנבחרה; בטווח ארוך משלושה חודשים הנתונים מסוכמים לפי חודש. ביקור הוא מקטע פעילות בדפדפן; לאחר חצי שעה ללא פעולה מתחיל ביקור חדש.</p>
      {!data.daily.length?<p>עדיין לא נאספו נתונים בטווח שנבחר.</p>:<div className="space-y-3">{data.daily.map(day=><div key={day.day} className="grid gap-1 sm:grid-cols-[6rem_1fr_12rem]"><span>{day.day.split('-').reverse().join('.')}</span><div className="flex h-5 overflow-hidden rounded bg-slate-100" aria-hidden="true"><span className="bg-brand-700" style={{width:`${day.views/chartMax*100}%`}}/><span className="bg-teal-400" style={{width:`${day.clicks/chartMax*100}%`}}/></div><span className="text-sm">{count(day.views)} צפיות · {count(day.clicks)} לחיצות</span></div>)}</div>}
    </Card>
    <div className="grid gap-5 lg:grid-cols-2"><Card className="min-w-0 space-y-3"><h2 className="text-xl font-bold">העמודים הנצפים ביותר</h2>{data.pages.map(row=><div key={row.path} className="flex items-start justify-between gap-3 border-b py-2"><span dir="auto" className="min-w-0 break-all">{usagePageLabel(row.path)}<small className="block text-slate-500" dir="auto">{usagePathText(row.path)}</small></span><strong>{count(row.count)}</strong></div>)}{!data.pages.length&&<p>אין צפיות בטווח שנבחר.</p>}</Card>
      <Card className="min-w-0 space-y-3"><h2 className="text-xl font-bold">הלחיצות הנפוצות ביותר</h2>{data.clicks.map((row,i)=><div key={i} className="flex items-start justify-between gap-3 border-b py-2"><div className="min-w-0"><p>{usageActionText(row.action)}</p><p className="break-all text-sm" dir="auto">{usagePageLabel(row.path)}<small className="block" dir="auto">{usagePathText(row.path)}</small></p>{row.target&&<p className="break-all text-sm text-slate-600" dir="auto">אל: {usagePageLabel(row.target)}</p>}</div><strong>{count(row.count)}</strong></div>)}{!data.clicks.length&&<p>אין לחיצות בטווח שנבחר.</p>}</Card></div>
    <Card className="min-w-0 space-y-4"><h2 className="text-xl font-bold">שימוש לפי משתמש</h2>
      <form action="/admin/usage" className="flex flex-wrap gap-3"><input type="hidden" name="from" value={data.dates.from}/><input type="hidden" name="to" value={data.dates.to}/>{data.includeAdmins&&<input type="hidden" name="admins" value="1"/>}<label>חיפוש לפי שם או דוא״ל<input name="q" defaultValue={data.q} maxLength={100} className="block min-h-11 rounded border p-2"/></label><button className="self-end rounded border px-5 py-3">חיפוש משתמשים</button></form>
      <p>{count(data.userCount)} משתמשים · עמוד {data.page}</p><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['משתמש','צפיות','לחיצות','פעילות אחרונה','פירוט'].map(label=><th key={label} className={cell}>{label}</th>)}</tr></thead><tbody>{data.users.map(row=><tr key={row.id}><td className={cell}><strong>{row.name}</strong><p className="break-all" dir="auto">{row.email}</p></td><td className={cell}>{count(row.views)}</td><td className={cell}>{count(row.clicks)}</td><td className={cell}>{dateText(row.last)}</td><td className={cell}><Link className="underline" href={href({user:row.id,eventPage:null,page:null})}>צפייה בפעולות</Link></td></tr>)}</tbody></table></div>
      {!data.users.length&&<p>אין משתמשים תואמים בטווח זה.</p>}<nav className="flex gap-4" aria-label="עמודי משתמשים">{data.page>1&&<Link href={href({page:data.page-1})}>המשתמשים הקודמים</Link>}{data.page*20<data.userCount&&<Link href={href({page:data.page+1})}>המשתמשים הבאים</Link>}</nav>
    </Card>
    <Card className="min-w-0 space-y-4"><h2 className="text-xl font-bold">{data.selected?'רצף הפעולות של המשתמש':'הפעולות האחרונות באתר'}</h2><p>{count(data.eventCount)} פעולות · עמוד {data.eventPage}</p><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['מועד','משתמש','פעולה','עמוד','יעד הלחיצה'].map(label=><th key={label} className={cell}>{label}</th>)}</tr></thead><tbody>{data.timeline.map(row=><tr key={row.id}><td className={cell}>{dateText(row.time)}</td><td className={cell}>{row.name??'אורח ללא התחברות'}</td><td className={cell}>{row.kind==='PAGE_VIEW'?'צפייה בעמוד':usageActionText(row.action)}</td><td className={cell}><span className="break-all" dir="auto">{usagePageLabel(row.path)}<small className="block text-slate-500" dir="auto">{usagePathText(row.path)}</small></span></td><td className={cell}><span className="break-all" dir="auto">{row.target?usagePageLabel(row.target):'—'}</span></td></tr>)}</tbody></table></div>
      {!data.timeline.length&&<p>אין פעולות להצגה בטווח שנבחר.</p>}<nav className="flex gap-4" aria-label="עמודי פעולות">{data.eventPage>1&&<Link href={href({eventPage:data.eventPage-1})}>פעולות חדשות יותר</Link>}{data.eventPage*50<data.eventCount&&<Link href={href({eventPage:data.eventPage+1})}>פעולות ישנות יותר</Link>}</nav>
    </Card>
  </PageShell>;
}
