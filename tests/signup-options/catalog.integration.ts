import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { prisma } from "../../src/lib/prisma";
import { getDepartmentOptions, getSignupDepartmentOptions } from "../../src/lib/queries";

// Read-only integration: compare the registration catalog with stored imports,
// independently of the public directory's visibility rules. No users or reviews
// are created, and only non-personal department options are written to a fixture.
async function main() {
  const [setting] = await prisma.$queryRaw<{ default_transaction_read_only: string }[]>`
    SHOW default_transaction_read_only
  `;
  assert.equal(setting.default_transaction_read_only, "on");

  const originalPhase = process.env.NEXT_PHASE;
  process.env.NEXT_PHASE = "phase-production-build";
  assert.deepEqual(await getSignupDepartmentOptions(), []);
  if (originalPhase === undefined) delete process.env.NEXT_PHASE;
  else process.env.NEXT_PHASE = originalPhase;

  const [stored, signup, directory] = await Promise.all([
    prisma.department.findMany({
      where: { importStableKey: { not: null } },
      select: { id: true, residentsCount: true, specialty: { select: { id: true, name: true } } }
    }),
    getSignupDepartmentOptions(),
    getDepartmentOptions()
  ]);
  const signupIds = new Set(signup.map(d => d.id));
  const directoryIds = new Set(directory.map(d => d.id));
  assert.equal(signupIds.size, signup.length, "Duplicate registration IDs");
  assert.deepEqual([...signupIds].sort(), stored.map(d => d.id).sort());
  assert(stored.some(d => d.residentsCount === 0), "Zero-resident regression fixture required");
  for (const row of stored.filter(d => d.residentsCount === 0)) {
    assert(signupIds.has(row.id));
    assert(!directoryIds.has(row.id), "Directory visibility changed");
  }
  assert.deepEqual(
    [...new Set(signup.map(d => d.specialty.id))].sort(),
    [...new Set(stored.map(d => d.specialty.id))].sort()
  );
  for (const option of directory) {
    assert.deepEqual(signup.find(d => d.id === option.id), option, "Existing hospital affiliation changed");
  }
  const eyes = stored.filter(d => d.specialty.name === "מחלות עיניים");
  const restoredEyes = eyes.filter(d => !directoryIds.has(d.id));
  assert(restoredEyes.length > 0, "Ophthalmology regression fixture required");
  const report = {
    passed: true,
    readOnly: true,
    registrationDepartments: signup.length,
    registrationSpecialties: new Set(signup.map(d => d.specialty.id)).size,
    directoryDepartments: directory.length,
    addedDepartments: signup.filter(d => !directoryIds.has(d.id)).length,
    ophthalmologyDepartments: eyes.length,
    restoredOphthalmology: restoredEyes.map(d => signup.find(option => option.id === d.id)),
    buildFallbackDoesNotPoisonCache: true,
    existingHospitalAffiliationsPreserved: true
  };
  if (process.env.SIGNUP_CATALOG_FIXTURE) writeFileSync(process.env.SIGNUP_CATALOG_FIXTURE, JSON.stringify(signup));
  if (process.env.SIGNUP_CATALOG_REPORT) writeFileSync(process.env.SIGNUP_CATALOG_REPORT, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
}

main().catch(error => {
  console.error(error.code === "ERR_ASSERTION" ? error.message : error.code || error.name);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
