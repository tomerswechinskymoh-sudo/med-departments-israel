import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

assert.equal(process.env.CORRECTION_TEST_HOST, 'ep-dawn-moon-am9r8kep.c-5.us-east-1.aws.neon.tech');
const base = 'http://localhost:3104';
const fixture = JSON.parse(readFileSync('/private/tmp/hitmachut-history-fixture.json', 'utf8'));
const profiles: { id: string; slug: string; specialtyId: string; national: string }[] = JSON.parse(readFileSync('/private/tmp/hitmachut-permanent-profile-fixture.json', 'utf8'));
async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const login = await context.request.post(base + '/api/auth/login', { headers: { Origin: base, 'x-forwarded-for': `198.18.1.${Math.floor(Math.random() * 200) + 1}` }, data: { email: fixture.editor.email, password: fixture.password } });
    assert.equal(login.status(), 200);
    const page = await context.newPage(); page.setDefaultTimeout(60000);
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    for (const row of profiles) {
      const search = row.id === 'cmpnie1sg031h11de184qmwsu' ? 'מרכז רפואי צפון' : 'סורוקה';
      await page.goto(`${base}/departments?${new URLSearchParams({ search, specialty: row.specialtyId })}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
      const card = page.locator('.department-card').filter({ has: page.locator(`a[href*="departmentId=${row.id}"]`) });
      await card.locator('.department-residents-value').waitFor();
      assert.equal(await card.locator('.department-residents-value').innerText(), 'הנתון לא סופק');
      assert((await card.innerText()).includes(row.national));
      assert((await card.innerText()).includes('מנהל המחלקה מוזמן להיכנס ולעדכן'));
      for (const width of [1440, 375]) {
        await page.setViewportSize({ width, height: 1000 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
        await card.screenshot({ path: `docs/permanent-departments-20261214/card-${row.id}-${width}.png` });
      }
      await page.goto(`${base}/departments/${encodeURIComponent(row.slug)}?departmentId=${row.id}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
      const main = page.locator('main');
      await main.getByText('נתון המחלקה לא סופק; מוצג החציון הארצי של תחום ההתמחות.', { exact: true }).waitFor();
      const body = await main.innerText();
      assert(body.includes('נתון המחלקה לא סופק; מוצג החציון הארצי של תחום ההתמחות.'));
      assert(body.includes('מנהל המחלקה מוזמן להיכנס ולעדכן'));
      assert(!body.includes('העמוד המלא פתוח למשתמשים מאומתים'));
      assert((await main.locator('.profile-data-metric').filter({ has: page.locator('.profile-metric-label', { hasText: 'מספר מתמחים' }) }).first().innerText()).includes('לא סופק'));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    }
    await page.goto(`${base}/my-departments/cmpnie1sg031h11de184qmwsu`);
    await page.getByLabel('כמות מתמחים', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('כמות מתמחים', { exact: true }).inputValue(), '');
    assert.equal(await page.getByLabel('טלפון ליצירת קשר', { exact: true }).inputValue(), '');
    assert.deepEqual(errors, []);
    const report = { passed: true, productionWrites: 0, realEmailsSent: 0, checks: ['both department cards show missing residents and labelled national waiting median', 'desktop and mobile cards fit page width', 'both authenticated profiles show national median and missing data notice', 'manager form has empty unsupplied numeric and contact fields', 'no browser errors'] };
    writeFileSync('docs/permanent-departments-20261214/browser.json', JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
