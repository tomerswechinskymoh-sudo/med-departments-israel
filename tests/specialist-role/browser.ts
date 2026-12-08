import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const base = 'http://localhost:3098';
const fixture = JSON.parse(readFileSync('/private/tmp/hitmachut-specialist-fixture.json', 'utf8'));
async function main() {
  const browser = await chromium.launch({ channel: 'chrome' });
  const errors: string[] = [];
  async function login(email: string) {
    const context = await browser.newContext();
    const response = await context.request.post(base + '/api/auth/login', { headers: { Origin: base }, data: { email, password: 'Specialist-Isolated-2026!' } });
    assert.equal(response.status(), 200);
    context.on('page', page => { page.setDefaultTimeout(30000); page.on('pageerror', error => errors.push(error.message)); });
    return context;
  }
  try {
    const admin = await login(fixture.admin.email);
    assert.equal((await admin.request.post(base + `/api/admin/users/${fixture.subject.id}/role`, { headers: { Origin: base }, data: { role: 'RESIDENT' } })).status(), 200);
    const member = await login(fixture.subject.email);
    const memberPage = await member.newPage();
    await memberPage.goto(base + '/dashboard');
    await memberPage.getByRole('heading', { name: 'בדיקת תפקיד resident' }).waitFor();
    const adminPage = await admin.newPage();
    await adminPage.goto(base + '/admin');
    await adminPage.getByText('משתמשים אחרונים', { exact: true }).click();
    const form = adminPage.locator(`[data-user-role-id="${fixture.subject.id}"]`);
    await form.getByRole('combobox').selectOption('SPECIALIST');
    await form.getByRole('button', { name: 'עדכון תפקיד' }).click();
    await form.getByRole('status').filter({ hasText: 'תפקיד המשתמש עודכן.' }).waitFor();
    await adminPage.reload();
    await adminPage.getByText('משתמשים אחרונים', { exact: true }).click();
    assert.equal(await form.getByRole('combobox').inputValue(), 'SPECIALIST');
    await memberPage.reload();
    await memberPage.getByText('רופא בכיר / מומחה', { exact: false }).first().waitFor();
    await memberPage.goto(base + `/my-departments/${fixture.departmentId}`);
    await memberPage.getByRole('heading', { name: 'נתוני המחלקה', exact: true }).waitFor();
    assert(await memberPage.locator('[name="about"]').isEditable());
    assert(await memberPage.locator('[name="publicContactEmail"]').isEditable());
    const api = base + `/api/admin/users/${fixture.subject.id}/role`;
    assert.equal((await member.request.post(api, { headers: { Origin: base }, data: { role: 'ADMIN' } })).status(), 403);
    assert.equal((await admin.request.post(api, { headers: { Origin: 'https://example.invalid' }, data: { role: 'RESIDENT' } })).status(), 403);
    assert.equal((await admin.request.post(api, { headers: { Origin: base }, data: { role: 'UNKNOWN' } })).status(), 400);
    const fresh = await login(fixture.subject.email);
    const freshPage = await fresh.newPage(); await freshPage.goto(base + '/dashboard');
    await freshPage.getByText('רופא בכיר / מומחה', { exact: false }).first().waitFor();
    for (const width of [1440, 375]) {
      for (const page of [adminPage, memberPage]) {
        await page.setViewportSize({ width, height: 1000 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      }
      await form.scrollIntoViewIfNeeded();
      await form.screenshot({ path: `docs/specialist-role-20261208/admin-role-${width}.png` });
    }
    assert.deepEqual(errors, []);
    const report = { passed: true, realEmailsSent: 0, widths: [1440, 375], checks: ['admin role option persists', 'existing session refresh uses new role', 'fresh specialist login', 'description and contact grant preserved', 'non-admin and cross-origin denied', 'invalid role rejected', 'no horizontal overflow or page errors'] };
    writeFileSync('docs/specialist-role-20261208/browser.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
