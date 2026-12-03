import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.SIGNUP_TEST_BASE ?? "http://localhost:3097";
const reportPath = process.env.SIGNUP_BROWSER_REPORT ?? "docs/signup-catalog-20261203/browser-local.json";
const expected: { id: string; institution: { id: string; name: string }; specialty: { id: string; name: string } }[] =
  JSON.parse(readFileSync("/private/tmp/hitmachut-signup-options.json", "utf8"));
const restored = JSON.parse(readFileSync("docs/signup-catalog-20261203/integration.json", "utf8")).restoredOphthalmology as typeof expected;
const rabinNames = new Set(['ביה"ח בילינסון מרכז רפואי רבין', 'ביה"ח השרון מרכז רפואי רבין', 'מרכז רפואי רבין']);

async function main() {
  const browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  let interceptedSignup: FormData | undefined;
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(30_000);
  // No test data can reach the live API; inspect the browser's multipart request.
  await context.route("**/*", async route => {
    const request = route.request();
    if (!["GET", "HEAD"].includes(request.method())) {
      assert.equal(new URL(request.url()).pathname, "/api/auth/signup");
      interceptedSignup = await new Request(request.url(), {
        method: "POST", headers: request.headers(), body: new Uint8Array(request.postDataBuffer()!)
      }).formData();
      return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "בדיקה מקומית בלבד — לא נוצר חשבון" }) });
    }
    if (new URL(request.url()).origin !== new URL(base).origin) return route.abort();
    return route.continue();
  });
  try {
    assert.equal((await page.goto(base + "/signup"))?.status(), 200);
    const role = page.locator('[name="roleStatus"]');
    const hospital = page.locator('[name="onboardingInstitutionId"]');
    const department = page.locator('[name="onboardingDepartmentId"]');
    await role.selectOption("resident");
    let checked = 0;
    for (const institutionId of new Set(expected.map(d => d.institution.id))) {
      await hospital.selectOption(institutionId);
      const actual = await department.locator('option:not([value=""])').evaluateAll(nodes => nodes.map(n => (n as HTMLOptionElement).value));
      const selected = expected.find(d => d.institution.id === institutionId)!.institution;
      const localSpecialties = new Set(expected.filter(d => d.institution.id === institutionId).map(d => d.specialty.id));
      const wanted = expected.filter(d => d.institution.id === institutionId ||
        (rabinNames.has(selected.name) && rabinNames.has(d.institution.name) && !localSpecialties.has(d.specialty.id))).map(d => d.id);
      assert.deepEqual(actual.sort(), wanted.sort());
      checked += actual.length;
    }
    for (const eye of expected.filter(d => d.specialty.name === "מחלות עיניים")) {
      await hospital.selectOption(eye.institution.id);
      await department.selectOption(eye.id);
      assert.equal(await department.inputValue(), eye.id);
    }
    for (const [name, value] of Object.entries({ fullName: "בדיקת הרשמה סינתטית", email: "signup-catalog@example.invalid", password: "Synthetic-only-20261203", confirmPassword: "Synthetic-only-20261203" })) {
      await page.locator(`[name="${name}"]`).fill(value);
    }
    await page.locator('input[type="file"]').setInputFiles({ name: "synthetic.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nSynthetic browser fixture only") });
    await page.locator('[name="proofConfirmed"]').check();
    await page.locator('[name="privacyVerificationConsent"]').check();
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const eye of restored) {
        await hospital.selectOption(eye.institution.id);
        await department.selectOption(eye.id);
        await page.locator('button[type="submit"]').click();
        const reviewDepartment = page.locator('select[name="departmentId"]');
        await reviewDepartment.waitFor();
        assert.equal(await reviewDepartment.inputValue(), eye.id, "Lost ophthalmology choice in required experience step");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
        await page.getByRole("button", { name: "חזרה לפרטי ההרשמה" }).click();
        assert.equal(await department.inputValue(), eye.id);
      }
    }
    await role.selectOption("specialist");
    await page.locator('button[type="submit"]').click();
    await page.getByRole("alert").filter({ hasText: "בדיקה מקומית בלבד" }).waitFor();
    assert(interceptedSignup);
    assert.equal(interceptedSignup.get("onboardingDepartmentId"), restored.at(-1)!.id);
    assert.equal(interceptedSignup.get("onboardingInstitutionId"), restored.at(-1)!.institution.id);
    assert.deepEqual(errors, []);
    const report = { passed: true, base, departmentsChecked: checked, ophthalmologyChoices: expected.filter(d => d.specialty.name === "מחלות עיניים").length, restoredChoicesInExperienceAndBack: restored.length, widths: [1440, 375], registrationPayloadVerified: true, requestsToCreateAccounts: 0, errors };
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
    console.log(JSON.stringify(report));
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
