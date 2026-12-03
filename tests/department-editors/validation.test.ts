import test from 'node:test';
import assert from 'node:assert/strict';
import { committeeSchema, departmentSaveSchema, isEditorSameOrigin } from '../../src/lib/department-editor-fields';
import { readableLabelFromCriterion } from '../../src/lib/metric-display';
import { resolveImportedMetric } from '../../src/lib/imported-metric-resolver';
const save = (changes: unknown) => departmentSaveSchema.safeParse({ version: '2026-12-03T00:00:00.000Z', changes });
test('limits fields, percentages, counts and ranges without treating zero as missing', () => {
  assert(save({ residentsCount: 0, departmentBoardPassA: 0, departmentBoardPassB: null, expectedOpenings: '3–5', seniorPhysiciansCount: 2.5 }).success);
  for (const changes of [{ roleKey: 'ADMIN' }, { departmentId: 'other' }, { residentsCount: -1 }, { residentsCount: 1.5 }, { departmentBoardPassA: 101 }, { departmentBoardPassA: '60' }, { expectedOpenings: '5-3' }, { expectedOpenings: '-2' }, {}]) assert(!save(changes).success);
});
test('committees require valid dates and a revision when editing', () => {
  const values = { title: 'ועדת קבלה', date: '2027-02-20', details: 'פרטים לבדיקה', contactInfo: null, active: true };
  assert(committeeSchema.safeParse(values).success);
  for (const patch of [{ date: '2027-02-30' }, { date: 'not-a-date' }, { id: 'other' }, { departmentId: 'other' }]) assert(!committeeSchema.safeParse({ ...values, ...patch }).success);
});
test('write requests require an explicit matching origin', () => {
  const request = (origin?: string) => new Request('https://www.hitmachut.org/api/department-editor/a', { headers: origin ? { Origin: origin } : {} });
  assert(isEditorSameOrigin(request('https://www.hitmachut.org')));
  assert(!isEditorSameOrigin(request()));
  assert(!isEditorSameOrigin(request('https://example.invalid')));
});
test('forecast displays 2027 but resolves the original stored 2026 value', () => {
  assert.equal(readableLabelFromCriterion('צפי תקנים חדשים ב2026'), 'צפי משרות חדשים ב-2027');
  assert.equal(readableLabelFromCriterion('מספר מתמחים חדשים 2026'), 'מספר מתמחים חדשים 2026');
  const metric = { metricKey: 'צפי תקנים חדשים ב2026', value: 4, rawValue: '3-5' };
  assert.equal(resolveImportedMetric([metric], 'expectedOpenings2026'), metric);
});
