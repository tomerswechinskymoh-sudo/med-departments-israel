import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const base = 'http://localhost:3098';
const fixture = JSON.parse(readFileSync('/private/tmp/hitmachut-corrections-fixture.json', 'utf8'));
async function main() {
  const browser = await chromium.launch({ channel: 'chrome' });
  const errors: string[] = [];
  try {
    const member = await browser.newContext(), admin = await browser.newContext(), outsider = await browser.newContext();
    const page = await member.newPage(); page.setDefaultTimeout(45000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/my-departments/import-updates/${fixture.reviewId}`);
    await page.waitForURL(/\/login\?next=/);
    await page.getByLabel('אימייל', { exact: true }).fill('editor-resident@example.invalid');
    await page.locator('#login-password').fill('Editor-Isolated-Test-2026!');
    await page.getByRole('button', { name: 'התחברות', exact: true }).click();
    await page.waitForURL(`**/my-departments/import-updates/${fixture.reviewId}`);
    await page.getByRole('heading', { name: 'האם נתוני המחלקה עדיין עדכניים?' }).waitFor();
    await page.getByText('תיאור להשוואה בדפדפן', { exact: true }).waitFor();
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      await page.screenshot({ path: `docs/department-profile-editing-20261207/comparison-${width}.png`, fullPage: true });
    }
    const logIn = async (context: typeof admin, role: string) => {
      const r = await context.request.post(base + '/api/auth/login', { headers: { Origin: base }, data: { email: `editor-${role}@example.invalid`, password: 'Editor-Isolated-Test-2026!' } }); assert.equal(r.status(), 200);
    };
    await logIn(admin, 'admin'); await logIn(outsider, 'student');
    const privateResponse = await outsider.request.get(`${base}/my-departments/import-updates/${fixture.reviewId}`);
    assert(!(await privateResponse.text()).includes('תיאור להשוואה בדפדפן'), 'Foreign comparison content must not be rendered');
    assert.equal((await outsider.request.post(`${base}/api/department-editor/import-updates/${fixture.reviewId}`, { headers: { Origin: base }, data: { actions: {} } })).status(), 403);
    assert.equal((await member.request.post(`${base}/api/department-editor/import-updates/${fixture.reviewId}`, { headers: { Origin: 'https://example.invalid' }, data: { actions: {} } })).status(), 403);
    const adminPage = await admin.newPage(); adminPage.setDefaultTimeout(45000); adminPage.on('pageerror', e => errors.push(e.message));
    await adminPage.goto(base + '/admin/department-corrections');
    await adminPage.getByRole('heading', { name: 'תיקוני מחלקות ועדכוני קבצים', exact: true }).waitFor();
    const review = adminPage.locator(`#correction-${fixture.editId}`);
    await review.getByLabel('תיאור קצר לאישור', { exact: true }).fill('תיאור קצר שתוקן על ידי מנהל בבדיקה');
    await review.getByRole('button', { name: 'אישור ושמירת הערכים' }).click();
    await review.getByRole('status').filter({ hasText: 'התיקון טופל' }).waitFor();
    for (const width of [1440, 375]) {
      await adminPage.setViewportSize({ width, height: 1000 });
      assert.equal(await adminPage.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      await adminPage.screenshot({ path: `docs/department-profile-editing-20261207/admin-${width}.png`, fullPage: true });
    }
    const radios = page.locator('input[value="KEEP"]');
    for (let i = 0; i < await radios.count(); i++) await radios.nth(i).check();
    await page.locator('input[name="residentsCount"][value="IMPORT"]').check();
    await page.getByRole('button', { name: 'שמירת הבחירות' }).click();
    await page.getByText('הבקשה כבר טופלה.', { exact: true }).waitFor();
    await page.reload(); await page.getByText('הבקשה כבר טופלה.', { exact: true }).waitFor();
    await page.getByRole('link', { name: 'יש עדכון אחר — לעריכת המחלקה' }).click();
    assert.equal(await page.locator('[name="residentsCount"]').inputValue(), '5');
    assert.equal(await page.locator('[name="shortSummary"]').inputValue(), 'תיאור קצר שתוקן על ידי מנהל בבדיקה');
    await page.locator('[name="about"]').fill('תיאור שנערך בדפדפן לבדיקת פרסום מיידי');
    await page.locator('[name="publicContactPhone"]').fill('03-9999988');
    await page.getByRole('button', { name: 'שמירת נתוני המחלקה' }).click();
    await page.getByRole('status').filter({ hasText: 'הנתונים נשמרו' }).waitFor();
    await page.goto(`${base}/departments/${fixture.target.slug}?departmentId=${fixture.target.id}`);
    await page.getByText('תיאור שנערך בדפדפן לבדיקת פרסום מיידי', { exact: true }).waitFor();
    assert((await page.locator('body').innerText()).includes('03-9999988'));
    assert.deepEqual(errors, []);
    const report = { passed: true, isolatedDatabase: true, widths: [1440, 375], checks: ['email deep link survives real login', 'private comparison rejects other user and cross-origin writes', 'admin edits and approves in UI', 'KEEP/IMPORT survive reload', 'description and contact immediately visible', 'desktop and mobile without page overflow', 'no browser errors'] };
    writeFileSync('docs/department-profile-editing-20261207/browser.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
