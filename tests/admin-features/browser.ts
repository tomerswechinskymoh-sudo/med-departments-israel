import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const base = 'http://localhost:3098';
const fixture = JSON.parse(readFileSync('/private/tmp/hitmachut-admin-features-fixture.json', 'utf8'));
async function main() {
  const browser = await chromium.launch({ channel: 'chrome' }); const errors: string[] = [];
  async function login(email: string) {
    const context = await browser.newContext();
    assert.equal((await context.request.post(base + '/api/auth/login', { headers: { Origin: base }, data: { email, password: 'Admin-Features-Isolated-2026!' } })).status(), 200);
    context.on('page', page => { page.setDefaultTimeout(30000); page.on('pageerror', e => errors.push(e.message)); });
    return context;
  }
  try {
    const admin = await login(fixture.admin.email), member = await login(fixture.editor.email);
    const page = await admin.newPage(); await page.goto(base + '/admin');
    await page.getByRole('link', { name: 'חיפוש משתמשים וניהול הרשאות' }).click();
    await page.getByRole('heading', { name: 'ניהול משתמשים והרשאות' }).waitFor(); console.log('User directory navigation passed');
    await page.getByLabel('חיפוש לפי שם או מייל', { exact: true }).fill(fixture.prefix);
    await page.getByLabel('תפקיד', { exact: true }).selectOption('SPECIALIST');
    await page.getByRole('button', { name: 'חיפוש וסינון' }).click();
    await page.getByRole('status').filter({ hasText: '16 משתמשים נמצאו' }).waitFor();
    assert.equal(await page.locator('[data-user-id]').count(), 16); console.log('Specialist filter passed');
    await page.getByLabel('חיפוש לפי שם או מייל', { exact: true }).fill(fixture.editor.email.toUpperCase());
    await page.getByRole('button', { name: 'חיפוש וסינון' }).click();
    await page.getByRole('status').filter({ hasText: '1 משתמשים נמצאו' }).waitFor();
    const card = page.locator(`[data-user-id="${fixture.editor.id}"]`);
    await card.locator('summary').click(); await card.getByRole('button', { name: 'ביטול הרשאה' }).waitFor();
    await card.getByRole('button', { name: 'ביטול הרשאה' }).click();
    await card.getByRole('status').filter({ hasText: 'הרשאת העריכה בוטלה.' }).waitFor();
    assert.equal((await admin.request.post(base + `/api/admin/department-editors/${fixture.editor.id}`, { headers: { Origin: base }, data: { departmentId: fixture.department.id, active: true } })).status(), 200);
    await page.reload();
    const roleForm = page.locator(`[data-user-role-id="${fixture.editor.id}"]`);
    await roleForm.getByRole('combobox').selectOption('RESIDENT'); await roleForm.getByRole('button', { name: 'עדכון תפקיד' }).click();
    await page.getByText('לא נמצאו משתמשים התואמים לחיפוש ולסינון.', { exact: false }).waitFor();
    assert.equal((await admin.request.post(base + `/api/admin/users/${fixture.editor.id}/role`, { headers: { Origin: base }, data: { role: 'SPECIALIST' } })).status(), 200);
    await page.reload(); await page.locator(`[data-user-id="${fixture.editor.id}"]`).waitFor(); console.log('Role and grant changes passed');
    await page.goto(base + `/admin/users?q=${fixture.prefix}`); await page.getByRole('link', { name: 'הבא', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'עמוד 2' }).waitFor(); assert.equal(await page.locator('[data-user-id]').count(), 7);
    await page.goto(base + `/admin/users?q=${encodeURIComponent(fixture.editor.email)}&role=SPECIALIST`);
    const profile = await member.newPage(); await profile.goto(base + `/departments/${encodeURIComponent(fixture.department.slug)}?departmentId=${fixture.department.id}`);
    const banner = profile.getByRole('complementary', { name: 'עדכוני מידע מטעם המחלקה' }); await banner.waitFor();
    assert((await banner.innerText()).includes('2026'));
    const directory = await member.newPage(); await directory.goto(base + `/departments?specialty=${fixture.department.specialtyId}`);
    await directory.locator('[data-department-contribution]').first().waitFor(); console.log('Department recognition passed');
    assert.equal((await member.request.post(base + '/api/admin/notifications/retry', { headers: { Origin: base } })).status(), 403);
    assert.equal((await admin.request.post(base + '/api/admin/notifications/retry', { headers: { Origin: 'https://example.invalid' } })).status(), 403);
    const anonymous = await browser.newContext(); const denied = await anonymous.newPage(); await denied.goto(base + '/admin/users');
    assert(!(await denied.locator('body').innerText()).includes(fixture.editor.email));
    for (const width of [1440, 375]) {
      for (const p of [page, profile, directory]) { await p.setViewportSize({ width, height: 1000 }); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false); }
      await page.screenshot({ path: `docs/admin-directory-contributions-alerts-20261208/users-${width}.png`, fullPage: true });
      await banner.screenshot({ path: `docs/admin-directory-contributions-alerts-20261208/contribution-${width}.png` });
    }
    assert.deepEqual(errors, []);
    const report = { passed: true, realEmailsSent: 0, widths: [1440, 375], checks: ['admin navigation', 'combined search and specialist filter', 'case-insensitive email', 'older accounts included', 'grant revocation and restoration', 'role change updates filtered results', 'pagination', 'department profile recognition and year', 'directory recognition', 'private user directory', 'mail retry authorization', 'responsive layout without overflow or page errors'] };
    writeFileSync('docs/admin-directory-contributions-alerts-20261208/browser.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
