import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_LEAVE_REQUESTS } from '../src/data/seedData';
import type { LeaveRequest, LeaveType } from '../src/types';
import { filterApprovalRequests } from '../src/utils/leavePolicy';

const reviewer = 'reviewer';
const request = (leaveType: LeaveType, status: LeaveRequest['status'] = 'pending_approval'): LeaveRequest => ({
  ...INITIAL_LEAVE_REQUESTS[0], id: leaveType, leaveType, status,
  approvalSteps: [{ approverId: reviewer, approverName: 'Reviewer', status: 'pending' }],
});

test('approval categories preserve order and count all routed decisions separately from pending ones', () => {
  const requests = [
    request('sick'), request('late_arrival'), request('annual', 'approved'), request('short_hourly', 'rejected'),
    request('wfh'), request('external_site', 'approved'), request('casual'), request('early_leave', 'partially_approved'),
    request('emergency'), request('unpaid'), { ...request('sick', 'cancelled'), id: 'cancelled' },
    { ...request('annual'), id: 'unassigned', approvalSteps: [] },
  ];
  const original = JSON.stringify(requests);
  const all = filterApprovalRequests(requests, 'all', reviewer);
  assert.deepEqual(all.rows, requests.slice(0, 10));
  assert.deepEqual(all.counts, { all: 10, permission: 3, leave: 5, remote: 2 });
  assert.equal(all.pending, 7);
  const permissions = filterApprovalRequests(requests, 'permission', reviewer);
  assert.deepEqual(permissions.rows.map(r => r.id), ['late_arrival','short_hourly','early_leave']);
  assert.equal(permissions.pending, 2);
  assert.deepEqual(permissions.counts, all.counts);
  const vacations = filterApprovalRequests(requests, 'leave', reviewer);
  assert.deepEqual(vacations.rows.map(r => r.id), ['sick','annual','casual','emergency','unpaid']);
  assert.equal(vacations.pending, 4);
  const remote = filterApprovalRequests(requests, 'remote', reviewer);
  assert.deepEqual(remote.rows.map(r => r.id), ['wfh','external_site']);
  assert.equal(remote.pending, 1);
  assert.equal(filterApprovalRequests(requests, 'all', 'other').rows.length, 0);
  assert.equal(JSON.stringify(requests), original);
});

test('direct links bypass the selected category only for the requested, already authorized record', () => {
  const monitored = { ...request('sick'), approvalSteps: [] };
  const requests = [request('late_arrival'), monitored, request('wfh', 'cancelled')];
  const focus = filterApprovalRequests(requests, 'permission', reviewer, 'sick');
  assert.deepEqual(focus.rows, [monitored]);
  assert.equal(focus.pending, 0);
  assert.deepEqual(filterApprovalRequests(requests, 'leave', reviewer, 'wfh').rows, [requests[2]]);
  assert.deepEqual(filterApprovalRequests(requests, 'all', reviewer, 'unavailable').rows, []);
  assert.deepEqual(filterApprovalRequests(requests, 'all', reviewer).rows, [requests[0]]);
});
