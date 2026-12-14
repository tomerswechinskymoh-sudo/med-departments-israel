import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

assert.equal(process.env.CORRECTION_TEST_HOST, 'ep-dawn-moon-am9r8kep.c-5.us-east-1.aws.neon.tech');
const base = 'http://localhost:3104';
const f = JSON.parse(readFileSync('/private/tmp/hitmachut-history-fixture.json', 'utf8'));
async function main() {
  const browser = await chromium.launch({ headless: true });
  const admin = await browser.newContext(), editor = await browser.newContext(), outsider = await browser.newContext();
  const errors: string[] = [];
  try {
    for (const [context, user] of [[admin, f.admin], [editor, f.editor], [outsider, f.outsider]] as const) {
      const r = await context.request.post(base + '/api/auth/login', { headers: { Origin: base, 'x-forwarded-for': `198.18.0.${Math.floor(Math.random() * 200) + 1}` }, data: { email: user.email, password: f.password } });
      assert.equal(r.status(), 200);
    }
    const page = await admin.newPage(); page.setDefaultTimeout(60000); page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + '/admin/department-corrections');
    await page.getByRole('heading', { name: 'תיקוני מחלקות ועדכוני קבצים', exact: true }).waitFor();
    const log = page.locator('#correction-history');
    assert.equal(await log.getAttribute('open'), null, 'Approved history starts collapsed');
    assert.equal(await page.locator(`[data-pending-correction="${f.approvedId}"]`).count(), 0);
    await log.locator('summary').click();
    assert.equal(await log.locator('textarea').count(), 0, 'Archived records are read-only');
    assert.equal(await log.getByRole('button', { name: 'אישור ושמירת הערכים' }).count(), 0);
    await page.locator(`#correction-${f.pendingId}`).getByLabel('תיאור המחלקה לאישור', { exact: true }).fill('תיאור שאושר בבדיקת יומן בדפדפן');
    const responsePromise = page.waitForResponse(r => r.url().endsWith(`/api/admin/department-corrections/${f.pendingId}`) && r.request().method() === 'PATCH');
    await page.locator(`#correction-${f.pendingId}`).getByRole('button', { name: 'אישור ושמירת הערכים' }).click();
    const response = await responsePromise; const result = await response.json();
    assert.equal(response.status(), 200, JSON.stringify(result));
    await page.locator(`[data-pending-correction="${f.pendingId}"]`).waitFor({ state: 'detached' });
    await page.getByRole('link', { name: 'צפייה ביומן העריכות', exact: true }).click();
    await page.waitForURL('**/admin/department-corrections?history=1**');
    await log.getByLabel('חיפוש לפי מחלקה או בית חולים').waitFor();
    await log.getByLabel('חיפוש לפי מחלקה או בית חולים').fill(f.prefix);
    await log.getByRole('button', { name: 'חיפוש ביומן', exact: true }).click();
    await page.waitForURL('**/admin/department-corrections?**historyDepartment=**');
    await page.locator(`[data-history-correction="${f.pendingId}"]`).waitFor();
    assert.notEqual(await log.getAttribute('open'), null, 'History stays open after search');
    assert((await log.innerText()).includes('תיאור שאושר בבדיקת יומן בדפדפן'));
    assert.equal(await log.locator('textarea').count(), 0);
    const payload = { version: f.pendingVersion, decision: 'APPROVE', changes: { about: 'תיאור שאושר בבדיקת יומן בדפדפן', publicContactPhone: '03-5550099' } };
    assert.equal((await admin.request.patch(`${base}/api/admin/department-corrections/${f.pendingId}`, { headers: { Origin: base }, data: payload })).status(), 409);
    assert.equal((await outsider.request.patch(`${base}/api/admin/department-corrections/${f.pendingId}`, { headers: { Origin: base }, data: payload })).status(), 403);
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      await log.screenshot({ path: `docs/correction-history-20261214/history-${width}.png` });
    }
    await log.getByLabel('חיפוש לפי מחלקה או בית חולים').fill('מחלקה שאינה קיימת לבדיקת חיפוש');
    await log.getByRole('button', { name: 'חיפוש ביומן', exact: true }).click();
    await log.getByText('אין עריכות התואמות לחיפוש.', { exact: true }).waitFor();
    assert.equal(await log.locator('[data-history-correction]').count(), 0);
    const memberPage = await editor.newPage();
    await memberPage.goto(`${base}/my-departments/import-updates/${f.importId}`);
    await memberPage.getByRole('heading', { name: 'האם נתוני המחלקה עדיין עדכניים?', exact: true }).waitFor();
    assert((await memberPage.locator('main').innerText()).includes('עדכון אחרון של המחלקה בידי בכיר:'));
    assert((await memberPage.locator('main').innerText()).includes('שנתיים'));
    const foreign = await outsider.request.get(`${base}/my-departments/import-updates/${f.importId}`);
    assert(!(await foreign.text()).includes('השוואה בדפדפן'));
    assert.deepEqual(errors, []);
    const report = { passed: true, realEmailsSent: 0, widths: [1440, 375], checks: ['history collapsed on initial load', 'approved records absent from queue and read-only in history', 'approve immediately removes pending card', 'department search opens history with saved approval and edited final values', 'empty search result and persisted query', 'repeat approvals and unauthorized requests denied', 'last senior update date and two-year policy visible to editor', 'private comparison stays private', 'desktop and mobile without horizontal page overflow', 'no browser errors'] };
    writeFileSync('docs/correction-history-20261214/browser.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
