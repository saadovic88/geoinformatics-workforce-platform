import test from 'node:test';
import assert from 'node:assert/strict';
import type { LeaveRequest } from '../src/types';
import { leaveDecisionStatus, requiredLeaveApprovals } from '../src/utils/leavePolicy';

test('vacations and hourly permissions need one authorized approval for all staff, with reversible decisions', () => {
  const user = { email: 'saad.barghouth@geoinformatics.com' };
  const request = (statuses: string[], leaveType = 'annual') => ({ leaveType, approvalSteps: statuses.map((status, i) => ({ approverId: String(i), status })) } as LeaveRequest);
  assert.equal(leaveDecisionStatus(request(['approved','pending']), user), 'approved');
  assert.equal(leaveDecisionStatus(request(['pending','approved']), user), 'approved');
  assert.equal(leaveDecisionStatus(request(['approved','rejected']), user), 'approved');
  assert.equal(leaveDecisionStatus(request(['pending','pending']), user), 'pending_approval');
  assert.equal(leaveDecisionStatus(request(['approved','approved']), user), 'approved');
  assert.equal(leaveDecisionStatus(request(['approved','pending']), { email: 'another@geoinformatics.com' }), 'approved');
  for (const type of ['wfh','external_site']) {
    assert.equal(requiredLeaveApprovals(request(['pending','pending'], type), user), 2);
    assert.equal(leaveDecisionStatus(request(['approved','pending'], type), user), 'partially_approved');
  }
  for (const type of ['annual','casual','sick','emergency','unpaid','late_arrival','early_leave','short_hourly']) {
    for (const person of [user, {email:'another@geoinformatics.com'}]) {
      assert.equal(leaveDecisionStatus(request(['approved','pending'], type), person), 'approved');
      assert.equal(leaveDecisionStatus(request(['rejected','approved'], type), person), 'approved');
      assert.equal(leaveDecisionStatus(request(['rejected','pending'], type), person), 'rejected');
      assert.equal(leaveDecisionStatus(request(['pending','pending'], type), person), 'pending_approval');
    }
  }
  assert.equal(leaveDecisionStatus(request([]), user), 'pending_approval');
});
