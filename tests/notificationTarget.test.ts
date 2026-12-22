import assert from 'node:assert/strict';
import test from 'node:test';
import type { LeaveRequest, AttendanceRecord, MonthlyKPIRecord } from '../src/types';
import { notificationActionUrl, resolveNotificationTarget, type NotificationTargetContext } from '../src/utils/notificationTarget';

const context = (overrides: Partial<NotificationTargetContext> = {}): NotificationTargetContext => ({ userId: 'badr', isFullAccessUser: true, canReviewLeave: true, leaveRequests: [], attendanceRecords: [], kpiRecords: [], ...overrides });
const request = (leaveType: LeaveRequest['leaveType'], employeeId = 'employee') => ({ id: 'request-1', leaveType, employeeId, approvalSteps: [{ approverId: 'badr', status: 'pending' }] } as LeaveRequest);

test('an approver opens the exact approval request rather than personal permissions', () => {
  for (const type of ['annual', 'late_arrival', 'short_hourly', 'wfh'] as const) {
    const input = context({ leaveRequests: [request(type)] });
    assert.deepEqual(resolveNotificationTarget('leave:request-1', input), { page: 'leaves_dual_approval', itemId: 'request-1' });
    assert.deepEqual(resolveNotificationTarget('permission:request-1', input), { page: 'leaves_dual_approval', itemId: 'request-1' });
  }
});

test('requesters open the actual request category even from legacy leave links', () => {
  for (const [type, page] of [['annual', 'leaves_requests'], ['late_arrival', 'permissions_requests'], ['short_hourly', 'permissions_requests'], ['wfh', 'leaves_wfh_field']] as const) {
    assert.deepEqual(resolveNotificationTarget('leave:request-1', context({ leaveRequests: [request(type, 'badr')] })), { page, itemId: 'request-1' });
  }
});

test('assigned non-executive approvers retain review access; unrelated viewers gain none', () => {
  const input = context({ isFullAccessUser: false, canReviewLeave: true, leaveRequests: [request('late_arrival')] });
  assert.equal(resolveNotificationTarget('permission:request-1', input).page, 'leaves_dual_approval');
  assert.equal(resolveNotificationTarget('permission:request-1', { ...input, userId: 'unrelated', canReviewLeave: false }).page, 'permissions_requests');
});

test('cold notification routes resolve again once authorized request data arrives', () => {
  assert.deepEqual(resolveNotificationTarget('permission:request-1', context()), { page: 'leaves_dual_approval', itemId: 'request-1' });
  assert.deepEqual(resolveNotificationTarget('permission:request-1', context({ leaveRequests: [request('wfh', 'badr')] })), { page: 'leaves_wfh_field', itemId: 'request-1' });
  assert.deepEqual(resolveNotificationTarget('permissions_requests', context()), { page: 'permissions_requests', itemId: undefined });
});

test('task and PM IDs are preserved; attendance and KPI route by record owner and access', () => {
  assert.deepEqual(resolveNotificationTarget('task:task:one', context()), { page: 'tasks_my', itemId: 'task:one' });
  assert.deepEqual(resolveNotificationTarget('pm_room:project-1', context()), { page: 'pm_room', itemId: 'project-1' });
  const input = context({ attendanceRecords: [{ id: 'a', employeeId: 'employee' } as AttendanceRecord], kpiRecords: [{ id: 'k', employeeId: 'employee' } as MonthlyKPIRecord] });
  assert.deepEqual(resolveNotificationTarget('attendance:a', input), { page: 'attendance_team', itemId: 'a' });
  assert.deepEqual(resolveNotificationTarget('kpi:k', input), { page: 'kpi_team', itemId: 'k' });
  assert.equal(resolveNotificationTarget('attendance:a', { ...input, isFullAccessUser: false }).page, 'attendance_my');
  assert.equal(resolveNotificationTarget('kpi:k', { ...input, userId: 'employee' }).page, 'kpi_my');
  assert.deepEqual(resolveNotificationTarget('https://untrusted.example', input), { page: 'dashboard' });
});

test('generic and legacy cover alerts open their own message instead of unrelated personal tasks', () => {
  const notification = { id: 'n', titleEn: 'Leave Cover Assignment', titleAr: '', actionUrl: 'tasks_my' };
  assert.equal(notificationActionUrl(notification), 'notification:n');
  assert.equal(notificationActionUrl({ ...notification, titleEn: 'System notice', actionUrl: '' }), 'notification:n');
  assert.equal(notificationActionUrl({ ...notification, titleEn: 'System notice', actionUrl: 'https://untrusted.example' }), 'notification:n');
  assert.equal(notificationActionUrl({ ...notification, titleEn: 'Task update', actionUrl: 'task:task-1' }), 'task:task-1');
  assert.deepEqual(resolveNotificationTarget('notification:n', context()), { page: 'notification_detail', itemId: 'n' });
});
