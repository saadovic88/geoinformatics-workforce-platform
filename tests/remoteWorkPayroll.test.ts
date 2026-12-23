import test from 'node:test';
import assert from 'node:assert/strict';
import type { AttendanceRecord, LeaveRequest } from '../src/types';
import { applyApprovedPermissions, calculateAttendanceHours } from '../src/utils/attendanceHours';
import { classifyAttendanceDay } from '../src/utils/attendanceReportDay';
import { isApprovedVacationOnDate } from '../src/utils/leavePolicy';

const date = '2026-12-23';
const permit = { id: 'remote', employeeId: 'person', leaveType: 'wfh', status: 'approved', unit: 'days', durationUnits: 1, startDate: date, endDate: date, approvalSteps: [] } as unknown as LeaveRequest;
const clock = (status: AttendanceRecord['status'] = 'outside_review', end = 1020) => ({ id: 'attendance', employeeId: 'person', date, checkInTime: '09:15:00', checkOutTime: `${Math.floor(end / 60)}:00:00`, checkInLatitude: 29.8258876, checkInLongitude: 31.3645385, status, totalDurationMinutes: end - 555, requiredDailyHours: 8, lateMinutes: 0, ...calculateAttendanceHours(end - 555, 555, end) } as AttendanceRecord);
const payroll = (records: AttendanceRecord[], requests: LeaveRequest[]) => classifyAttendanceDay({ date, today: date, joiningDate: '2026-01-01', exempt: false, records, requests, scheduleKnown: true, workday: true });

test('off-site approved remote work reaches payroll as a worked day with full hours, overtime and no vacation', () => {
  const original = Object.freeze(clock());
  const worked = applyApprovedPermissions(original, [permit]);
  assert.equal(worked.status, 'remote_approved');
  assert.equal(worked.regularHours, 8);
  assert.equal(worked.netWorkedHours, 8);
  assert.equal(worked.breakDurationMinutes, 0);
  assert.equal(payroll([worked], [permit]), 'عمل عن بُعد — حضور مسجل');
  assert.equal(isApprovedVacationOnDate(permit, date), false);
  assert.equal(original.status, 'outside_review');
  const overtime = applyApprovedPermissions(clock('outside_review', 1080), [permit]);
  assert.equal(overtime.overtimeHours, 1);
  assert.equal(overtime.netWorkedHours, 9);
});

test('approval after a punch relabels legacy inside/late records without changing hours or lateness', () => {
  for (const status of ['present_inside', 'late'] as const) {
    const raw = { ...clock(status), lateMinutes: 35 };
    const worked = applyApprovedPermissions(raw, [permit]);
    assert.equal(worked.status, 'remote_approved');
    assert.equal(worked.netWorkedHours, raw.netWorkedHours);
    assert.equal(worked.lateMinutes, 35);
  }
});

test('an approved remote permit never fabricates punches and unrelated/unapproved permits never excuse off-site attendance', () => {
  assert.equal(payroll([], [permit]), 'تصريح عمل معتمد — الحضور غير مسجل ويحتاج مراجعة');
  const raw = clock();
  for (const status of ['pending_approval', 'partially_approved', 'rejected', 'cancelled'] as const) {
    assert.equal(applyApprovedPermissions(raw, [{ ...permit, status }]).status, 'outside_review');
  }
  assert.equal(applyApprovedPermissions(raw, [{ ...permit, employeeId: 'another' }]).status, 'outside_review');
  assert.equal(applyApprovedPermissions(raw, [{ ...permit, startDate: '2026-12-24', endDate: '2026-12-24' }]).status, 'outside_review');
  assert.equal(applyApprovedPermissions({ ...raw, status: 'absent', reviewStatus: 'rejected' }, [permit]).status, 'absent');
});
