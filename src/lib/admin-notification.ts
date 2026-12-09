import { escapeHtml } from '@/lib/services/email';
import { FREE_DAILY_EMAIL_LIMIT, RESEND_USAGE_URL, type DailyEmailQuotaObservation } from '@/lib/email-quota';
export const ADMIN_NOTIFICATION_EMAIL = 'tomerswechinskymoh@gmail.com';
export type AdminMail = { subject: string; text: string; html: string };
export function dailyEmailQuotaMail({ day, used }: DailyEmailQuotaObservation): AdminMail {
  const reset = new Date(`${day}T00:00:00.000Z`);
  reset.setUTCDate(reset.getUTCDate() + 1);
  const resetInIsrael = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' }).format(reset);
  const subject = `התמחות.org — מתקרבים למכסת ${FREE_DAILY_EMAIL_LIMIT} המיילים היומית`;
  const lines = [
    `Resend דיווח על ניצול ${used} מתוך ${FREE_DAILY_EMAIL_LIMIT} מיילים במכסה היומית.`,
    `במועד זיהוי הסף נותרו ${Math.max(0, FREE_DAILY_EMAIL_LIMIT - used)} מיילים. גם התראה זו נספרת במכסה, וייתכנו שליחות נוספות מאז.`,
    'אפשר לשדרג את המסלול ב-Resend כדי להמשיך לשלוח מיילים ללא המגבלה היומית.',
    `איפוס המכסה הבא לפי שעון ישראל: ${resetInIsrael} (חצות UTC).`,
    'התראה זו נשלחת פעם אחת לכל יום מכסה.'
  ];
  return { subject, text: [subject, ...lines, 'לבדיקת המכסה ולשדרוג:', RESEND_USAGE_URL].join('\n'), html: `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8"><h2>${escapeHtml(subject)}</h2>${lines.map(line => `<p>${escapeHtml(line)}</p>`).join('')}<p><a href="${RESEND_USAGE_URL}">בדיקת המכסה ושדרוג המסלול ב-Resend</a></p></div>` };
}
export function adminNotificationMail(type: 'REGISTRATION' | 'EXPERIENCE', lines: string[], url: string): AdminMail {
  const subject = type === 'REGISTRATION' ? 'התמחות.org — משתמש חדש ממתין לאישור' : 'התמחות.org — התקבלה חוויה חדשה';
  const intro = type === 'REGISTRATION' ? 'משתמש אימת את כתובת המייל וממתין לאישור הסטטוס המקצועי.' : 'נשלחה חוויה חדשה באתר. הפרסום כפוף לבדיקה ולאישור בניהול האתר.';
  return { subject, text: [intro, ...lines, 'לצפייה ולטיפול בניהול האתר:', url].join('\n'), html: `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8"><h2>${escapeHtml(subject)}</h2><p>${escapeHtml(intro)}</p>${lines.map(line => `<p>${escapeHtml(line)}</p>`).join('')}<p><a href="${escapeHtml(url)}">לצפייה ולטיפול בניהול האתר</a></p></div>` };
}
