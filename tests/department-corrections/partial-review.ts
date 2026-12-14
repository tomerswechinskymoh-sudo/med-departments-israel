import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { prisma } from '../../src/lib/prisma';
import { saveDepartmentEdits } from '../../src/server/department-editors/service';
import { reviewCorrection } from '../../src/server/department-editors/corrections';
assert.equal(new URL(process.env.DATABASE_URL!).hostname.replace('-pooler.', '.'), 'ep-steep-star-amlfpk98.c-5.us-east-1.aws.neon.tech');
const fixture = JSON.parse(readFileSync('/private/tmp/hitmachut-corrections-fixture.json', 'utf8'));
async function main() {
  const target = await prisma.department.findFirstOrThrow({ where: { name: { contains: 'בדיקת קובץ' } }, orderBy: { createdAt: 'desc' } });
  const save = async (changes: object) => {
    const d = await prisma.department.findUniqueOrThrow({ where: { id: target.id } });
    await saveDepartmentEdits(fixture.users.RESIDENT, target.id, { version: d.updatedAt.toISOString(), changes });
    return prisma.departmentEditReview.findFirstOrThrow({ where: { departmentId: target.id }, orderBy: { createdAt: 'desc' } });
  };
  const a = await save({ about: 'תיאור ראשון', publicContactPhone: '03-7777777' });
  const b = await save({ about: 'תיאור חדש יותר' });
  await reviewCorrection(fixture.users.ADMIN, a.id, a.updatedAt.toISOString(), 'APPROVE', { publicContactPhone: '03-8888888' });
  const d = await prisma.department.findUniqueOrThrow({ where: { id: target.id } });
  assert.equal(d.about, 'תיאור חדש יותר'); assert.equal(d.publicContactPhone, '03-8888888');
  await reviewCorrection(fixture.users.ADMIN, b.id, b.updatedAt.toISOString(), 'APPROVE', b.changes);
  const latestA = await prisma.departmentEditReview.findUniqueOrThrow({ where: { id: a.id } });
  await assert.rejects(() => reviewCorrection(fixture.users.ADMIN, a.id, latestA.updatedAt.toISOString(), 'REJECT', { publicContactPhone: '03-8888888' }), /כבר טופל/);
  const c = await save({ about: 'תיקון חדש לדחייה' });
  await reviewCorrection(fixture.users.ADMIN, c.id, c.updatedAt.toISOString(), 'REJECT', c.changes);
  assert.equal((await prisma.departmentEditReview.findUniqueOrThrow({ where: { id: a.id } })).status, 'APPROVED');
  assert.equal((await prisma.departmentEditReview.findUniqueOrThrow({ where: { id: b.id } })).status, 'APPROVED');
  assert.equal((await prisma.department.findUniqueOrThrow({ where: { id: target.id } })).about, 'תיאור חדש יותר');
  writeFileSync('docs/department-profile-editing-20261207/partial-review.json', JSON.stringify({ passed: true, checks: ['remaining fields can be reviewed after a newer edit replaces another field', 'approval does not overwrite newer edit', 'approved history cannot be re-reviewed', 'new rejection restores approved values without reopening them'] }, null, 2));
  console.log('Partial review concurrency checks passed');
}
main().catch(e => { console.error(e.code ?? e.name, e.message?.split('\n').slice(-5).join('\n')); process.exitCode = 1; }).finally(() => prisma.$disconnect());
