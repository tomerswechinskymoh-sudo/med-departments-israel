import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.SIGNUP_TEST_BASE ?? "http://localhost:3097";
const output = process.env.RABIN_BROWSER_REPORT ?? "docs/rabin-missing-only-20261203/browser-local.json";
const baselinePath = "docs/rabin-picker-20261203/browser-before.json";
const captureBaseline = process.env.RABIN_CAPTURE_BASELINE === "1";
const groupNames = ['ביה"ח בילינסון מרכז רפואי רבין', 'ביה"ח השרון מרכז רפואי רבין', 'מרכז רפואי רבין'];
type Option = { value: string; label: string };
type Snapshot = Record<string, { institution: Option; departments: Option[] }>;
type Captures = { signup: Snapshot; experience: Snapshot };
const catalog: { id: string; institution: { id: string; name: string }; specialty: { id: string; name: string } }[] =
  JSON.parse(readFileSync("/private/tmp/hitmachut-signup-options.json", "utf8"));
const records = new Map(catalog.map(d => [d.id, d]));

async function main() {
  const browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  let signupPayload: FormData | undefined;
  await context.route("**/*", async route => {
    const request = route.request();
    if (!["GET", "HEAD"].includes(request.method())) {
      assert.equal(new URL(request.url()).pathname, "/api/auth/signup");
      signupPayload = await new Request(request.url(), { method: "POST", headers: request.headers(), body: new Uint8Array(request.postDataBuffer()!) }).formData();
      return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "בדיקת רשימה בלבד — לא נוצר חשבון" }) });
    }
    return new URL(request.url()).origin === new URL(base).origin ? route.continue() : route.abort();
  });
  const options = (selector: string) => page.locator(selector + ' option:not([value=""])').evaluateAll(nodes => nodes.map(n => ({ value: (n as HTMLOptionElement).value, label: n.textContent! })));
  const capture = async (institutionSelector: string, departmentSelector: string): Promise<Snapshot> => {
    const result: Snapshot = {};
    for (const institution of await options(institutionSelector)) {
      await page.locator(institutionSelector).selectOption(institution.value);
      result[institution.value] = { institution, departments: await options(departmentSelector) };
    }
    return result;
  };
  try {
    assert.equal((await page.goto(base + "/signup"))?.status(), 200);
    await page.locator('[name="roleStatus"]').selectOption("resident");
    const signup = await capture('[name="onboardingInstitutionId"]', '[name="onboardingDepartmentId"]');
    const institutions = Object.values(signup).map(x => x.institution);
    const rabin = institutions.find(i => i.label === "מרכז רפואי רבין")!;
    const beilinson = institutions.find(i => i.label === groupNames[0])!;
    const hasharon = institutions.find(i => i.label === groupNames[1])!;
    const unrelated = institutions.find(i => i.label.includes("לב השרון"))!;
    assert(rabin && beilinson && unrelated);
    // Use an existing, exact department ID; never invent a review target.
    const eyeId = "cmpnienno08hq11deeu3pag2z";
    await page.locator('[name="onboardingInstitutionId"]').selectOption(captureBaseline ? rabin.value : beilinson.value);
    await page.locator('[name="onboardingDepartmentId"]').selectOption(eyeId);
    for (const [name, value] of Object.entries({ fullName: "בדיקה סינתטית בלבד", email: "rabin-picker@example.invalid", password: "Synthetic-only-20261203", confirmPassword: "Synthetic-only-20261203" })) await page.locator(`[name="${name}"]`).fill(value);
    await page.locator('input[type="file"]').setInputFiles({ name: "synthetic.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nSynthetic fixture only") });
    await page.locator('[name="proofConfirmed"]').check();
    await page.locator('[name="privacyVerificationConsent"]').check();
    await page.getByRole("button", { name: "המשך לשיתוף חוויה" }).click();
    const reviewDepartment = page.locator('select[name="departmentId"]');
    await reviewDepartment.waitFor();
    assert.equal(await reviewDepartment.inputValue(), eyeId);
    const reviewInstitutionSelector = 'select:not([name])';
    assert.equal(await page.locator(reviewInstitutionSelector).count(), 1);
    const experience = await capture(reviewInstitutionSelector, 'select[name="departmentId"]');
    const captures: Captures = { signup, experience };
    if (captureBaseline) {
      assert.equal(signupPayload, undefined);
      writeFileSync(baselinePath, JSON.stringify(captures, null, 2) + "\n");
      console.log(JSON.stringify({ captured: true, institutions: institutions.length, serverMutations: 0 }));
      return;
    }
    const before: Captures = JSON.parse(readFileSync(baselinePath, "utf8"));
    for (const stage of ["signup", "experience"] as const) {
      assert.deepEqual(Object.keys(captures[stage]), Object.keys(before[stage]));
      const union = Object.values(before[stage]).filter(x => groupNames.includes(x.institution.label)).flatMap(x => x.departments);
      const sorted = (rows: Option[]) => [...rows].sort((a, b) => a.value.localeCompare(b.value));
      assert.equal(new Set(union.map(x => x.value)).size, union.length);
      for (const [id, row] of Object.entries(captures[stage])) {
        if (groupNames.includes(row.institution.label)) {
          const local = before[stage][id].departments;
          const localIds = new Set(local.map(d => d.value));
          const localSpecialties = new Set(local.map(d => records.get(d.value)!.specialty.id));
          const expected = union.filter(d => localIds.has(d.value) || !localSpecialties.has(records.get(d.value)!.specialty.id));
          assert.deepEqual(sorted(row.departments), sorted(expected));
          const internal = row.departments.filter(d => records.get(d.value)!.specialty.name === "רפואה פנימית");
          assert.deepEqual(sorted(internal), sorted(local.filter(d => records.get(d.value)!.specialty.name === "רפואה פנימית")), "Foreign internal-medicine wards leaked into " + row.institution.label);
        }
        else assert.deepEqual(row, before[stage][id], "Unrelated institution changed: " + row.institution.label);
      }
    }
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.locator(reviewInstitutionSelector).selectOption(rabin.value);
      await reviewDepartment.selectOption(eyeId);
      for (const institution of institutions.filter(i => groupNames.includes(i.label))) {
        await page.locator(reviewInstitutionSelector).selectOption(institution.value);
        assert.equal(await reviewDepartment.inputValue(), eyeId);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      const localInternal = catalog.find(d => d.institution.id === beilinson.value && d.specialty.name === "רפואה פנימית")!;
      await page.locator(reviewInstitutionSelector).selectOption(beilinson.value);
      await reviewDepartment.selectOption(localInternal.id);
      await page.locator(reviewInstitutionSelector).selectOption(hasharon.value);
      assert.equal(await reviewDepartment.inputValue(), "", "A Beilinson ward must not remain selected under Hasharon");
    }
    await page.locator(reviewInstitutionSelector).selectOption(unrelated.value);
    assert.equal(await reviewDepartment.inputValue(), "");
    await page.getByRole("button", { name: "חזרה לפרטי ההרשמה" }).click();
    for (const institution of institutions.filter(i => groupNames.includes(i.label))) {
      await page.locator('[name="onboardingInstitutionId"]').selectOption(institution.value);
      assert.equal(await page.locator('[name="onboardingDepartmentId"]').inputValue(), eyeId);
    }
    await page.locator('[name="onboardingInstitutionId"]').selectOption(unrelated.value);
    assert.equal(await page.locator('[name="onboardingDepartmentId"]').inputValue(), "");
    const localInternal = catalog.find(d => d.institution.id === beilinson.value && d.specialty.name === "רפואה פנימית")!;
    await page.locator('[name="onboardingInstitutionId"]').selectOption(beilinson.value);
    await page.locator('[name="onboardingDepartmentId"]').selectOption(localInternal.id);
    await page.locator('[name="onboardingInstitutionId"]').selectOption(hasharon.value);
    assert.equal(await page.locator('[name="onboardingDepartmentId"]').inputValue(), "");
    await page.locator('[name="onboardingInstitutionId"]').selectOption(beilinson.value);
    await page.locator('[name="onboardingDepartmentId"]').selectOption(eyeId);
    await page.locator('[name="roleStatus"]').selectOption("specialist");
    await page.getByRole("button", { name: "יצירת חשבון" }).click();
    await page.getByRole("alert").filter({ hasText: "בדיקת רשימה בלבד" }).waitFor();
    assert.equal(signupPayload?.get("onboardingDepartmentId"), eyeId);
    assert.equal(signupPayload?.get("onboardingInstitutionId"), beilinson.value);
    assert.deepEqual(errors, []);
    const report = { passed: true, base, stages: ["signup", "experience"], choices: Object.values(signup).filter(x => groupNames.includes(x.institution.label)).map(x => ({institution: x.institution.label, departments: x.departments.length, internalMedicine: x.departments.filter(d => records.get(d.value)!.specialty.name === "רפואה פנימית").length})), onlyMissingSpecialtiesAdded: true, unchangedOtherInstitutions: institutions.length - 3, widths: [1440, 375], originalDepartmentIdPreserved: true, changingCampusClearsUnavailableWard: true, serverMutations: 0, errors };
    writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
    console.log(JSON.stringify(report));
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
