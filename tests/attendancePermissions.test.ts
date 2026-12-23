import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { applyApprovedPermissions } from '../src/utils/attendanceHours';
import type { AttendanceRecord, LeaveRequest } from '../src/types';

const record: AttendanceRecord = { id: 'a', employeeId: 'e', date: '2026-12-15', checkInTime: '12:00:00', checkOutTime: '17:00:00', status: 'late', totalDurationMinutes: 300, breakDurationMinutes: 0, netWorkedHours: 5, regularHours: 5, requiredDailyHours: 8, overtimeHours: 0, lateMinutes: 150, earlyLeaveMinutes: 0, source: 'manual' };
const permission = (leaveType: LeaveRequest['leaveType'], hours: number, status: LeaveRequest['status'] = 'approved'): LeaveRequest => ({ id: 'p', employeeId: 'e', leaveType, startDate: record.date, endDate: record.date, durationUnits: hours, unit: 'hours', reason: '', status, createdAt: '', approvalSteps: [] });

test('late permission approval, withdrawal and reapproval restore hours and lateness without double credit', () => {
  const raw = Object.freeze({ ...record, checkInTime: '10:00:00', totalDurationMinutes: 420, netWorkedHours: 7, regularHours: 7, lateMinutes: 30, employeeNote: 'Preserved' });
  const approved = permission('late_arrival', 1);
  const credited = applyApprovedPermissions(raw, [approved]);
  assert.equal(credited.netWorkedHours, 8);
  assert.equal(credited.lateMinutes, 0);
  for (const status of ['rejected', 'cancelled', 'partially_approved', 'pending_approval'] as const) {
    const withdrawn = applyApprovedPermissions(credited, [{ ...approved, status }]);
    assert.equal(withdrawn.netWorkedHours, 7);
    assert.equal(withdrawn.lateMinutes, 30);
    assert.equal(withdrawn.status, 'late');
    assert.equal(withdrawn.approvedPermissionMinutes, 0);
    assert.equal(withdrawn.employeeNote, 'Preserved');
    assert.equal(withdrawn.checkInTime, raw.checkInTime);
    const restored = applyApprovedPermissions(withdrawn, [approved]);
    assert.equal(restored.netWorkedHours, 8);
    assert.equal(restored.lateMinutes, 0);
    assert.equal(applyApprovedPermissions(restored, [approved]).netWorkedHours, 8);
  }
  assert.equal(raw.netWorkedHours, 7);
});

test('early and hourly credits disappear and return with their live approval status', () => {
  const raw = { ...record, checkInTime: '09:00:00', checkOutTime: '16:00:00', totalDurationMinutes: 420, regularHours: 7, netWorkedHours: 7, status: 'present_inside' as const, lateMinutes: 0, earlyLeaveMinutes: 60 };
  for (const kind of ['early_leave', 'short_hourly'] as const) {
    const request = permission(kind, 1);
    const credited = applyApprovedPermissions(raw, [request]);
    assert.equal(credited.netWorkedHours, 8);
    const withdrawn = applyApprovedPermissions(credited, [{ ...request, status: 'cancelled' }]);
    assert.equal(withdrawn.netWorkedHours, 7);
    assert.equal(withdrawn.earlyLeaveMinutes, 60);
    assert.equal(applyApprovedPermissions(withdrawn, [request]).netWorkedHours, 8);
  }
});

test('a saved vacation marker is removed on withdrawal and restored on reapproval, retaining all punches', () => {
  const vacation = { ...permission('annual', 1), unit: 'days' as const };
  const marked = Object.freeze(applyApprovedPermissions(record, [vacation]));
  assert.equal(marked.status, 'on_leave');
  for (const status of ['rejected', 'cancelled', 'partially_approved'] as const) {
    const withdrawn = applyApprovedPermissions(marked, [{ ...vacation, status }]);
    assert.notEqual(withdrawn.status, 'on_leave');
    assert.equal(withdrawn.lateMinutes, 150);
    assert.equal(withdrawn.netWorkedHours, record.netWorkedHours);
    assert.equal(withdrawn.checkInTime, record.checkInTime);
    assert.equal(withdrawn.checkOutTime, record.checkOutTime);
    assert.equal(applyApprovedPermissions(withdrawn, [vacation]).status, 'on_leave');
  }
});

test('approved late permission excuses only its duration and credits time', () => {
  const result = applyApprovedPermissions(record, [permission('late_arrival', 2)]);
  assert.equal(result.lateMinutes, 30);
  assert.equal(result.regularHours, 7);
  assert.equal(result.approvedPermissionMinutes, 120);
  assert.equal(record.lateMinutes, 150);
});

test('full approval covers lateness and the existing grace period', () => {
  const result = applyApprovedPermissions({ ...record, checkInTime: '11:30:00', totalDurationMinutes: 330 }, [permission('late_arrival', 2)]);
  assert.equal(result.lateMinutes, 0);
  assert.equal(result.status, 'present_inside');
  assert.equal(result.regularHours, 8);
});

test('pending, rejected and cancelled permissions do not affect attendance', () => {
  for (const status of ['pending_approval', 'partially_approved', 'rejected', 'cancelled'] as const) assert.deepEqual(applyApprovedPermissions(record, [permission('late_arrival', 2, status)]), record);
});

test('early departure permission credits only actual time missing', () => {
  const result = applyApprovedPermissions({ ...record, checkInTime: '09:00:00', checkOutTime: '16:00:00', totalDurationMinutes: 420, status: 'present_inside' }, [permission('early_leave', 2)]);
  assert.equal(result.earlyLeaveMinutes, 0);
  assert.equal(result.regularHours, 8);
  assert.equal(result.approvedPermissionMinutes, 60);
  assert.equal(result.overtimeHours, 0);
});

test('hourly permissions fill a shortfall without doubling counted time or creating overtime', () => {
  assert.equal(applyApprovedPermissions(record, [permission('short_hourly', 2)]).regularHours, 7);
  const full = { ...record, checkInTime: '09:00:00', totalDurationMinutes: 480, regularHours: 8, netWorkedHours: 8 };
  const result = applyApprovedPermissions(full, [permission('short_hourly', 2)]);
  assert.equal(result.netWorkedHours, 8);
  assert.equal(result.approvedPermissionMinutes, 0);
});

test('duplicate same-type permissions are not added together', () => {
  assert.equal(applyApprovedPermissions(record, [permission('late_arrival', 2), permission('late_arrival', 2)]).lateMinutes, 30);
});

test('remote approval updates pending location review without changing saved attendance', () => {
  const outside = { ...record, status: 'outside_review' as const, reviewStatus: 'pending' as const };
  const remote = { ...permission('wfh', 1), unit: 'days' as const };
  assert.equal(applyApprovedPermissions(outside, [remote]).status, 'remote_approved');
  assert.equal(outside.status, 'outside_review');
  assert.equal(applyApprovedPermissions(outside, [{ ...remote, status: 'cancelled' }]).status, 'outside_review');
  assert.equal(applyApprovedPermissions({ ...outside, status: 'absent', reviewStatus: 'rejected' }, [remote]).status, 'absent');
});

test('full approved vacation excuses lateness without erasing punches or manufacturing work hours', () => {
  const vacation = { ...permission('annual', 2), unit:'days' as const, startDate:'2026-12-14', endDate:'2026-12-16' };
  const result = applyApprovedPermissions(record, [vacation]);
  assert.equal(result.status, 'on_leave');
  assert.equal(result.lateMinutes, 0);
  assert.equal(result.checkInTime, record.checkInTime);
  assert.equal(result.netWorkedHours, record.netWorkedHours);
  assert.equal(applyApprovedPermissions(record, [{...vacation,status:'cancelled'}]).lateMinutes, 150);
  assert.equal(record.status, 'late');
});

test('partial or unapproved vacation does not excuse a whole day', () => {
  const halfDay = { ...permission('annual',0.5), unit:'days' as const };
  assert.equal(applyApprovedPermissions(record,[halfDay]).lateMinutes,150);
  const pending = {...halfDay,durationUnits:1,status:'partially_approved' as const};
  assert.equal(applyApprovedPermissions(record,[pending]).lateMinutes,150);
});
