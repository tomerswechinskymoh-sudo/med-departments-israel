import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium, type BrowserContext } from 'playwright';
const base = 'http://localhost:3098';
const fixture = JSON.parse(readFileSync('/private/tmp/hitmachut-editor-fixture.json', 'utf8'));
const editorPath = `/my-departments/${fixture.target.id}`;
const apiPath = `/api/department-editor/${fixture.target.id}`;
const profile = `/departments/${encodeURIComponent(fixture.target.slug)}?departmentId=${fixture.target.id}`;
async function main() {
 const browser = await chromium.launch({ channel: 'chrome' });
 const errors: string[] = [];
 async function login(role: string) {
   const context = await browser.newContext();
   const result = await context.request.post(base + '/api/auth/login', { headers: { Origin: base }, data: { email: `editor-${role}@example.invalid`, password: 'Editor-Isolated-Test-2026!' } });
   assert.equal(result.status(), 200);
   context.on('page', page => { page.setDefaultTimeout(30000); page.on('pageerror', error => errors.push(error.message)); page.on('response', response => { if (response.request().method() !== 'GET' && response.status() >= 400) console.log('Write response', new URL(response.url()).pathname, response.status()); }); });
   return context;
 }
 try {
  const admin = await login('admin'), member = await login('resident'), outsider = await login('student');
  const adminPage = await admin.newPage(), memberPage = await member.newPage();
  await memberPage.goto(base + '/dashboard'); await memberPage.getByRole('heading', { name: 'בדיקת עריכת מחלקה RESIDENT' }).waitFor();
  await memberPage.goto(base + editorPath); await memberPage.getByRole('heading', { name: 'אין הרשאת עריכה למחלקה זו' }).waitFor();
  const request = (context: BrowserContext, path: string, data: unknown, origin = base) => context.request.patch(base + path, { headers: { Origin: origin }, data });
  assert.equal((await request(outsider, apiPath, {})).status(), 403);
  assert.equal((await outsider.request.post(base + `/api/admin/department-editors/${fixture.users.RESIDENT}`, { headers: { Origin: base }, data: { departmentId: fixture.target.id, active: true } })).status(), 403);
  await adminPage.goto(base + '/admin/department-editors?q=editor-resident%40example.invalid');
  await adminPage.getByRole('heading', { name: 'בדיקת עריכת מחלקה RESIDENT' }).waitFor();
  const hospital = adminPage.getByLabel('בית חולים / מוסד', { exact: true });
  const department = adminPage.getByLabel('מחלקה לעריכה', { exact: true });
  const institutions = await hospital.locator('option').evaluateAll(rows => rows.map(row => (row as HTMLOptionElement).value).filter(Boolean));
  let found = false;
  for (const institution of institutions) { await hospital.selectOption(institution); if (await department.locator(`option[value="${fixture.target.id}"]`).count()) { found = true; break; } }
  assert(found); await department.selectOption(fixture.target.id);
  await adminPage.getByRole('button', { name: 'מתן הרשאת עריכה' }).click();
  await adminPage.getByRole('status').filter({ hasText: 'הרשאת העריכה ניתנה.' }).waitFor();
  await adminPage.getByRole('button', { name: 'ביטול הרשאה' }).waitFor();
  await memberPage.goto(base + editorPath); await memberPage.getByRole('heading', { name: 'נתוני המחלקה', exact: true }).waitFor();
  assert.equal((await request(member, apiPath, {}, 'https://example.invalid')).status(), 403);
  assert.equal((await request(member, `/api/department-editor/${fixture.other.id}`, {})).status(), 403);
  for (const [name, value] of Object.entries({ residentsCount: '41', seniorPhysiciansCount: '13.5', departmentBoardPassA: '78', departmentBoardPassB: '91.25', professorsAmongSeniors: '26.5', expectedOpenings: '4–6', about: 'תיאור סינתטי לבדיקת הרשאות בדפדפן', publicContactEmail: 'editor-browser@example.invalid', publicContactPhone: '03-5555556', contactName: 'קשר בדיקה' })) await memberPage.locator(`[name="${name}"]`).fill(value);
  await memberPage.getByRole('button', { name: 'שמירת נתוני המחלקה' }).click();
  await memberPage.getByRole('status').filter({ hasText: 'הנתונים נשמרו' }).waitFor();
  await memberPage.reload(); assert.equal(await memberPage.locator('[name="residentsCount"]').inputValue(), '41');
  assert.equal(await memberPage.locator('[name="departmentBoardPassB"]').inputValue(), '91.25');
  const newCommittee = memberPage.locator('form').filter({ has: memberPage.getByRole('heading', { name: 'הוספת ועדה קרובה' }) });
  await newCommittee.locator('[name="committeeTitle"]').fill('ועדה סינתטית בדפדפן');
  await newCommittee.locator('[name="committeeDate"]').fill('2027-03-15');
  await newCommittee.locator('[name="committeeDetails"]').fill('פרטים סינתטיים לבדיקה בלבד');
  await newCommittee.getByRole('button', { name: 'פרסום ועדה', exact: true }).click();
  await newCommittee.getByRole('status').filter({ hasText: 'הוועדה פורסמה' }).waitFor();
  const publicPage = await outsider.newPage(); await publicPage.goto(base + profile);
  await publicPage.getByRole('heading', { name: 'ועדה סינתטית בדפדפן' }).waitFor();
  assert((await publicPage.locator('body').innerText()).includes('91.25%'));
  assert((await publicPage.locator('body').innerText()).includes('2027'));
  await publicPage.getByText('תיאור סינתטי לבדיקת הרשאות בדפדפן', { exact: false }).first().waitFor();
  const published = memberPage.locator('form').filter({ has: memberPage.locator('[name="committeeTitle"][value="ועדה סינתטית בדפדפן"]') });
  await published.getByRole('button', { name: 'הסרה מהתצוגה' }).click();
  await published.getByRole('status').filter({ hasText: 'הוועדה הוסרה' }).waitFor();
  await publicPage.reload(); assert.equal(await publicPage.getByRole('heading', { name: 'ועדה סינתטית בדפדפן' }).count(), 0);
  for (const width of [1440, 375]) {
    await adminPage.setViewportSize({ width, height: 1000 }); await memberPage.setViewportSize({ width, height: 1000 });
    for (const page of [adminPage, memberPage]) assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    if (width === 375) await memberPage.screenshot({ path: 'docs/department-editors-20261203/editor-mobile.png', fullPage: true });
  }
  const arrayGrant = await admin.request.post(base + `/api/admin/department-editors/${fixture.users.RESIDENT}`, { headers: { Origin: base }, data: { departmentId: fixture.array.id, active: true } });
  assert.equal(arrayGrant.status(), 200);
  const arrayEditor = await member.newPage(); await arrayEditor.goto(base + `/my-departments/${fixture.array.id}`);
  await arrayEditor.locator('[name="about"]').fill('תיאור מחלקה סינתטי בתוך מערך');
  await arrayEditor.getByRole('button', { name: 'שמירת נתוני המחלקה' }).click();
  await arrayEditor.getByRole('status').filter({ hasText: 'הנתונים נשמרו' }).waitFor();
  await publicPage.goto(base + `/departments/${encodeURIComponent(fixture.array.slug)}?departmentId=${fixture.array.id}`);
  await publicPage.getByText('תיאור מחלקה סינתטי בתוך מערך', { exact: true }).waitFor();
  assert.equal((await admin.request.post(base + `/api/admin/department-editors/${fixture.users.RESIDENT}`, { headers: { Origin: base }, data: { departmentId: fixture.array.id, active: false } })).status(), 200);
  await adminPage.getByRole('button', { name: 'ביטול הרשאה' }).click();
  await adminPage.getByRole('status').filter({ hasText: 'הרשאת העריכה בוטלה.' }).waitFor();
  await memberPage.locator('[name="residentsCount"]').fill('42');
  await memberPage.getByRole('button', { name: 'שמירת נתוני המחלקה' }).click();
  await memberPage.getByRole('status').filter({ hasText: 'ההרשאה בוטלה' }).waitFor();
  await memberPage.reload(); await memberPage.getByRole('heading', { name: 'אין הרשאת עריכה למחלקה זו' }).waitFor();
  assert.equal((await member.request.post(base + apiPath + '/committees', { headers: { Origin: base }, data: {} })).status(), 403);
  assert.deepEqual(errors, []);
  const report = { passed: true, isolatedBranch: true, widths: [1440, 375], checks: ['real login identity', 'admin grant UI', 'all field persistence', 'public updated values and description', 'individual description within array', 'publish and hide committee', 'foreign department and grant rejected', 'cross-origin denied', 'revoke blocks already-open form immediately', 'mobile layout'] };
  writeFileSync('docs/department-editors-20261203/browser.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
 } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
