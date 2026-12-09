export const FREE_DAILY_EMAIL_LIMIT = 100;
export const DAILY_EMAIL_WARNING_THRESHOLD = 80;
export const DAILY_EMAIL_QUOTA_NOTIFICATION = 'DAILY_EMAIL_QUOTA';
export const RESEND_USAGE_URL = 'https://resend.com/settings/usage';

export type DailyEmailQuotaObservation = { day: string; used: number };

export function utcEmailQuotaDay(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

// Resend sends this header only on the Free plan. It reports account-wide
// usage, including other senders and incoming mail, rather than a local count.
export function dailyEmailQuotaObservation(headers: Headers, now = new Date()): DailyEmailQuotaObservation | null {
  const value = headers.get('x-resend-daily-quota')?.trim();
  if (!value || !/^\d+$/.test(value)) return null;
  const used = Number(value);
  if (!Number.isSafeInteger(used) || used < DAILY_EMAIL_WARNING_THRESHOLD) return null;
  const providerDate = headers.get('date');
  const observedAt = providerDate ? new Date(providerDate) : now;
  if (!Number.isFinite(observedAt.getTime())) return null;
  const day = utcEmailQuotaDay(observedAt);
  // A response arriving across midnight must not raise yesterday's warning.
  return day === utcEmailQuotaDay(now) ? { day, used } : null;
}

export function dailyEmailQuotaEventKey(day: string) {
  return `daily-email-quota:${day}`;
}
