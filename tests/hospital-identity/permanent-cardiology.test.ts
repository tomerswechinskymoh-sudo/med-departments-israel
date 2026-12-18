import assert from 'node:assert/strict';
import test from 'node:test';
import { SHEBA_CARDIOLOGY_ID, nationalWaitingMedian, permanentDepartmentDisplay, permanentDepartmentForCsv } from '../../src/lib/permanent-departments';

test('cardiology imports match the original hospital and department', () => {
  const shebaId = 'cmpnieqli097s11deopvjp1n0';
  for (const hospital of ['מרכז רפואי שיבא', 'שיבא', 'תל השומר', 'המרכז הרפואי ע"ש חיים שיבא - תל השומר']) {
    assert.equal(permanentDepartmentForCsv(hospital, 'קרדיולוגיה', '')?.id, shebaId);
    assert.equal(permanentDepartmentForCsv(hospital, 'קרדיולוגיה', 'קרדיולוגיה')?.id, shebaId);
    assert.equal(permanentDepartmentForCsv(hospital, 'קרדיולוגיה', 'טיפול נמרץ לב'), null);
  }
  assert.equal(permanentDepartmentForCsv('מרכז רפואי צפון', 'קרדיולוגיה', '')?.id, 'cmpnie1sg031h11de184qmwsu');
  assert.equal(permanentDepartmentForCsv('שיבא', 'רפואה פיזיקלית ושיקום', ''), null);
  assert.equal(permanentDepartmentForCsv('ספרא לילדים בשיבא', 'קרדיולוגיה', ''), null);
});

test('publishing existing Sheba data keeps the specialty median separate from its own metrics', () => {
  const sheba = { id: 'cmpnieqli097s11deopvjp1n0', about: 'מידע מהמחלקה', dataSourceNotes: 'משרד הבריאות', metrics: [] };
  assert.deepEqual(permanentDepartmentDisplay(sheba), sheba);
  assert.equal(nationalWaitingMedian(sheba.metrics), null);
  const specialtyMetrics = [{ metricKey: 'זמן_המתנה_חציוני_לתקן', value: 9, rawValue: '9.00' }];
  assert.equal(nationalWaitingMedian(specialtyMetrics), '9 חודשים (חציון ארצי לתחום)');
  assert.equal(nationalWaitingMedian(specialtyMetrics, { includeScopeLabel: false }), '9 חודשים');
});

test('Sheba hides imported active-resident counts until that field is edited', () => {
  const yearlyMetrics = [{ metricKey: 'מתמחים חדשים', year: 2024, value: 4 }];
  const seniorCount = { metricKey: 'מספר_בכירים', value: 2 };
  const sheba = {
    id: SHEBA_CARDIOLOGY_ID,
    residentsCount: 0,
    metrics: [{ metricKey: 'מספר_מתמחים', value: 0 }, { metricKey: 'residentsCount', value: 5 }, seniorCount],
    externalMetrics: [{ metricKey: 'activeResidentsCount', value: 3 }],
    yearlyMetrics,
    fieldOverrides: [{ fieldKey: 'about', value: 'תיאור המחלקה' }],
    _count: { editReviews: 0 },
  };
  const displayed = permanentDepartmentDisplay(sheba);
  assert.equal(displayed.residentsCount, null);
  assert.deepEqual(displayed.metrics, [seniorCount]);
  assert.deepEqual(displayed.externalMetrics, []);
  assert.deepEqual(displayed.yearlyMetrics, yearlyMetrics);
  assert.equal(permanentDepartmentDisplay({ ...sheba, residentsCount: 5 }).residentsCount, null);
  assert.equal(permanentDepartmentDisplay({ ...sheba, id: 'another-department' }).residentsCount, 0);

  for (const residentsCount of [0, 8]) {
    const edited = { ...sheba, residentsCount, fieldOverrides: [{ fieldKey: 'residentsCount', value: residentsCount }] };
    assert.equal(permanentDepartmentDisplay(edited).residentsCount, residentsCount);
  }
  // After an earlier edit expires, a later import follows the normal replacement policy.
  const imported = { ...sheba, residentsCount: 6, fieldOverrides: [], _count: { editReviews: 1 } };
  assert.equal(permanentDepartmentDisplay(imported).residentsCount, 6);
});
