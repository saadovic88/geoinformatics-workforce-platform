import assert from 'node:assert/strict';
import test from 'node:test';
import { isSystemAccount } from '../src/utils/employeeEligibility.ts';
import { leaveRequestAction } from '../src/utils/leavePolicy.ts';

test('technical accounts are hidden by identity, role or system employee code without excluding leaders', () => {
  for (const user of [{email:'platform.admin@geoinformatics.invalid'}, {roleId:'sys_admin'}, {employeeCode:'SYS-ADMIN'}]) assert.equal(isSystemAccount(user), true);
  for (const email of ['m.badawy@geoinformatics.com','amr.soghayar@geoinformatics.com','badr.ibrahim@geoinformatics.com','saad.barghouth@geoinformatics.com']) assert.equal(isSystemAccount({email}), false);
  assert.equal(isSystemAccount(undefined), false);
});
test('request notifications open the matching permission, vacation or remote page', () => {
  assert.equal(leaveRequestAction({id:'request',leaveType:'late_arrival'}),'permission:request');
  assert.equal(leaveRequestAction({id:'request',leaveType:'short_hourly'}),'permission:request');
  assert.equal(leaveRequestAction({id:'request',leaveType:'annual'}),'leave:request');
  assert.equal(leaveRequestAction({id:'request',leaveType:'wfh'}),'remote:request');
});
