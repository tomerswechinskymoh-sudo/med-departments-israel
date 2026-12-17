import assert from 'node:assert/strict';
import test from 'node:test';
import { nationalWaitingMedian, permanentDepartmentDisplay, permanentDepartmentForCsv } from '../../src/lib/permanent-departments';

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
