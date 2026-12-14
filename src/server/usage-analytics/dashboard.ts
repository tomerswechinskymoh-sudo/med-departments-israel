import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { usageRetentionCutoff } from '@/lib/usage-analytics';
export type UsageSearch = { days?:string; months?:string; from?:string; to?:string; q?:string; user?:string; page?:string; eventPage?:string; admins?:string };
const dateKey = (d:Date) => {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);
  return ['year','month','day'].map(key=>parts.find(part=>part.type===key)!.value).join('-');
};
const validDate = (s?:string) => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(new Date(s+'T00:00:00Z').getTime()) && new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s);
export function usageDateRange(search:UsageSearch, now=new Date()) {
  const today=dateKey(now), earliest=dateKey(usageRetentionCutoff(now));
  const days=[7,30,90].includes(Number(search.days))?Number(search.days):30;
  const to=validDate(search.to)?[search.to!,today].sort()[0]:today;
  const from=validDate(search.from)?search.from!:search.months==='12'?earliest:dateKey(new Date(new Date(to+'T12:00:00Z').getTime()-(days-1)*86400000));
  const end=[to,earliest].sort()[1], start=[from,earliest].sort()[1];
  return {from:start>end?end:start,to:end,today,earliest};
}
export function usageChartData(rows:{day:string;views:number;clicks:number}[],from:string,to:string) {
  const monthly=new Date(to+'T00:00:00Z').getTime()-new Date(from+'T00:00:00Z').getTime()>93*86400000;
  if(!monthly)return {monthly,rows};
  const groups=new Map<string,{day:string;views:number;clicks:number}>();
  for(const row of rows){const day=row.day.slice(0,7),total=groups.get(day)??{day,views:0,clicks:0};total.views+=row.views;total.clicks+=row.clicks;groups.set(day,total);}
  return {monthly,rows:[...groups.values()]};
}
export async function getUsageDashboard(adminId:string, search:UsageSearch) {
  const actor=await prisma.user.findUnique({where:{id:adminId},select:{roleKey:true,verificationStatus:true}});
  if(actor?.roleKey!=='ADMIN'||actor.verificationStatus==='REJECTED') throw new Error('USAGE_ADMIN_REQUIRED');
  const dates=usageDateRange(search), q=(search.q??'').trim().slice(0,100), selected=/^[a-zA-Z0-9_-]{1,100}$/.test(search.user??'')?search.user!:null;
  const page=Math.max(1,Math.min(500,parseInt(search.page??'1')||1)), eventPage=Math.max(1,Math.min(200,parseInt(search.eventPage??'1')||1));
  const includeAdmins=search.admins==='1';
  const base=Prisma.sql`FROM "UsageEvent" e LEFT JOIN "User" u ON u.id=e.user_id WHERE
    e.occurred_at >= ((${dates.from}::date AT TIME ZONE 'Asia/Jerusalem') AT TIME ZONE 'UTC')
    AND e.occurred_at < (((${dates.to}::date+INTERVAL '1 day') AT TIME ZONE 'Asia/Jerusalem') AT TIME ZONE 'UTC')
    AND e.received_at >= ${usageRetentionCutoff()}
    ${includeAdmins?Prisma.empty:Prisma.sql`AND (e.user_id IS NULL OR u.role_key <> 'ADMIN')`}
    ${selected?Prisma.sql`AND e.user_id=${selected}`:Prisma.empty}`;
  const userSearch=q?Prisma.sql`AND (u.full_name ILIKE ${'%'+q+'%'} OR u.email ILIKE ${'%'+q+'%'})`:Prisma.empty;
  const [totals,daily,pages,clicks,users,userCounts,timeline,timelineCounts,selectedUser]=await Promise.all([
    prisma.$queryRaw<{views:bigint;clicks:bigint;users:bigint;visits:bigint;guests:bigint}[]>(Prisma.sql`SELECT COUNT(*) FILTER (WHERE e.kind='PAGE_VIEW') AS views,COUNT(*) FILTER (WHERE e.kind='CLICK') AS clicks,COUNT(DISTINCT e.user_id) AS users,COUNT(DISTINCT e.session_id) AS visits,COUNT(DISTINCT e.session_id) FILTER (WHERE e.user_id IS NULL) AS guests ${base}`),
    prisma.$queryRaw<{day:string;views:bigint;clicks:bigint}[]>(Prisma.sql`SELECT ((e.occurred_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jerusalem')::date::text AS day,COUNT(*) FILTER (WHERE e.kind='PAGE_VIEW') AS views,COUNT(*) FILTER (WHERE e.kind='CLICK') AS clicks ${base} GROUP BY day ORDER BY day`),
    prisma.$queryRaw<{path:string;count:bigint}[]>(Prisma.sql`SELECT e.path,COUNT(*) AS count ${base} AND e.kind='PAGE_VIEW' GROUP BY e.path ORDER BY count DESC,e.path LIMIT 10`),
    prisma.$queryRaw<{path:string;target:string|null;action:string|null;count:bigint}[]>(Prisma.sql`SELECT e.path,e.target,e.action,COUNT(*) AS count ${base} AND e.kind='CLICK' GROUP BY e.path,e.target,e.action ORDER BY count DESC,e.path,e.action LIMIT 10`),
    prisma.$queryRaw<{id:string;name:string;email:string;views:bigint;clicks:bigint;last:Date}[]>(Prisma.sql`SELECT u.id,u.full_name AS name,u.email,COUNT(*) FILTER (WHERE e.kind='PAGE_VIEW') AS views,COUNT(*) FILTER (WHERE e.kind='CLICK') AS clicks,MAX(e.occurred_at) AS last ${base} AND e.user_id IS NOT NULL ${userSearch} GROUP BY u.id ORDER BY last DESC,u.id LIMIT 20 OFFSET ${(page-1)*20}`),
    prisma.$queryRaw<{count:bigint}[]>(Prisma.sql`SELECT COUNT(DISTINCT e.user_id) AS count ${base} AND e.user_id IS NOT NULL ${userSearch}`),
    prisma.$queryRaw<{id:string;kind:string;path:string;target:string|null;action:string|null;time:Date;userId:string|null;name:string|null}[]>(Prisma.sql`SELECT e.id,e.kind,e.path,e.target,e.action,e.occurred_at AS time,e.user_id AS "userId",u.full_name AS name ${base} ORDER BY e.occurred_at DESC,e.id DESC LIMIT 50 OFFSET ${(eventPage-1)*50}`),
    prisma.$queryRaw<{count:bigint}[]>(Prisma.sql`SELECT COUNT(*) AS count ${base}`),
    selected?prisma.user.findUnique({where:{id:selected},select:{id:true,fullName:true,email:true,roleKey:true}}):Promise.resolve(null),
  ]);
  const chart=usageChartData(daily.map(r=>({...r,views:Number(r.views),clicks:Number(r.clicks)})),dates.from,dates.to);
  return {dates,q,selected,page,eventPage,includeAdmins,selectedUser,monthly:chart.monthly,
    totals:Object.fromEntries(Object.entries(totals[0]).map(([k,v])=>[k,Number(v)])) as Record<'views'|'clicks'|'users'|'visits'|'guests',number>,
    daily:chart.rows,pages:pages.map(r=>({...r,count:Number(r.count)})),clicks:clicks.map(r=>({...r,count:Number(r.count)})),
    users:users.map(r=>({...r,views:Number(r.views),clicks:Number(r.clicks)})),userCount:Number(userCounts[0].count),timeline,eventCount:Number(timelineCounts[0].count),
  };
}
