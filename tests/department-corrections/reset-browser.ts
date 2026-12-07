import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { prisma } from '../../src/lib/prisma';
import { saveDepartmentEdits } from '../../src/server/department-editors/service';
import { lockDepartment } from '../../src/server/department-editors/corrections';
import { preserveDepartmentImport } from '../../src/server/department-editors/import-reviews';
assert.equal(new URL(process.env.DATABASE_URL!).hostname.replace('-pooler.', '.'), 'ep-steep-star-amlfpk98.c-5.us-east-1.aws.neon.tech');
async function main() {
  const path = '/private/tmp/hitmachut-corrections-fixture.json', f = JSON.parse(readFileSync(path, 'utf8'));
  assert(f.target.slug.startsWith('correction-test-'));
  const d = await prisma.department.update({ where: { id: f.target.id }, data: { importStableKey: f.target.slug } });
  await saveDepartmentEdits(f.users.RESIDENT, d.id, { version: d.updatedAt.toISOString(), changes: { about: 'נערך לאחר המייל', residentsCount: 0, publicContactPhone: '03-5555000' } });
  // Reset only this synthetic fixture's review field, before its next comparison.
  await prisma.departmentFieldOverride.deleteMany({ where: { departmentId: d.id, fieldKey: 'shortSummary' } });
  const batch = await prisma.dataImportBatch.create({ data: { sourceType: 'OTHER', target: 'CUSTOM', extractionInstruction: 'Synthetic browser retry fixture' } });
  await prisma.$transaction(async tx => { await lockDepartment(tx, d.id); await preserveDepartmentImport(tx, d.id, batch.id, { about: 'תיאור להשוואה בדפדפן', residentsCount: 5, publicContactPhone: '03-1234567' }); }, { timeout: 30000 });
  const current = await prisma.department.findUniqueOrThrow({ where: { id: d.id } });
  await saveDepartmentEdits(f.users.RESIDENT, d.id, { version: current.updatedAt.toISOString(), changes: { shortSummary: 'תיקון לבדיקה בפאנל' } });
  f.editId = (await prisma.departmentEditReview.findFirstOrThrow({ where: { departmentId: d.id }, orderBy: { createdAt: 'desc' } })).id;
  f.reviewId = (await prisma.departmentImportReview.findFirstOrThrow({ where: { batchId: batch.id, departmentId: d.id } })).id;
  writeFileSync(path, JSON.stringify(f)); console.log('Synthetic browser fixture reset; public import marker included');
}
main().catch(e => { console.error(e.code ?? e.name); process.exitCode = 1; }).finally(() => prisma.$disconnect());
