import { escapeHtml } from '@/lib/services/email';
export const ADMIN_NOTIFICATION_EMAIL = 'tomerswechinskymoh@gmail.com';
export type AdminMail = { subject: string; text: string; html: string };
export function adminNotificationMail(type: 'REGISTRATION' | 'EXPERIENCE', lines: string[], url: string): AdminMail {
  const subject = type === 'REGISTRATION' ? 'התמחות.org — משתמש חדש ממתין לאישור' : 'התמחות.org — התקבלה חוויה חדשה';
  const intro = type === 'REGISTRATION' ? 'משתמש אימת את כתובת המייל וממתין לאישור הסטטוס המקצועי.' : 'נשלחה חוויה חדשה באתר. הפרסום כפוף לבדיקה ולאישור בניהול האתר.';
  return { subject, text: [intro, ...lines, 'לצפייה ולטיפול בניהול האתר:', url].join('\n'), html: `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8"><h2>${escapeHtml(subject)}</h2><p>${escapeHtml(intro)}</p>${lines.map(line => `<p>${escapeHtml(line)}</p>`).join('')}<p><a href="${escapeHtml(url)}">לצפייה ולטיפול בניהול האתר</a></p></div>` };
}
