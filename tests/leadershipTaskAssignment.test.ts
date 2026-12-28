import assert from 'node:assert/strict';
import test from 'node:test';
import { canAssignTeamTask, isLeadershipTaskPeer } from '../src/utils/leadershipTaskAssignment';
import { INITIAL_USERS } from '../src/data/seedData';
import { getLeaveApprovers } from '../src/utils/leavePolicy';
import { resolveNotificationTarget } from '../src/utils/notificationTarget';

test('CEO and Badr can assign Kirolos, without making the CEO a GIS leave signer', () => {
  const person = (code: string) => INITIAL_USERS.find(u => u.employeeCode === code)!;
  const ceo = person('GEO-001'), amr = person('GEO-004'), badr = person('GEO-005'), kirolos = person('GEO-007');
  assert.deepEqual(INITIAL_USERS.filter(u => canAssignTeamTask(ceo, u)).map(u => u.employeeCode).sort(), ['GEO-004','GEO-005','GEO-007']);
  assert.equal(canAssignTeamTask(badr, kirolos), true);
  assert.equal(canAssignTeamTask(amr, kirolos), false);
  assert.equal(canAssignTeamTask(ceo, { ...kirolos, status: 'inactive' }), false);
  assert.equal(canAssignTeamTask(ceo, undefined), false);
  const approvers = (code: string) => getLeaveApprovers(person(code), INITIAL_USERS).map(user => user.id);
  assert.deepEqual(approvers('GEO-006'), [badr.id, amr.id]);
  assert.deepEqual(approvers('GEO-007'), [badr.id, amr.id]);
  assert.deepEqual(approvers('GEO-004'), [badr.id, ceo.id]);
  assert.deepEqual(approvers('GEO-005'), [amr.id, ceo.id]);
  const viewer = { userId: ceo.id, isFullAccessUser: true, canReviewLeave: true, leaveRequests: [], attendanceRecords: [], kpiRecords: [] };
  assert.deepEqual(resolveNotificationTarget('tasks_team:assigned', viewer), {page:'tasks_team',itemId:'assigned'});
  assert.deepEqual(resolveNotificationTarget('leaves_dual_approval:request', viewer), {page:'leaves_dual_approval',itemId:'request'});
});

test('only Badr and Amr may use the mutual task peer exception', () => {
  const badr = 'badr.ibrahim@geoinformatics.com', amr = 'amr.soghayar@geoinformatics.com';
  assert.equal(isLeadershipTaskPeer(badr, amr), true);
  assert.equal(isLeadershipTaskPeer(amr.toUpperCase(), badr), true);
  for (const [actor, target] of [[badr, badr], [amr, amr], ['employee@geoinformatics.com', amr], [badr, 'm.badawy@geoinformatics.com'], ['sherif.younes@geoinformatics.com', badr]]) {
    assert.equal(isLeadershipTaskPeer(actor, target), false);
  }
});
