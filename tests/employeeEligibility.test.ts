import assert from 'node:assert/strict';
import test from 'node:test';
import { isStaffCandidate, isSystemAccount, staffActorName } from '../src/utils/employeeEligibility.ts';
import systemAccounts from '../src/data/systemAccountIds.json';
import { leaveRequestAction } from '../src/utils/leavePolicy.ts';

test('technical accounts are hidden by identity, role or system employee code without excluding leaders', () => {
  for (const user of [{email:'platform.admin@geoinformatics.invalid'}, {roleId:'sys_admin'}, {employeeCode:'SYS-ADMIN'}]) assert.equal(isSystemAccount(user), true);
  for (const email of ['m.badawy@geoinformatics.com','amr.soghayar@geoinformatics.com','badr.ibrahim@geoinformatics.com','saad.barghouth@geoinformatics.com']) assert.equal(isSystemAccount({email}), false);
  assert.equal(isSystemAccount(undefined), false);
});
test('raw profile fields and mapped directory identities normalize before lookup', () => {
  for (const user of [
    { id: `  ${systemAccounts.ids[0].toUpperCase()} ` },
    { email: ' Platform.Admin@Geoinformatics.Invalid  ' },
    { role_id: ' SYS_ADMIN ', roleId: 'employee' },
    { employee_code: ' sys-admin ', employeeCode: null },
    { roleId: ' SYS_ADMIN ' },
    { employeeCode: ' sys-admin ' },
  ]) {
    assert.equal(isSystemAccount(user), true);
    assert.equal(isStaffCandidate(user), false);
  }
  assert.equal(isSystemAccount(null), false);
  assert.equal(isSystemAccount({ role_id: 'admin_manager', employee_code: 'GEO-004', email: null }), false);
});
test('minimal staff RPC rows exclude legacy aliases without excluding management staff', () => {
  assert.equal(isStaffCandidate({ id: 'old', name_en: ' Admin ' }), false);
  assert.equal(isStaffCandidate({ id: 'old', name_ar: 'الأدمن' }), false);
  assert.equal(isStaffCandidate({ id: 'staff', name_en: 'Admin Assistant', role_id: 'admin_specialist' }), true);
});
test('technical actor names are neutral in both languages without changing ordinary names or notes', () => {
  assert.equal(staffActorName(systemAccounts.ids[0].toUpperCase(), 'Custom name', true), 'إدارة المنصة');
  assert.equal(staffActorName(systemAccounts.ids[0], 'Custom name', false), 'Platform management');
  for (const label of ['Admin', ' الأدمن ', 'مدير النظام', 'SYS-ADMIN', 'System Administrator', 'PLATFORM.ADMIN@geoinformatics.invalid']) {
    assert.equal(staffActorName(undefined, label, false), 'Platform management');
    assert.equal(staffActorName('legacy', label, true), 'إدارة المنصة');
  }
  for (const label of ['Admin Assistant', 'Dr. Mohamed Badawy', 'رسالة من الأدمن', ' Ahmed ', '']) {
    assert.equal(staffActorName('staff', label, false), label);
  }
});
test('request notifications open the matching permission, vacation or remote page', () => {
  assert.equal(leaveRequestAction({id:'request',leaveType:'late_arrival'}),'permission:request');
  assert.equal(leaveRequestAction({id:'request',leaveType:'short_hourly'}),'permission:request');
  assert.equal(leaveRequestAction({id:'request',leaveType:'annual'}),'leave:request');
  assert.equal(leaveRequestAction({id:'request',leaveType:'wfh'}),'remote:request');
});
