import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { Prisma, PrismaClient } from '@prisma/client';
import { readCombinedResidentConditions } from '../../src/server/external-survey/combined';
import { readSurveySummary, RESIDENT_SOURCE_ID } from '../../src/server/external-survey/public';
import { publicVisibleDepartmentWhere } from '../../src/lib/queries';
import { getEffectiveHospitalNameForDepartment } from '../../src/lib/effective-hospital';

const db = new PrismaClient({ log: [] });
assert.equal(new URL(process.env.DATABASE_URL!).hostname, 'ep-wild-wave-am0kpt62.c-5.us-east-1.aws.neon.tech');
const viewer = { role: 'resident', emailVerified: true, verificationStatus: 'VERIFIED' };
const checks: string[] = [];
async function main() {
  const department = await db.department.findFirstOrThrow({ where: { AND: [publicVisibleDepartmentWhere, { specialty: { slug: 'general-surgery' }, residentsCount: { gt: 0 } }] }, include: { specialty: true, institution: true, metrics: true } });
  const local = { institutionName: getEffectiveHospitalNameForDepartment(department), specialtyName: department.specialty.name, isArray: false, siblingCount: 2 };
  const before = await readCombinedResidentConditions(db, department.specialtyId, null, publicVisibleDepartmentWhere);
  const beforeLocal = await readCombinedResidentConditions(db, department.specialtyId, viewer, publicVisibleDepartmentWhere, local);
  assert.equal(before.state, 'published');
  const prefix = `combined-conditions-${randomUUID()}`;
  const rollback = new Error('ROLLBACK_SYNTHETIC_CONDITIONS');
  await assert.rejects(db.$transaction(async tx => {
    const client = tx as unknown as PrismaClient;
    const base = { departmentId: department.id, reviewerType: 'RESIDENT' as const, phone: '', overallRecommendation: 4, pros: '', cons: '', tips: '', consentToContact: false, consentToTerms: true, consentNoPatientInfo: true,
      roleDetails: { residentConditions: { version: 'resident-conditions-v1', year: 2026, monthlyDuties: 0, peers: 5 } } };
    const submission = await tx.reviewSubmission.create({ data: { ...base, id: prefix, status: 'PUBLISHED', verificationStatus: 'VERIFIED' } });
    await tx.review.create({ data: { id: prefix, departmentId: department.id, submissionId: submission.id, reviewerType: 'RESIDENT', verificationStatus: 'VERIFIED', overallRecommendation: 4, pros: '', cons: '', tips: '' } });
    const national = await readCombinedResidentConditions(client, department.specialtyId, null, publicVisibleDepartmentWhere);
    const scoped = await readCombinedResidentConditions(client, department.specialtyId, viewer, publicVisibleDepartmentWhere, local);
    for (const [original, updated] of [[before, national], [beforeLocal, scoped]]) {
      for (const key of ['shifts', 'peers']) assert.equal(updated.metrics.find(metric => metric.key === key)?.respondents, (original.metrics.find(metric => metric.key === key)?.respondents ?? 0) + 1);
      assert.equal(updated.metrics.find(metric => metric.key === 'calm')?.respondents, original.metrics.find(metric => metric.key === 'calm')?.respondents);
      assert(updated.sourceTitle?.includes('חוויות מתמחים מהאתר')); assert.equal(updated.hasSiteReports, true);
    }
    assert.deepEqual(national.quotes, []); assert.deepEqual(scoped.quotes, beforeLocal.quotes);
    checks.push('national and hospital metrics include one approved report', 'missing answers and zero duty do not invent calm ratings', 'quotes and recommendation scores remain separate');
    const serialized = JSON.stringify(national);
    for (const field of ['roleDetails','normalized','rawEncrypted','submissionId',prefix]) assert(!serialized.includes(field));
    checks.push('public DTO contains aggregates only');
    assert.deepEqual(await readCombinedResidentConditions(client, department.specialtyId, null, publicVisibleDepartmentWhere, local), { state: 'locked', metrics: [], quotes: [] });
    checks.push('hospital summary still requires verified viewer');
    for (const status of ['PENDING_REVIEW', 'REJECTED'] as const) {
      await tx.reviewSubmission.update({ where: { id: prefix }, data: { status } });
      assert.deepEqual(await readCombinedResidentConditions(client, department.specialtyId, null, publicVisibleDepartmentWhere), before);
    }
    await tx.reviewSubmission.update({ where: { id: prefix }, data: { status: 'PUBLISHED' } });
    await tx.review.update({ where: { id: prefix }, data: { verificationStatus: 'PENDING_PROOF' } });
    assert.deepEqual(await readCombinedResidentConditions(client, department.specialtyId, null, publicVisibleDepartmentWhere), before);
    await tx.review.update({ where: { id: prefix }, data: { verificationStatus: 'VERIFIED', reviewerType: 'INTERN' } });
    assert.deepEqual(await readCombinedResidentConditions(client, department.specialtyId, null, publicVisibleDepartmentWhere), before);
    await tx.review.update({ where: { id: prefix }, data: { reviewerType: 'RESIDENT' } });
    checks.push('pending rejected unverified and non-resident reports excluded');
    const other = await tx.specialty.findFirstOrThrow({ where: { id: { not: department.specialtyId }, externalSurveyAggregates: { some: { status: 'PUBLISHED' } } } });
    assert.deepEqual(await readCombinedResidentConditions(client, other.id, null, publicVisibleDepartmentWhere), await readSurveySummary(client, other.id, null));
    checks.push('unrelated specialty retains original source and metrics');
    await tx.externalSurveySource.update({ where: { id: RESIDENT_SOURCE_ID }, data: { aggregateRightsStatus: 'PENDING_PUBLICATION_RIGHTS' } });
    const siteOnly = await readCombinedResidentConditions(client, department.specialtyId, null, publicVisibleDepartmentWhere);
    assert.equal(siteOnly.sourceTitle, 'חוויות מתמחים מהאתר');
    assert(siteOnly.metrics.every(metric => metric.surveyReports === 0));
    checks.push('hidden external source cannot enter combined metrics');
    throw rollback;
  }, { timeout: 120000, maxWait: 15000, isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }), error => error === rollback);
  assert.equal(await db.review.count({ where: { id: prefix } }), 0);
  assert.deepEqual(await readCombinedResidentConditions(db, department.specialtyId, null, publicVisibleDepartmentWhere), before);
  checks.push('synthetic writes rolled back');
  const report = { passed: true, database: 'isolated test branch', checks, realEmailsSent: 0, productionWrites: 0 };
  writeFileSync('docs/combined-resident-conditions-20261209/integration.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
main().catch(error => { console.error(error.code === 'ERR_ASSERTION' ? error.message : { name: error.name, code: error.code, message: String(error.message).slice(0,300) }); process.exitCode = 1; }).finally(() => db.$disconnect());
