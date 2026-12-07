import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, type BrowserContext } from "playwright";
import { prisma } from "../../src/lib/prisma";
import { createSessionToken } from "../../src/lib/auth";
import { TERMS_NOTICE, TERMS_VERSION } from "../../src/lib/terms-consent";
import { consentSubject, recordTermsConsent, searchConsentId, TERMS_BROWSER_COOKIE } from "../../src/lib/server/terms-consent";

async function main() {
// These tests create synthetic records only on the dedicated isolated branch.
assert.equal(new URL(process.env.DATABASE_URL!).hostname.replace("-pooler.", "."), "ep-lucky-flower-amolm6o7.c-5.us-east-1.aws.neon.tech");
const base = "http://localhost:3197";
const output = "docs/terms-consent-20261207";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const results: string[] = [];
const failures: string[] = [];
const pass = (name: string) => { results.push(name); console.log(`PASS ${name}`); };
const api = (context: BrowserContext, data: unknown, origin = base) => context.request.post(base + "/api/terms/acceptance", { headers: { Origin: origin }, data });
const accepted = { accepted: true, version: TERMS_VERSION };
const newUser = () => prisma.user.create({ data: { email: `terms-${randomUUID()}@example.invalid`, fullName: "בדיקת תנאי שימוש", passwordHash: "not-a-password", roleKey: "STUDENT", emailVerified: true, verificationStatus: "VERIFIED" } });
async function authenticated(userId: string) {
  const context = await browser.newContext();
  await context.addCookies([{ name: "med_departments_session", value: createSessionToken({ userId, role: "student" }), url: base }]);
  return context;
}

try {
  const anonymous = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await anonymous.newPage();
  page.on("pageerror", error => failures.push(error.message));
  await page.goto(base);
  assert.equal(await page.getByRole("dialog").count(), 0);
  await page.getByRole("navigation", { name: "ניווט ראשי" }).getByRole("link", { name: "חיפוש והשוואת מחלקות" }).click();
  const dialog = page.getByRole("dialog", { name: "תנאי שימוש", exact: true });
  await dialog.waitFor();
  assert.equal(await page.locator("#department-results").count(), 0);
  for (const paragraph of TERMS_NOTICE) assert((await dialog.innerText()).includes(paragraph));
  const continueButton = dialog.getByRole("button", { name: "אישור והמשך לחיפוש" });
  assert(await continueButton.isDisabled());
  await page.screenshot({ path: `${output}/desktop.png`, fullPage: true });
  await page.keyboard.press("Escape");
  await page.waitForURL(base + "/");
  assert.equal((await (await anonymous.request.get(base + "/api/terms/acceptance")).json()).accepted, false);
  pass("home navigation shows terms; cancel and Escape do not record consent");

  await page.goto(base + "/departments?search=בדיקה");
  await dialog.waitFor();
  await page.keyboard.press("Shift+Tab");
  assert(await page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement)));
  for (let index = 0; index < 12; index++) await page.keyboard.press("Tab");
  assert(await page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement)));
  await dialog.getByRole("checkbox").check();
  await page.route("**/api/terms/acceptance", route => route.request().method() === "POST"
    ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "האישור לא נשמר. נסו שוב כדי להמשיך לחיפוש." }) })
    : route.continue());
  await continueButton.click();
  await dialog.getByRole("alert").waitFor();
  assert.equal(await page.locator("#department-results").count(), 0);
  assert.equal((await anonymous.cookies()).some(c => c.name === TERMS_BROWSER_COOKIE), false);
  await page.unroute("**/api/terms/acceptance");
  pass("keyboard focus stays in the dialog; save failure keeps search blocked and permits retry");
  await continueButton.click();
  await page.locator("#department-results").waitFor({ timeout: 60_000 });
  assert.equal(new URL(page.url()).searchParams.get("search"), "בדיקה");
  const cookie = (await anonymous.cookies()).find(c => c.name === TERMS_BROWSER_COOKIE)!;
  assert(cookie.httpOnly && cookie.sameSite === "Lax");
  const subject = consentSubject(null, cookie.value)!;
  const first = await prisma.auditLog.findUniqueOrThrow({ where: { id: searchConsentId(subject) } });
  assert.equal(first.actorUserId, null);
  assert.notEqual(first.entityId, cookie.value);
  assert.deepEqual((first.metadata as any).notice, TERMS_NOTICE);
  assert.equal((first.metadata as any).version, TERMS_VERSION);
  assert.equal((first.metadata as any).source, "department-search");
  const repeated = await Promise.all(Array.from({ length: 4 }, () => api(anonymous, accepted)));
  assert(repeated.every(r => r.status() === 200));
  const after = await prisma.auditLog.findUniqueOrThrow({ where: { id: first.id } });
  assert.equal(after.createdAt.getTime(), first.createdAt.getTime());
  await page.reload();
  await page.locator("#department-results").waitFor();
  assert.equal(await dialog.count(), 0);
  const anotherTab = await anonymous.newPage();
  await anotherTab.goto(base + "/departments");
  await anotherTab.locator("#department-results").waitFor();
  pass("anonymous consent persists in database across refresh and tabs; retries preserve original timestamp and filters");

  const fresh = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const mobile = await fresh.newPage();
  await mobile.goto(base + "/departments");
  const mobileDialog = mobile.getByRole("dialog", { name: "תנאי שימוש", exact: true });
  await mobileDialog.waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await mobile.screenshot({ path: `${output}/mobile-top.png`, fullPage: true });
  await mobileDialog.getByRole("checkbox").scrollIntoViewIfNeeded();
  await mobile.screenshot({ path: `${output}/mobile-confirm.png`, fullPage: true });
  await mobileDialog.getByRole("checkbox").check();
  await mobileDialog.getByRole("button", { name: "אישור והמשך לחיפוש" }).click();
  await mobile.locator("#department-results").waitFor({ timeout: 60_000 });
  await fresh.clearCookies();
  await mobile.reload();
  await mobileDialog.waitFor();
  pass("fresh browser and cleared cookies require consent; mobile text and actions are usable without horizontal overflow");

  assert.equal((await api(fresh, { accepted: false, version: TERMS_VERSION })).status(), 400);
  assert.equal((await api(fresh, { accepted: "true", version: TERMS_VERSION })).status(), 400);
  assert.equal((await api(fresh, { accepted: true, version: "old-version" })).status(), 400);
  assert.equal((await api(fresh, accepted, "https://example.invalid")).status(), 403);
  assert.equal((await fresh.request.post(base + "/api/terms/acceptance", { data: accepted })).status(), 403);
  pass("server rejects missing/false consent, stale versions, cross-origin and originless writes");

  const user = await newUser();
  await prisma.$transaction(tx => recordTermsConsent(tx, { type: "user", id: user.id }, "signup"));
  const account = await authenticated(user.id);
  // Registration consent suffices, including on a second device without a browser cookie.
  await account.addCookies([{ name: TERMS_BROWSER_COOKIE, value: cookie.value, url: base }]);
  assert.deepEqual(await (await account.request.get(base + "/api/terms/acceptance")).json(), { accepted: true, required: false, version: TERMS_VERSION });
  const accountPage = await account.newPage();
  await accountPage.goto(base + "/departments");
  await accountPage.locator("#department-results").waitFor();
  assert.equal(await accountPage.getByRole("dialog").count(), 0);
  assert.equal(await prisma.auditLog.count({ where: { id: searchConsentId({ type: "user", id: user.id }) } }), 0);
  const otherDevice = await authenticated(user.id);
  assert.deepEqual(await (await otherDevice.request.get(base + "/api/terms/acceptance")).json(), { accepted: true, required: false, version: TERMS_VERSION });
  const otherDevicePage = await otherDevice.newPage();
  await otherDevicePage.goto(base + "/departments");
  await otherDevicePage.locator("#department-results").waitFor();
  assert.equal(await otherDevicePage.getByRole("dialog").count(), 0);
  const second = await newUser();
  const otherAccount = await authenticated(second.id);
  await otherAccount.addCookies([{ name: TERMS_BROWSER_COOKIE, value: cookie.value, url: base }]);
  assert.deepEqual(await (await otherAccount.request.get(base + "/api/terms/acceptance")).json(), { accepted: false, required: false, version: TERMS_VERSION });
  const legacyPage = await otherAccount.newPage();
  await legacyPage.goto(base + "/departments");
  await legacyPage.locator("#department-results").waitFor();
  assert.equal(await legacyPage.getByRole("dialog").count(), 0);
  assert.equal(await prisma.auditLog.count({ where: { actorUserId: second.id, action: "terms.accepted" } }), 0);
  await otherDevice.clearCookies();
  await otherDevicePage.reload();
  await otherDevicePage.getByRole("dialog", { name: "תנאי שימוש", exact: true }).waitFor();
  pass("signup consent skips the search prompt across devices; existing accounts are exempt without fabricated records; signed-out visitors still see the gate");

  const rollbackUser = await newUser();
  await assert.rejects(prisma.$transaction(async tx => {
    await recordTermsConsent(tx, { type: "user", id: rollbackUser.id }, "signup");
    throw new Error("synthetic rollback");
  }));
  assert.equal(await prisma.auditLog.count({ where: { actorUserId: rollbackUser.id, action: "terms.accepted" } }), 0);
  pass("consent participates in the registration transaction and rolls back on failure");

  const { POST: signup } = await import("../../src/app/api/auth/signup/route");
  const email = `terms-signup-${randomUUID()}@example.invalid`;
  const data: Record<string, any> = { fullName: "בדיקת הרשמה", email, password: "Synthetic12345!", confirmPassword: "Synthetic12345!", roleStatus: "other", proofConfirmed: "true", privacyVerificationConsent: "true", marketingConsent: "false", termsVersion: TERMS_VERSION, verificationProof: { name: "synthetic.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nsynthetic consent test") } };
  for (const key of ["phone", "studentTrack", "studentYear", "medicalFaculty", "onboardingInstitutionId", "onboardingDepartmentId", "experienceContributionStatus", "experienceContributionCategory"]) data[key] = "";
  const register = async (values: Record<string, any>) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(values)) {
      if (key === "verificationProof") form.set(key, new File([value.buffer], value.name, { type: value.mimeType }));
      else form.set(key, value);
    }
    const previousFetch = global.fetch, previousInfo = console.info;
    // Prevent all outbound service email and suppress the development verification link.
    global.fetch = async () => new Response("{}", { status: 200 });
    console.info = () => {};
    try { return await signup(new Request(base + "/api/auth/signup", { method: "POST", headers: { Origin: base, Host: "localhost:3197" }, body: form })); }
    finally { global.fetch = previousFetch; console.info = previousInfo; }
  };
  assert.equal((await register({ ...data, privacyVerificationConsent: "false" })).status, 400);
  assert.equal((await register({ ...data, termsVersion: "old-version" })).status, 400);
  assert.equal((await register({ ...data, termsVersion: "" })).status, 400);
  assert.equal(await prisma.user.count({ where: { email } }), 0);
  const registered = await register(data);
  assert.equal(registered.status, 200, await registered.text());
  const created = await prisma.user.findUniqueOrThrow({ where: { email } });
  const consent = await prisma.auditLog.findFirstOrThrow({ where: { actorUserId: created.id, action: "terms.accepted" } });
  assert.equal((consent.metadata as any).source, "signup");
  assert.deepEqual((consent.metadata as any).notice, TERMS_NOTICE);
  assert((consent.metadata as any).termsDocument.sections.length > 0);
  assert((consent.metadata as any).privacyDocument.sections.length > 0);
  assert.equal(created.marketingConsent, false);
  assert.equal(await prisma.auditLog.count({ where: { id: searchConsentId({ type: "user", id: created.id }) } }), 0);
  pass("actual signup rejects absent/stale agreement and saves exact terms/privacy snapshots with account atomically");
  assert.deepEqual(failures, []);
  await writeFile(`${output}/browser-results.json`, JSON.stringify({ passed: true, isolatedBranch: "br-mute-rain-amhup60j", checks: results, consoleErrors: failures, productionWrites: false }, null, 2));
} finally {
  await browser.close();
  await prisma.$disconnect();
}

}
main().catch(error => { console.error(error); process.exitCode = 1; });
