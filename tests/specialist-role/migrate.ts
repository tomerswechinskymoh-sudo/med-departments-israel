import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { prisma } from '../../src/lib/prisma';
const production = process.env.SPECIALIST_DB_TARGET === 'production';
const host = new URL(process.env.DATABASE_URL!).hostname;
assert.equal(host, production ? 'ep-odd-pine-amqmgo7p.c-5.us-east-1.aws.neon.tech' : 'ep-frosty-pine-amqheqmn.c-5.us-east-1.aws.neon.tech');
assert.equal(new URL(process.env.DIRECT_URL!).hostname, host);
const migrations = ['202612080001_specialist_role_enum', '202612080002_specialist_role_catalog'];
async function fingerprint() {
  return prisma.$queryRaw`SELECT 'User' AS name, count(*)::text AS rows, md5(string_agg(row_to_json(t)::text, '' ORDER BY id)) AS digest FROM "User" t
    UNION ALL SELECT 'DepartmentEditorGrant', count(*)::text, md5(string_agg(row_to_json(t)::text, '' ORDER BY user_id, department_id)) FROM "DepartmentEditorGrant" t
    UNION ALL SELECT 'Department', count(*)::text, md5(string_agg(row_to_json(t)::text, '' ORDER BY id)) FROM "Department" t`;
}
async function main() {
  const history = await prisma.$queryRaw<{ migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null }[]>`SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations"`;
  assert(!history.some(r => !r.finished_at && !r.rolled_back_at));
  const applied = history.filter(r => r.finished_at && !r.rolled_back_at);
  for (const row of applied) {
    const hash = createHash('sha256').update(readFileSync(`prisma/migrations/${row.migration_name}/migration.sql`)).digest('hex');
    const documentedLegacy = row.migration_name === '202604290001_residency_navigator_profile_fields' && row.checksum === '18c8fda9605821ebc8ba284b5d3cdc3fc691ab87ba525b5573eda4b11ecf2d03' && hash === 'cbecd9b59ecbf814de11cf7ab1225c9330e7eace4422dea95efe76e19e19ae27';
    assert(hash === row.checksum || documentedLegacy, 'Migration history mismatch: ' + row.migration_name);
  }
  const pending = readdirSync('prisma/migrations', { withFileTypes: true }).filter(f => f.isDirectory() && !applied.some(r => r.migration_name === f.name)).map(f => f.name).sort();
  assert.deepEqual(pending, migrations);
  const before = await fingerprint();
  const report: Record<string, unknown> = { production, backupBranch: process.env.SPECIALIST_BACKUP_BRANCH, pending, before };
  const path = `docs/specialist-role-20261208/${production ? 'production' : 'test'}-migration.json`;
  writeFileSync(path, JSON.stringify(report, null, 2));
  if (process.env.APPLY_SPECIALIST_MIGRATION !== '1') { console.log('Migration preflight passed; no changes applied'); return; }
  if (production) assert(process.env.SPECIALIST_BACKUP_BRANCH?.startsWith('br-'));
  const result = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env: process.env, encoding: 'utf8', timeout: 180000 });
  assert.equal(result.status, 0, 'Migration failed; inspect status before retrying');
  const after = await fingerprint(); assert.deepEqual(after, before);
  assert.equal((await prisma.role.findUniqueOrThrow({ where: { key: 'SPECIALIST' } })).label, 'רופא בכיר / מומחה');
  assert.equal(await prisma.user.count({ where: { roleKey: 'SPECIALIST' } }), 0, 'Account correction must wait until compatible code is deployed');
  writeFileSync(path, JSON.stringify({ ...report, after, passed: true, existingUsersAndGrantsUnchanged: true }, null, 2));
  console.log(JSON.stringify({ passed: true, production, existingUsersAndGrantsUnchanged: true }));
}
main().catch(e => { console.error(e.code === 'ERR_ASSERTION' ? e.message : e.code ?? e.name); process.exitCode = 1; }).finally(() => prisma.$disconnect());
