import assert from 'node:assert/strict';
import test from 'node:test';
import { userDirectoryFilters } from '../../src/lib/server/admin-users';
import { contributionYear, summarizeContributions } from '../../src/lib/department-contribution';
import { adminNotificationMail, ADMIN_NOTIFICATION_EMAIL } from '../../src/lib/admin-notification';
test('user search combines name/email, exact role and editor grant filter', () => {
  const filters = userDirectoryFilters({ q: '  ABC@example.invalid  ', role: 'SPECIALIST', active: '1', page: '-1' });
  assert.equal(filters.q, 'ABC@example.invalid'); assert.equal(filters.role, 'SPECIALIST'); assert.equal(filters.page, 1);
  assert.equal(filters.where.roleKey, 'SPECIALIST'); assert.equal(filters.where.OR?.length, 2);
  assert.deepEqual(filters.where.departmentEditorGrants, { some: { active: true } });
  assert.equal(userDirectoryFilters({ role: 'UNKNOWN', q: ['bad'], page: 'bad' }).role, '');
  assert.equal(userDirectoryFilters({ q: 'a'.repeat(200) }).q.length, 150);
});
test('contribution years use Israel time and only supplied contributing departments', () => {
  assert.equal(contributionYear('2026-12-31T23:00:00.000Z'), '2027');
  assert.equal(summarizeContributions([]), null);
  assert.deepEqual(summarizeContributions([{ updatedAt: '2025-06-01T00:00:00Z' }, { updatedAt: '2026-02-01T00:00:00Z' }]), { departmentCount: 2, latestUpdate: '2026-02-01T00:00:00Z' });
});
test('admin email uses the requested destination and escapes user-controlled text', () => {
  assert.equal(ADMIN_NOTIFICATION_EMAIL, 'tomerswechinskymoh@gmail.com');
  const mail = adminNotificationMail('REGISTRATION', ['שם: <script>alert(1)</script>'], 'https://www.hitmachut.org/admin');
  assert(!mail.html.includes('<script>')); assert(mail.html.includes('&lt;script&gt;')); assert(mail.text.includes('ממתין לאישור'));
});
