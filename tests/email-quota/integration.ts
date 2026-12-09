import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { writeFileSync } from 'node:fs';
import { prisma } from '../../src/lib/prisma';
import { sendTransactionalEmail } from '../../src/lib/services/email';
import { sendOpeningTopMatchesEmail } from '../../src/lib/services/opening-top-matches-email';
import { dispatchAdminNotifications } from '../../src/lib/server/admin-notifications';
import { ADMIN_NOTIFICATION_EMAIL } from '../../src/lib/admin-notification';
import { dailyEmailQuotaEventKey, utcEmailQuotaDay, DAILY_EMAIL_QUOTA_NOTIFICATION } from '../../src/lib/email-quota';

assert.equal(new URL(process.env.DATABASE_URL!).hostname, 'ep-wild-wave-am0kpt62.c-5.us-east-1.aws.neon.tech');
process.env.RESEND_API_KEY = 'test-only-all-provider-calls-intercepted';
process.env.EMAIL_FROM = 'Isolated test <mail@example.invalid>';
const realFetch = globalThis.fetch;
const dayMs = 86400000;
const calls: Array<{ subject: string; to: string[]; key: string | null }> = [];
let used: number | null = 79, failWarning = false, failOriginal = false;
const isWarning = (subject: string) => subject.includes('מתקרבים למכסת');
const basic = { to: 'quota-fixture@example.invalid', subject: 'Isolated quota test', text: 'Synthetic only', html: '<p>Synthetic only</p>' };

async function main() {
  let start = Date.UTC(2090, 0, 1) + Math.floor(Math.random() * 20000) * dayMs;
  while (await prisma.adminNotification.count({ where: { eventKey: { in: Array.from({ length: 7 }, (_, i) => dailyEmailQuotaEventKey(utcEmailQuotaDay(new Date(start + i * dayMs)))) } } })) start += 7 * dayMs;
  mock.timers.enable({ apis: ['Date'], now: start + 12 * 3600000 });
  const key = () => dailyEmailQuotaEventKey(utcEmailQuotaDay());
  globalThis.fetch = async (input, options) => {
    assert.equal(String(input), 'https://api.resend.com/emails');
    const mail = JSON.parse(String(options?.body));
    const warning = isWarning(mail.subject);
    if (warning) assert.deepEqual(mail.to, [ADMIN_NOTIFICATION_EMAIL]);
    else assert(mail.to.every((to: string) => to.endsWith('@example.invalid')));
    calls.push({ subject: mail.subject, to: mail.to, key: new Headers(options?.headers).get('Idempotency-Key') });
    const headers = new Headers({ date: new Date().toUTCString() });
    if (used !== null) headers.set('x-resend-daily-quota', String(warning ? used + 1 : used));
    return new Response('{}', { status: warning ? (failWarning ? 503 : 200) : (failOriginal ? 503 : 200), headers });
  };

  await sendTransactionalEmail(basic);
  assert.equal(await prisma.adminNotification.count({ where: { eventKey: key() } }), 0);
  used = null; await sendTransactionalEmail(basic);
  assert.equal(await prisma.adminNotification.count({ where: { eventKey: key() } }), 0);

  used = 80;
  const originalResults = await Promise.all(Array.from({ length: 20 }, () => sendTransactionalEmail(basic)));
  assert(originalResults.every(result => result.delivered));
  assert.equal(calls.filter(call => isWarning(call.subject)).length, 1);
  let row = await prisma.adminNotification.findUniqueOrThrow({ where: { eventKey: key() } });
  assert.equal(row.status, 'SENT'); assert.equal(row.attempts, 1);
  assert.equal(calls.find(call => isWarning(call.subject))?.key, `admin-notification-${row.id}`);
  used = 96; await sendTransactionalEmail(basic);
  assert.equal(calls.filter(call => isWarning(call.subject)).length, 1);
  console.log('Threshold, concurrent deduplication and recursion checks passed.');

  mock.timers.setTime(start + dayMs + 12 * 3600000); used = 80;
  await sendOpeningTopMatchesEmail({ ownerEmail: 'opening-fixture@example.invalid', opening: { id: 'fixture', title: 'Isolated opening', department: { name: 'Fixture department', institution: { name: 'Fixture institution' } } }, totalApplicants: 0, selectedApplicants: [] });
  assert.equal(calls.filter(call => isWarning(call.subject)).length, 2);
  assert.equal((await prisma.adminNotification.findUniqueOrThrow({ where: { eventKey: key() } })).status, 'SENT');

  mock.timers.setTime(start + 2 * dayMs + 12 * 3600000); failWarning = true;
  assert.equal((await sendTransactionalEmail(basic)).delivered, true);
  row = await prisma.adminNotification.findUniqueOrThrow({ where: { eventKey: key() } });
  assert.equal(row.status, 'FAILED'); assert.equal(row.attempts, 1);
  const beforeEarlyRetry = calls.length;
  await sendTransactionalEmail(basic);
  assert.equal(calls.length, beforeEarlyRetry + 1);
  mock.timers.setTime(Date.now() + 6 * 60000); failWarning = false;
  const retry = await Promise.all([dispatchAdminNotifications({ eventKey: key() }), dispatchAdminNotifications({ eventKey: key() })]);
  assert.equal(retry.reduce((sum, result) => sum + result.sent, 0), 1);
  assert.equal((await prisma.adminNotification.findUniqueOrThrow({ where: { eventKey: key() } })).attempts, 2);
  const warningAttempts = calls.filter(call => call.key === `admin-notification-${row.id}`);
  assert.equal(warningAttempts.length, 2);

  mock.timers.setTime(start + 3 * dayMs + 12 * 3600000); failWarning = true;
  await sendTransactionalEmail(basic); const yesterdayKey = key();
  mock.timers.setTime(start + 4 * dayMs + 12 * 3600000); failWarning = false;
  const beforeExpired = calls.length;
  await dispatchAdminNotifications({ eventKey: yesterdayKey, retryNow: true });
  assert.equal(calls.length, beforeExpired);
  assert.equal((await prisma.adminNotification.findUniqueOrThrow({ where: { eventKey: yesterdayKey } })).status, 'EXPIRED');
  await sendTransactionalEmail(basic);
  assert.equal((await prisma.adminNotification.findUniqueOrThrow({ where: { eventKey: key() } })).status, 'SENT');
  console.log('New-day warning, failure retry and stale-warning expiry passed.');

  mock.timers.setTime(start + 5 * dayMs + 12 * 3600000); failOriginal = true;
  await assert.rejects(() => sendTransactionalEmail(basic));
  assert.equal(await prisma.adminNotification.count({ where: { eventKey: key() } }), 0); failOriginal = false;

  const upsert = prisma.adminNotification.upsert;
  const consoleError = console.error;
  let warningErrors = 0;
  try {
    prisma.adminNotification.upsert = () => { throw new Error('Synthetic persistence outage'); };
    console.error = (message: string) => { assert.equal(message, 'daily_email_quota_notification_deferred'); warningErrors++; };
    assert.equal((await sendTransactionalEmail(basic)).delivered, true);
    assert.equal(warningErrors, 1);
  } finally { prisma.adminNotification.upsert = upsert; console.error = consoleError; }

  const report = { passed: true, realEmailsSent: 0, database: 'isolated existing test branch', threshold: 80, checks: ['actual send helper observes provider usage', 'no warning below threshold', 'no warning without free-plan daily header', 'one warning despite 20 concurrent sends', 'provider idempotency key', 'warning cannot recurse', 'opening summaries use same monitored sender', 'new UTC day can send a new warning', 'failed warning does not fail original send', 'backoff and concurrent retry', 'expired warnings are not sent next day', 'original failures remain failures', 'database outage does not invalidate accepted email'], syntheticRecords: await prisma.adminNotification.count({ where: { type: DAILY_EMAIL_QUOTA_NOTIFICATION, entityId: { gte: utcEmailQuotaDay(new Date(start)), lte: utcEmailQuotaDay(new Date(start + 6 * dayMs)) } } }) };
  writeFileSync('docs/email-quota-alert-20261209/integration.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
}
main().catch(error => { console.error(error.code === 'ERR_ASSERTION' ? error.message : error.code ?? error.name); process.exitCode = 1; }).finally(async () => { globalThis.fetch = realFetch; mock.timers.reset(); await prisma.$disconnect(); });
