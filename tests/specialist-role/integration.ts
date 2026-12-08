import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { prisma } from '../../src/lib/prisma';
import { hashPassword, verifyPassword } from '../../src/lib/password';
import { POST as signup } from '../../src/app/api/auth/signup/route';
import { TERMS_VERSION } from '../../src/lib/terms-consent';
import { decideRegistration } from '../../src/lib/server/registration-decision';
import { replaySignupDeletion } from '../../src/lib/server/signup-deletion-restore';
import { backfillSpecialistRoles } from '../../src/lib/server/specialist-role-backfill';
import { setManagedUserRole, UserRoleError } from '../../src/lib/server/user-role-management';
import { toAppSession, createSessionToken } from '../../src/lib/auth';
import { parseSessionTokenEdge } from '../../src/lib/auth-edge';
import { canEditDepartment } from '../../src/server/department-editors/service';
assert.equal(new URL(process.env.DATABASE_URL!).hostname, 'ep-frosty-pine-amqheqmn.c-5.us-east-1.aws.neon.tech');
const password = 'Specialist-Isolated-2026!';
const checks: string[] = [];
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function stableUsers() {
  const rows = await prisma.user.findMany({ orderBy: { id: 'asc' } });
  return digest(rows.map(({ roleKey, updatedAt, ...rest }) => rest));
}
async function main() {
  const passwordHash = await hashPassword(password);
  const users: Record<string, string> = {};
  for (const [key, roleKey, roleStatus] of [['admin', 'ADMIN', 'specialist'], ['representative', 'REPRESENTATIVE', 'specialist'], ['resident', 'RESIDENT', 'resident'], ['student', 'STUDENT', 'intern'], ['legacy', 'RESIDENT', 'specialist']] as const) {
    users[key] = (await prisma.user.create({ data: { email: `specialist-role-${key}-${Date.now()}@example.invalid`, fullName: `בדיקת תפקיד ${key}`, passwordHash, roleKey, roleStatus, emailVerified: true, verificationStatus: 'VERIFIED' } })).id;
  }
  const department = await prisma.department.findFirstOrThrow({ where: { importStableKey: { not: null }, residentsCount: { gt: 0 } }, select: { id: true, institutionId: true } });
  await prisma.departmentEditorGrant.create({ data: { userId: users.resident, departmentId: department.id } });
  await prisma.departmentEditorGrant.create({ data: { userId: users.legacy, departmentId: department.id } });
  const beforeUsers = await stableUsers();
  const beforeGrants = digest(await prisma.departmentEditorGrant.findMany({ orderBy: [{ userId: 'asc' }, { departmentId: 'asc' }] }));
  const preview = await backfillSpecialistRoles(prisma);
  assert(preview.eligible >= 1);
  const repaired = await backfillSpecialistRoles(prisma, true); assert.equal(repaired.changed, preview.eligible);
  assert.equal(await stableUsers(), beforeUsers);
  assert.equal(digest(await prisma.departmentEditorGrant.findMany({ orderBy: [{ userId: 'asc' }, { departmentId: 'asc' }] })), beforeGrants);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: users.admin } })).roleKey, 'ADMIN');
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: users.representative } })).roleKey, 'REPRESENTATIVE');
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: users.resident } })).roleKey, 'RESIDENT');
  assert.equal((await backfillSpecialistRoles(prisma, true)).changed, 0);
  assert(await canEditDepartment(users.legacy, department.id));
  const legacy = await prisma.user.findUniqueOrThrow({ where: { id: users.legacy } });
  assert(await verifyPassword(password, legacy.passwordHash));
  assert.equal(toAppSession(legacy).role, 'specialist');
  assert.equal((await parseSessionTokenEdge(createSessionToken({ userId: legacy.id, role: 'specialist' })))?.role, 'specialist');
  checks.push('existing specialists corrected only from explicit status; passwords, verification, grants and unrelated roles unchanged; rerun is idempotent; new session role accepted');

  await assert.rejects(() => setManagedUserRole(users.resident, users.student, 'SPECIALIST'), e => e instanceof UserRoleError && e.status === 403);
  await setManagedUserRole(users.admin, users.legacy, 'RESIDENT');
  await decideRegistration({ userId: users.legacy, actorId: users.admin, approved: true });
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: users.legacy } })).roleStatus, 'resident');
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: users.legacy } })).roleKey, 'RESIDENT');
  await setManagedUserRole(users.admin, users.legacy, 'SPECIALIST');
  await decideRegistration({ userId: users.legacy, actorId: users.admin, approved: true });
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: users.legacy } })).roleKey, 'SPECIALIST');
  assert(await canEditDepartment(users.legacy, department.id));
  checks.push('admin transitions synchronize professional status; approval preserves chosen classification and department grant; non-admin changes denied');

  const realFetch = globalThis.fetch; let mailIntercepted = 0;
  const envBefore = { NODE_ENV: process.env.NODE_ENV, RESEND_API_KEY: process.env.RESEND_API_KEY, EMAIL_FROM: process.env.EMAIL_FROM };
  Object.assign(process.env, { NODE_ENV: 'production', RESEND_API_KEY: 'isolated-test-no-delivery', EMAIL_FROM: 'test@example.invalid' });
  globalThis.fetch = async input => { assert.equal(String(input), 'https://api.resend.com/emails'); mailIntercepted++; return new Response('{}', { status: 200 }); };
  try {
    for (const workplace of ['hospital', 'community']) {
      const email = `specialist-signup-${workplace}-${Date.now()}@example.invalid`;
      const form = new FormData();
      for (const key of ['phone', 'studentTrack', 'studentYear', 'medicalFaculty', 'experienceContributionCategory']) form.set(key, '');
      for (const [key, value] of Object.entries({ fullName: 'בדיקת הרשמת רופא בכיר', email, password, confirmPassword: password, roleStatus: 'specialist', specialistWorkplace: workplace, communityWorkplace: 'מרפאת בדיקה', proofConfirmed: 'true', privacyVerificationConsent: 'true', termsVersion: TERMS_VERSION, marketingConsent: 'false', experienceContributionStatus: 'not_eligible', onboardingInstitutionId: department.institutionId, onboardingDepartmentId: department.id })) form.set(key, value);
      form.set('verificationProof', new File(['%PDF-1.4\nSynthetic specialist proof only'], 'proof.pdf', { type: 'application/pdf' }));
      const response = await signup(new Request('http://localhost:3098/api/auth/signup', { method: 'POST', headers: { origin: 'http://localhost:3098', host: 'localhost:3098', 'x-forwarded-for': workplace === 'hospital' ? '127.0.0.41' : '127.0.0.42' }, body: form }));
      assert.equal(response.status, 200, JSON.stringify(await response.json()));
      const user = await prisma.user.findUniqueOrThrow({ where: { email } });
      assert.equal(user.roleKey, 'SPECIALIST'); assert.equal(user.roleStatus, 'specialist'); assert.equal(user.emailVerified, false); assert.equal(user.verificationStatus, 'PENDING_EMAIL_VERIFICATION');
      assert.equal(await prisma.uploadedFile.count({ where: { uploadedByUserId: user.id, category: 'USER_VERIFICATION_PROOF' } }), 1);
      await prisma.user.update({ where: { id: user.id }, data: { emailVerified: true, emailVerifiedAt: new Date(), verificationStatus: 'PENDING_ADMIN_REVIEW' } });
      await decideRegistration({ userId: user.id, actorId: users.admin, approved: true });
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).roleKey, 'SPECIALIST');
      assert.equal(await prisma.uploadedFile.count({ where: { uploadedByUserId: user.id, category: 'USER_VERIFICATION_PROOF' } }), 0);
      await prisma.user.update({ where: { id: user.id }, data: { roleKey: 'RESIDENT' } });
      assert.equal(await replaySignupDeletion({ userId: user.id, status: 'VERIFIED', deletedAt: new Date(Date.now() + 1000).toISOString() }, true), 'reconciled');
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).roleKey, 'SPECIALIST');
    }
  } finally {
    globalThis.fetch = realFetch;
    for (const [key, value] of Object.entries(envBefore)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
  assert.equal(mailIntercepted, 2);
  checks.push('real hospital/community signup creates SPECIALIST; email verification still required; approval and deletion-ledger restore preserve role; proof deletion unchanged; no real emails');
  const admin = await prisma.user.findUniqueOrThrow({ where: { id: users.admin } }), subject = await prisma.user.findUniqueOrThrow({ where: { id: users.resident } });
  writeFileSync('/private/tmp/hitmachut-specialist-fixture.json', JSON.stringify({ admin: { id: admin.id, email: admin.email }, subject: { id: subject.id, email: subject.email }, departmentId: department.id }));
  writeFileSync('docs/specialist-role-20261208/integration.json', JSON.stringify({ passed: true, correctedOnIsolatedBranch: repaired.changed, realEmailsSent: 0, checks }, null, 2));
  console.log(JSON.stringify({ passed: true, checks }));
}
main().catch(e => { console.error(e.code === 'ERR_ASSERTION' ? e.message : e.code ?? e.name, e.stack?.split('\n').filter((s: string) => s.includes('/tests/specialist-role/')).join('\n')); process.exitCode = 1; }).finally(() => prisma.$disconnect());
