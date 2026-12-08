import assert from 'node:assert/strict';
import test from 'node:test';
import { registrationRole, approvedRegistrationRole, professionalStatusAfterRoleChange } from '../../src/lib/user-roles';
import { userRoleLabel } from '../../src/lib/query-labels';
import { adminUserRoleSchema } from '../../src/lib/validation';

test('specialists register separately from residents and retain their classification on approval', () => {
  assert.equal(registrationRole('specialist'), 'SPECIALIST');
  assert.equal(registrationRole('resident'), 'RESIDENT');
  assert.equal(registrationRole('intern'), 'STUDENT');
  assert.equal(approvedRegistrationRole('RESIDENT', 'specialist'), 'SPECIALIST');
  assert.equal(approvedRegistrationRole('SPECIALIST', 'specialist'), 'SPECIALIST');
  assert.equal(approvedRegistrationRole('ADMIN', 'specialist'), 'ADMIN');
  assert.equal(approvedRegistrationRole('REPRESENTATIVE', 'specialist'), 'REPRESENTATIVE');
  assert.equal(approvedRegistrationRole('RESIDENT', null), 'RESIDENT');
});

test('admin role changes keep professional status consistent without changing an unchanged intern category', () => {
  assert.equal(professionalStatusAfterRoleChange('RESIDENT', 'resident', 'SPECIALIST'), 'specialist');
  assert.equal(professionalStatusAfterRoleChange('SPECIALIST', 'specialist', 'RESIDENT'), 'resident');
  assert.equal(professionalStatusAfterRoleChange('SPECIALIST', 'specialist', 'STUDENT'), 'medical_student');
  assert.equal(professionalStatusAfterRoleChange('STUDENT', 'intern', 'STUDENT'), 'intern');
  assert.equal(professionalStatusAfterRoleChange('RESIDENT', 'post_intern', 'RESIDENT'), 'post_intern');
  assert.equal(professionalStatusAfterRoleChange('SPECIALIST', 'specialist', 'ADMIN'), 'specialist');
});

test('specialist has an explicit label and is accepted by the admin API schema', () => {
  assert.equal(userRoleLabel('SPECIALIST'), 'רופא בכיר / מומחה');
  assert(adminUserRoleSchema.safeParse({ role: 'SPECIALIST' }).success);
  assert(!adminUserRoleSchema.safeParse({ role: 'unknown' }).success);
});
