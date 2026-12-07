import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { prisma } from '../../src/lib/prisma';
import { backfillCorrections } from '../../src/server/department-editors/backfill-corrections';
assert.equal(new URL(process.env.DATABASE_URL!).hostname.replace('-pooler.', '.'), 'ep-odd-pine-amqmgo7p.c-5.us-east-1.aws.neon.tech');
async function fingerprint() {
  return prisma.$queryRaw`SELECT 'Department' AS name, count(*)::text AS rows, md5(string_agg(row_to_json(t)::text, '' ORDER BY id)) AS digest FROM "Department" t
    UNION ALL SELECT 'DepartmentMetric', count(*)::text, md5(string_agg(row_to_json(t)::text, '' ORDER BY id)) FROM "DepartmentMetric" t`;
}
async function main() {
  const before = await fingerprint();
  const preview = await backfillCorrections(prisma);
  console.log(JSON.stringify({ preview }));
  if (process.env.APPLY_CORRECTIONS_BACKFILL !== '1') return;
  const result = await backfillCorrections(prisma, true);
  const after = await fingerprint(); assert.deepEqual(after, before);
  assert.equal(await prisma.departmentImportReview.count(), 0, 'No upload requests or emails are created by backfill');
  writeFileSync('docs/department-profile-editing-20261207/production-backfill.json', JSON.stringify({ passed: true, preview, result, before, after, noEmailsSent: true }, null, 2));
  console.log(JSON.stringify({ passed: true, result, existingValuesUnchanged: true, noEmailsSent: true }));
}
main().catch(e => { console.error(e.code ?? e.name, e.code === 'ERR_ASSERTION' ? e.message : 'Backfill failed'); process.exitCode = 1; }).finally(() => prisma.$disconnect());
