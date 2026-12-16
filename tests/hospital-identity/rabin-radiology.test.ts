import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getEffectiveHospitalAssignmentForDepartment,
  isUnassignedRabinRadiology,
  RABIN_BEILINSON,
  RABIN_HASHARON,
  RABIN_MEDICAL_CENTER,
} from '../../src/lib/effective-hospital';
import { formatDepartmentDisplayName } from '../../src/lib/utils';

const specialty = { name: 'רדיולוגיה אבחנתית' };
const name = 'רדיולוגיה אבחנתית רבין';

for (const [campus, hospital] of [['בילינסון', RABIN_BEILINSON], ['השרון', RABIN_HASHARON]]) {
  test(`diagnostic radiology retains the imported ${campus} campus`, () => {
    const department = { name, specialty, institution: { name: hospital } };
    for (const source of [{}, { subDepartment: 'רבין' }, { metrics: [{ metricKey: 'תת מחלקה', rawValue: 'רבין' }] }]) {
      const assignment = getEffectiveHospitalAssignmentForDepartment({ ...department, ...source });
      assert.equal(assignment.effectiveHospitalName, hospital);
      assert.equal(assignment.countsAsPhysicalDepartment, true);
    }
    assert.equal(formatDepartmentDisplayName(name, specialty.name, hospital), `רדיולוגיה אבחנתית – ${campus}`);
  });
}

test('a center-wide radiology row and other specialties retain their assigned scope', () => {
  const department = { name, specialty, subDepartment: 'רבין', institution: { name: RABIN_MEDICAL_CENTER } };
  assert.equal(getEffectiveHospitalAssignmentForDepartment(department).effectiveHospitalName, RABIN_MEDICAL_CENTER);
  assert.equal(formatDepartmentDisplayName(name, specialty.name, RABIN_MEDICAL_CENTER), name);
  assert.equal(getEffectiveHospitalAssignmentForDepartment({
    ...department, institution: { name: RABIN_BEILINSON }, specialty: { name: 'קרדיולוגיה' },
  }).effectiveHospitalName, RABIN_MEDICAL_CENTER);
});

test('only unattributed Rabin radiology rows are skipped when importing departments', () => {
  for (const sub of ['', specialty.name, 'רבין', name]) {
    assert.equal(isUnassignedRabinRadiology(RABIN_MEDICAL_CENTER, specialty.name, sub), true);
  }
  for (const [hospital, sub] of [[RABIN_BEILINSON, 'רבין'], [RABIN_HASHARON, 'רבין'],
    [RABIN_MEDICAL_CENTER, 'בילינסון'], [RABIN_MEDICAL_CENTER, 'השרון'], ['לב השרון', '']]) {
    assert.equal(isUnassignedRabinRadiology(hospital, specialty.name, sub), false);
  }
  assert.equal(isUnassignedRabinRadiology(RABIN_MEDICAL_CENTER, 'קרדיולוגיה', ''), false);
});
