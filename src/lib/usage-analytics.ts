import { z } from 'zod';
import { usageRoutes } from './usage-routes';
export const USAGE_RETENTION_MONTHS = 12;
export function usageRetentionCutoff(now = new Date()) {
  const cutoff = new Date(now), month = cutoff.getUTCMonth();
  cutoff.setUTCMonth(month-USAGE_RETENTION_MONTHS);
  if (cutoff.getUTCMonth() !== month) cutoff.setUTCDate(0);
  return cutoff;
}
export const USAGE_PREFERENCE_COOKIE = 'hitmachut_usage_preference';
export const usageActions = {
  link: 'פתיחת קישור', button: 'לחיצה על כפתור', submit: 'שליחת טופס', expand: 'פתיחה או סגירה של מקטע',
  select: 'בחירת אפשרות', checkbox: 'לחיצה על תיבת בחירה', radio: 'לחיצה על אפשרות',
  search: 'חיפוש', login: 'כניסה', logout: 'התנתקות', signup: 'הרשמה', save: 'שמירה',
  compare: 'השוואת מחלקות', favorite: 'שמירה ברשימה האישית', experience: 'שיתוף חוויה',
  filter: 'פתיחת סינון', next: 'המשך', previous: 'חזרה', cancel: 'ביטול', remove: 'הסרה',
} as const;
export type UsageAction = keyof typeof usageActions;
export const usageActionKeys = Object.keys(usageActions) as [UsageAction, ...UsageAction[]];
export const usageEventSchema = z.object({
  id: z.string().uuid(), sessionId: z.string().uuid(), kind: z.enum(['PAGE_VIEW', 'CLICK']),
  path: z.string().min(1).max(2000), target: z.string().max(2000).nullable().optional(),
  action: z.enum(usageActionKeys).nullable().optional(), element: z.enum(['link','button','summary','select','checkbox','radio']).nullable().optional(),
  occurredAt: z.string().datetime(),
}).strict();
export const usageBatchSchema = z.object({ identity: z.string().max(100), events: z.array(usageEventSchema).min(1).max(25) }).strict();

// Dynamic private parameters become templates, including invitation and review
// verification tokens. Only public department/placement slugs are retained.
const routes = [...usageRoutes, '/admin/usage'].sort((a,b) => b.split('/').length-a.split('/').length);
const publicDynamic = new Set(['/departments/[slug]', '/clinical-rotations/[offeringSlug]', '/clinical-rotations/[offeringSlug]/apply', '/electives/[departmentSlug]', '/electives/[departmentSlug]/apply', '/openings/[openingId]', '/openings/[openingId]/apply', '/my-departments/[departmentId]']);
export function normalizeUsagePath(input: string): string | null {
  if (!input.startsWith('/') || input.startsWith('//') || input.includes('\\')) return null;
  try {
    const url = new URL(input, 'https://www.hitmachut.org');
    const parts = decodeURIComponent(url.pathname).replace(/\/$/, '').split('/').filter(Boolean);
    for (const template of routes) {
      const expected = template.split('/').filter(Boolean);
      if (parts.length !== expected.length || expected.some((part,i) => !part.startsWith('[') && part !== parts[i])) continue;
      const safe = expected.map((part,i) => {
        if (!part.startsWith('[')) return part;
        return publicDynamic.has(template) && /^[\p{L}\p{N}_ -]{1,240}$/u.test(parts[i]) ? parts[i] : `:${part.slice(1,-1)}`;
      });
      const query = new URLSearchParams();
      for (const key of template.startsWith('/departments') ? ['departmentId','specialty'] : []) {
        const value = url.searchParams.get(key); if (value && /^[a-zA-Z0-9_-]{1,80}$/.test(value)) query.set(key,value);
      }
      const result = '/' + safe.join('/') + (query.size ? '?' + query.toString() : '');
      return result.length <= 400 ? result : null;
    }
  } catch { /* Malformed paths never reach storage. */ }
  return null;
}
export function normalizeUsageTarget(input: string | null | undefined): string | null {
  if (!input) return null;
  if (input === 'mailto' || input === 'tel') return input;
  if (input.startsWith('external:')) input=input.slice('external:'.length);
  if (input.startsWith('mailto:')) return 'mailto';
  if (input.startsWith('tel:')) return 'tel';
  try {
    const url = new URL(input, 'https://www.hitmachut.org');
    if (!['http:','https:'].includes(url.protocol)) return null;
    if (['hitmachut.org','www.hitmachut.org','localhost','127.0.0.1'].includes(url.hostname)) return normalizeUsagePath(url.pathname+url.search);
    return `external:${url.origin}`.slice(0,400);
  } catch { return null; }
}
export const usageActionText = (action: string | null) => usageActions[action as UsageAction] ?? 'פעולה באתר';
export function usagePathText(path: string) { try { return decodeURIComponent(path); } catch { return path; } }
export function usagePageLabel(path:string) {
  const base=path.split('?')[0];
  const labels:Record<string,string>={'/':'עמוד הבית','/about':'אודות','/faq':'שאלות נפוצות','/contact':'יצירת קשר','/departments':'חיפוש מחלקות','/compare':'השוואת מחלקות','/favorites':'המחלקות השמורות','/dashboard':'האזור האישי','/login':'כניסה לחשבון','/signup':'הרשמה','/privacy':'מדיניות פרטיות','/cookies':'מדיניות עוגיות','/terms':'תנאי שימוש','/career-fit':'שאלון בחירת התמחות','/career-fit/departments':'תוצאות בחירת התמחות','/admin':'ניהול האתר','/admin/usage':'נתוני שימוש','/admin/users':'ניהול משתמשים','/my-departments':'המחלקות שלי','/clinical-rotations':'סבבים ואלקטיבים','/electives':'אלקטיבים'};
  if(labels[base])return labels[base];
  if(base.startsWith('/departments/'))return 'מחלקה: '+usagePathText(base.split('/')[2]).replace(/-/g,' ');
  if(base.startsWith('external:'))return 'אתר חיצוני';
  if(base==='mailto')return 'פתיחת דוא״ל';if(base==='tel')return 'פתיחת חיוג';
  return usagePathText(base);
}
