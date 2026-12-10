import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { aggregateRows, type AggregateInput } from '../../src/lib/external-survey/aggregate';
import { parseHours, parseLikert, parseSalary, parseShifts, LIKERT_SCALE } from '../../src/lib/external-survey/parse';
import { publicMetric } from '../../src/lib/external-survey/presentation';
import { combineConditionMetrics } from '../../src/lib/external-survey/combined-conditions';
import { residentConditionReports } from '../../src/lib/resident-conditions';
import { compareContributingDepartments } from '../../src/lib/department-contribution';
import { DepartmentContributionBadge } from '../../src/components/departments/department-contribution';
import { ExternalSurveyView } from '../../src/components/departments/external-survey-view';
import type { PrismaClient } from '@prisma/client';
import { readCombinedResidentConditions } from '../../src/server/external-survey/combined';
(globalThis as any).React = React;

export const sampleRow = (shifts: number, peers: number): AggregateInput => ({ specialtyId: 's', institutionId: 'h', reportYear: 2024, normalized: {
  shifts: parseShifts(shifts), peers: parseLikert(peers), calm: parseLikert(2), seniors: parseLikert(''), family: parseLikert(''),
  hours: parseHours('07:00-15:00'), salary: parseSalary('10000', 2024), scale: LIKERT_SCALE
} });
export const externalMetrics = (rows: AggregateInput[]) => aggregateRows(rows).filter(row => row.institutionId === null).flatMap(row => {
  const metric = publicMetric({ ...row, status: 'PUBLISHED', datasetHash: 'current', privacyReviewHash: 'current' }, 'current');
  return metric ? [metric] : [];
});
const reports = residentConditionReports([
  { reviewerType: 'RESIDENT', submission: { roleDetails: { residentConditions: { version: 'resident-conditions-v1', year: 2026, monthlyDuties: 9, peers: 5 } } } },
  { reviewerType: 'RESIDENT', submission: { roleDetails: { residentConditions: { version: 'resident-conditions-v1', year: 2025, monthlyDuties: 9 } } } }
]);
test('combines individual answers: exact pooled median, unrounded mean and per-question denominators', () => {
  const rows = [sampleRow(1, 1), sampleRow(1, 1), sampleRow(9, 2)];
  const metrics = combineConditionMetrics(externalMetrics(rows), rows, reports);
  const byKey = Object.fromEntries(metrics.map(metric => [metric.key, metric]));
  assert.equal(byKey.shifts.value, 9); assert.equal(byKey.shifts.respondents, 5);
  assert.equal(byKey.peers.value, 2.3); assert.equal(byKey.peers.respondents, 4);
  assert.equal(byKey.peers.siteReports, 1); assert.equal(byKey.peers.surveyReports, 3);
  assert.equal(byKey.shifts.endYear, 2026); assert.equal(byKey.shifts.startYear, 2024);
  assert.equal(byKey.calm.respondents, 3); assert.equal(byKey.calm.siteReports, undefined);
  assert.equal(byKey.salaryGross.respondents, 3); assert.equal(byKey.salaryNet, undefined);
});
test('only approved external metrics can consume source answers; native-only and missing answers remain valid', () => {
  const rows = [sampleRow(1, 1)];
  const metrics = combineConditionMetrics([], rows, reports);
  assert.deepEqual(metrics.map(metric => metric.key), ['shifts', 'peers']);
  assert.equal(metrics[0].value, 9); assert.equal(metrics[0].surveyReports, 0);
  const legacy = residentConditionReports([{ reviewerType: 'RESIDENT', submission: { roleDetails: { teachingQuality: 5 } } }, { reviewerType: 'INTERN', submission: { roleDetails: { residentConditions: { version: 'resident-conditions-v1', year: 2024, peers: 1 } } } }]);
  assert.deepEqual(legacy, []);
  assert.deepEqual(combineConditionMetrics(externalMetrics(rows), [], []), externalMetrics(rows));
});
test('incomplete source rows fail closed instead of changing a reviewed denominator', () => {
  const rows = [sampleRow(1, 1), sampleRow(9, 2)];
  assert.throws(() => combineConditionMetrics(externalMetrics(rows), rows.slice(0, 1), reports), /published aggregate/);
});
test('mixed source and per-metric contribution are visible in the same conditions panel', () => {
  const rows = [sampleRow(1, 1)];
  const html = renderToStaticMarkup(React.createElement(ExternalSurveyView, { specialtyName: 'תחום בדיקה', summary: {
    state: 'published', metrics: combineConditionMetrics(externalMetrics(rows), rows, reports), quotes: [], hasSiteReports: true,
    sourceTitle: 'סקר „מתמחים מדברים על תנאים” וחוויות מתמחים מהאתר', sourceNote: 'לפי שנות הדיווח'
  } }));
  assert(html.includes('וחוויות מתמחים מהאתר')); assert(html.includes('מהסקר')); assert(html.includes('מהאתר'));
  assert.equal((html.match(/<h2/g) ?? []).length, 1); assert(html.includes('דיווחים'));
});
test('contributing departments are first in default order and explicit sorts remain intact', () => {
  const contribution = { departmentCount: 1, latestUpdate: '2026-12-09T12:00:00Z' };
  const cards = [{ id: 'a', contribution: null }, { id: 'b', contribution }, { id: 'c', contribution: null }, { id: 'd', contribution }];
  for (const sort of [undefined, 'recommended']) assert.deepEqual([...cards].sort((a,b) => compareContributingDepartments(a,b,sort)).map(card => card.id), ['b','d','a','c']);
  for (const sort of ['rating','reviews','research','openings']) assert.deepEqual([...cards].sort((a,b) => compareContributingDepartments(a,b,sort)), cards);
  const html = renderToStaticMarkup(React.createElement(DepartmentContributionBadge, { contribution }));
  assert(html.includes('המחלקה משתפת נתונים נוספים ב־2026'));
});

const viewer = { role: 'resident', emailVerified: true, verificationStatus: 'VERIFIED' };
const local = { institutionName: 'Synthetic hospital', specialtyName: 'Synthetic specialty', isArray: false, siblingCount: 2 };
function database({ hidden = false, wrongHospital = false, native = true } = {}) {
  const rows = [sampleRow(1, 1), sampleRow(1, 1), sampleRow(9, 2)];
  let numericReads = 0;
  const db = {
    specialty: { findMany: async () => [{ id: 's', slug: 's' }] },
    institution: { findMany: async () => [{ id: 'h', slug: 'h', name: local.institutionName }, { id: 'other', slug: 'other', name: 'Other hospital' }] },
    externalSurveySource: { findFirst: async () => hidden ? null : { title: 'מתמחים מדברים על תנאים — סקר חיצוני', datasetHash: 'current', quoteRightsStatus: 'DOCUMENTED', quoteRightsEvidence: {} } },
    externalSurveyAggregate: { findMany: async ({ where }: any) => aggregateRows(rows).filter(row => row.institutionId === where.institutionId).map(row => ({ ...row, status: 'PUBLISHED', datasetHash: 'current', privacyReviewHash: 'current' })) },
    review: { findMany: async ({ where, select }: any) => {
      assert.equal(where.reviewerType, 'RESIDENT'); assert.equal(where.verificationStatus, 'VERIFIED');
      assert.equal(where.submission.is.status, 'PUBLISHED'); assert.equal(where.submission.is.verificationStatus, 'VERIFIED');
      assert.deepEqual(where.department.is.AND[0], { id: { not: 'hidden' } });
      for (const privateField of ['displayName','pros','cons','tips','email']) assert.equal(select[privateField], undefined);
      return native ? [{ reviewerType: 'RESIDENT', submission: { roleDetails: { residentConditions: { version: 'resident-conditions-v1', year: 2026, monthlyDuties: 9, peers: 5 } } }, department: { name: 'Synthetic', institution: { name: wrongHospital ? 'Other hospital' : local.institutionName }, specialty: { name: 'Synthetic' }, metrics: [] } }] : [];
    } },
    externalSurveyResponse: { findMany: async ({ where, select }: any) => {
      if (!select.normalized) return [];
      numericReads++; assert.deepEqual(select, { reportYear: true, normalized: true });
      assert.equal(where.status, undefined); assert.equal(where.tipStatus, undefined);
      return rows.map(row => ({ reportYear: row.reportYear, normalized: row.normalized }));
    } }
  } as unknown as PrismaClient;
  return { db, numericReads: () => numericReads };
}
const visible = { id: { not: 'hidden' } };
test('server merges national/local data, labels only contributing scopes, and retains viewer/publication gates', async () => {
  const source = database();
  const national = await readCombinedResidentConditions(source.db, 's', null, visible);
  assert(national.sourceTitle?.includes('וחוויות מתמחים מהאתר'));
  assert.equal(national.metrics.find(m => m.key === 'peers')?.respondents, 4);
  assert.deepEqual(national.quotes, []);
  const scoped = await readCombinedResidentConditions(source.db, 's', viewer, visible, local);
  assert(scoped.sourceTitle?.includes('וחוויות')); assert(scoped.scopeLabel?.includes('כלל התחום בבית החולים'));
  const elsewhere = database({ wrongHospital: true });
  const unrelated = await readCombinedResidentConditions(elsewhere.db, 's', viewer, visible, local);
  assert.equal(unrelated.hasSiteReports, undefined); assert.equal(elsewhere.numericReads(), 0);
  const hidden = database({ hidden: true });
  const nativeOnly = await readCombinedResidentConditions(hidden.db, 's', null, visible);
  assert.equal(nativeOnly.sourceTitle, 'חוויות מתמחים מהאתר'); assert.equal(hidden.numericReads(), 0);
  assert.equal(nativeOnly.metrics.find(m => m.key === 'shifts')?.respondents, 1);
  const legacy = database({ native: false });
  assert.equal((await readCombinedResidentConditions(legacy.db, 's', null, visible)).hasSiteReports, undefined);
  assert.equal(legacy.numericReads(), 0);
  for (const who of [null, { ...viewer, emailVerified: false }, { ...viewer, verificationStatus: 'PENDING_PROOF' }]) {
    assert.deepEqual(await readCombinedResidentConditions({} as PrismaClient, 's', who, visible, local), { state: 'locked', metrics: [], quotes: [] });
  }
});
