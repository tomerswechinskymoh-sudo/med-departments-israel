import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { prisma } from '../../src/lib/prisma';
import { backfillSpecialistRoles } from '../../src/lib/server/specialist-role-backfill';
const production = process.env.SPECIALIST_DB_TARGET === 'production';
assert.equal(new URL(process.env.DATABASE_URL!).hostname, production ? 'ep-odd-pine-amqmgo7p.c-5.us-east-1.aws.neon.tech' : 'ep-frosty-pine-amqheqmn.c-5.us-east-1.aws.neon.tech');
const digest = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
async function main() {
  const before = await prisma.user.findMany({ orderBy: { id: 'asc' } });
  const eligible = before.filter(u => u.roleStatus === 'specialist' && ['STUDENT', 'RESIDENT'].includes(u.roleKey));
  const stableUsers = (rows: typeof before) => digest(rows.map(({ roleKey, updatedAt, ...rest }) => rest));
  const stableData = () => prisma.$queryRaw`SELECT 'DepartmentEditorGrant' AS name, count(*)::text AS rows, md5(string_agg(row_to_json(t)::text, '' ORDER BY user_id, department_id)) AS digest FROM "DepartmentEditorGrant" t
    UNION ALL SELECT 'Department', count(*)::text, md5(string_agg(row_to_json(t)::text, '' ORDER BY id)) FROM "Department" t
    UNION ALL SELECT 'RepresentativeAssignment', count(*)::text, md5(string_agg(row_to_json(t)::text, '' ORDER BY id)) FROM "RepresentativeAssignment" t`;
  const dataBefore = await stableData();
  if (process.env.APPLY_SPECIALIST_BACKFILL !== '1') { console.log(JSON.stringify({ dryRun: true, production, eligible: eligible.length })); return; }
  if (production) {
    assert(process.env.SPECIALIST_BACKUP_BRANCH?.startsWith('br-'));
    assert.match(process.env.SPECIALIST_DEPLOYED_COMMIT ?? '', /^[a-f0-9]{40}$/);
  }
  const result = await backfillSpecialistRoles(prisma, true);
  assert.equal(result.changed, eligible.length);
  const after = await prisma.user.findMany({ orderBy: { id: 'asc' } });
  assert.equal(stableUsers(after), stableUsers(before), 'Account fields other than role/updatedAt changed; review before continuing');
  assert.deepEqual(await stableData(), dataBefore, 'Department data or permissions changed; review before continuing');
  for (const user of after) {
    const previous = before.find(u => u.id === user.id)!;
    assert.equal(user.roleKey, eligible.some(u => u.id === user.id) ? 'SPECIALIST' : previous.roleKey);
  }
  assert.equal((await backfillSpecialistRoles(prisma)).eligible, 0);
  const audits = await prisma.auditLog.count({ where: { action: 'admin.specialist_role_corrected', entityId: { in: eligible.map(u => u.id) } } });
  assert(audits >= result.changed);
  const report = { passed: true, production, changed: result.changed, deployedCommit: process.env.SPECIALIST_DEPLOYED_COMMIT, backupBranch: process.env.SPECIALIST_BACKUP_BRANCH, passwordsVerificationAndOtherAccountFieldsUnchanged: true, departmentDataAndGrantsUnchanged: true, unaffectedRolesUnchanged: true, remainingMisclassifiedSpecialists: 0 };
  writeFileSync(`docs/specialist-role-20261208/${production ? 'production' : 'test'}-backfill.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
main().catch(e => { console.error(e.code === 'ERR_ASSERTION' ? e.message : e.code ?? e.name); process.exitCode = 1; }).finally(() => prisma.$disconnect());
