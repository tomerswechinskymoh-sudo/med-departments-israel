import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { prisma } from '../../src/lib/prisma';
const migration = '202612070001_department_corrections';
const expectedHost = process.env.CORRECTIONS_MIGRATION_HOST!;
assert(['ep-odd-pine-amqmgo7p.c-5.us-east-1.aws.neon.tech', 'ep-steep-star-amlfpk98.c-5.us-east-1.aws.neon.tech'].includes(expectedHost));
assert.equal(new URL(process.env.DIRECT_URL!).hostname.replace('-pooler.', '.'), expectedHost);
assert.equal(new URL(process.env.DATABASE_URL!).hostname.replace('-pooler.', '.'), expectedHost);
assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/neondb');
async function fingerprint() {
  return prisma.$queryRawUnsafe(`SELECT 'Department' AS table_name, count(*)::text AS rows, md5(string_agg(row_to_json(t)::text, '' ORDER BY id)) AS digest FROM "Department" t
    UNION ALL SELECT 'DepartmentMetric', count(*)::text, md5(string_agg(row_to_json(t)::text, '' ORDER BY id)) FROM "DepartmentMetric" t
    UNION ALL SELECT 'DepartmentYearlyMetric', count(*)::text, md5(string_agg(row_to_json(t)::text, '' ORDER BY id)) FROM "DepartmentYearlyMetric" t
    UNION ALL SELECT 'SpecialtyMetric', count(*)::text, md5(string_agg(row_to_json(t)::text, '' ORDER BY id)) FROM "SpecialtyMetric" t
    UNION ALL SELECT 'SourceVisibility', count(*)::text, md5(string_agg(row_to_json(t)::text, '' ORDER BY id)) FROM "SourceVisibility" t`);
}
async function main() {
  const history = await prisma.$queryRaw<{ migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null }[]>`SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations"`;
  assert(!history.some(row => !row.finished_at && !row.rolled_back_at), 'Unresolved migration');
  const files = readdirSync('prisma/migrations', { withFileTypes: true }).filter(row => row.isDirectory()).map(row => row.name);
  const applied = history.filter(row => row.finished_at && !row.rolled_back_at);
  const pending = files.filter(name => !applied.some(row => row.migration_name === name));
  for (const row of applied) {
    const hash = createHash('sha256').update(readFileSync(`prisma/migrations/${row.migration_name}/migration.sql`)).digest('hex');
    const knownLegacy = row.migration_name === '202604290001_residency_navigator_profile_fields' && row.checksum === '18c8fda9605821ebc8ba284b5d3cdc3fc691ab87ba525b5573eda4b11ecf2d03' && hash === 'cbecd9b59ecbf814de11cf7ab1225c9330e7eace4422dea95efe76e19e19ae27';
    assert(hash === row.checksum || knownLegacy, 'Unexpected historical migration change: ' + row.migration_name);
  }
  assert.deepEqual(pending, [migration]);
  const before = await fingerprint();
  const report: Record<string, unknown> = { migration, backupBranch: process.env.CORRECTIONS_BACKUP_BRANCH, appliedBefore: applied.length, pending, before };
  writeFileSync('docs/department-profile-editing-20261207/production-preflight.json', JSON.stringify(report, null, 2));
  if (process.env.APPLY_CORRECTIONS_MIGRATION !== '1') { console.log('Preflight passed; migration not yet applied.'); return; }
  const result = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env: process.env, encoding: 'utf8', timeout: 180000 });
  assert.equal(result.status, 0, 'Prisma migrate deploy failed; inspect migration status');
  const after = await fingerprint();
  assert.deepEqual(after, before, 'Existing department data changed during migration');
  assert.equal(await prisma.departmentEditReview.count(), 0);
  assert.equal(await prisma.departmentFieldOverride.count(), 0);
  assert.equal(await prisma.departmentImportReview.count(), 0);
  report.passed = true; report.after = after; report.noPermissionsAssigned = true;
  writeFileSync('docs/department-profile-editing-20261207/production-migration.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: true, migration, existingDataUnchanged: true, noPermissionsAssigned: true }));
}
main().catch(e => { console.error(e.code === 'ERR_ASSERTION' ? e.message : e.code ?? e.name); process.exitCode = 1; }).finally(() => prisma.$disconnect());
