import assert from 'node:assert/strict';
import test from 'node:test';
import { dailyEmailQuotaObservation, dailyEmailQuotaEventKey, utcEmailQuotaDay } from '../../src/lib/email-quota';
import { dailyEmailQuotaMail } from '../../src/lib/admin-notification';

const now = new Date('2026-12-09T20:00:00.000Z');
test('uses the provider daily quota, with a warning starting at 80', () => {
  assert.equal(dailyEmailQuotaObservation(new Headers({ 'x-resend-daily-quota': '79' }), now), null);
  assert.deepEqual(dailyEmailQuotaObservation(new Headers({ 'x-resend-daily-quota': '80' }), now), { day: '2026-12-09', used: 80 });
  assert.deepEqual(dailyEmailQuotaObservation(new Headers({ 'x-resend-daily-quota': '97', 'x-resend-monthly-quota': '400' }), now), { day: '2026-12-09', used: 97 });
  // Upgrading removes the daily header; a monthly counter alone is not a warning.
  assert.equal(dailyEmailQuotaObservation(new Headers({ 'x-resend-monthly-quota': '1000' }), now), null);
  for (const value of ['', '-1', '80.5', '80/100', 'NaN', 'Infinity', '9007199254740992']) {
    assert.equal(dailyEmailQuotaObservation(new Headers({ 'x-resend-daily-quota': value }), now), null);
  }
});

test('deduplicates by the provider UTC day, including midnight and Israel time', () => {
  const late = new Date('2026-12-09T23:59:59.000Z');
  assert.equal(utcEmailQuotaDay(late), '2026-12-09');
  assert.equal(dailyEmailQuotaEventKey(utcEmailQuotaDay(late)), 'daily-email-quota:2026-12-09');
  const headers = new Headers({ 'x-resend-daily-quota': '80', date: late.toUTCString() });
  assert(dailyEmailQuotaObservation(headers, late));
  assert.equal(dailyEmailQuotaObservation(headers, new Date('2026-12-10T00:00:01Z')), null);
  assert.equal(dailyEmailQuotaObservation(new Headers({ 'x-resend-daily-quota': '80', date: 'invalid' }), now), null);
});

test('warning gives the count, upgrade link, next reset and cost of the warning itself', () => {
  const mail = dailyEmailQuotaMail({ day: '2026-12-09', used: 80 });
  assert(mail.subject.includes('100'));
  assert(mail.text.includes('80 מתוך 100'));
  assert(mail.text.includes('נותרו 20'));
  assert(mail.text.includes('גם התראה זו נספרת'));
  assert.match(mail.text, /\b0?2:00\b/);
  assert(mail.html.includes('https://resend.com/settings/usage'));
  assert(mail.html.includes('dir="rtl"'));
});
