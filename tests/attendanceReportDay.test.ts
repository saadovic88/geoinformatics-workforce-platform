import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyAttendanceDay } from '../src/utils/attendanceReportDay';
import { applyApprovedPermissions } from '../src/utils/attendanceHours';
import { approvedVacationEmployeeIds } from '../src/utils/leavePolicy';
import type { AttendanceRecord, LeaveRequest } from '../src/types';

const raw: AttendanceRecord = { id: 'a', employeeId: 'employee', date: '2026-12-15', checkInTime: '12:00:00', checkOutTime: '17:00:00', status: 'late', totalDurationMinutes: 300, breakDurationMinutes: 0, netWorkedHours: 5, regularHours: 5, requiredDailyHours: 8, overtimeHours: 0, lateMinutes: 150, earlyLeaveMinutes: 0, source: 'manual' };
const request: LeaveRequest = { id: 'r', employeeId: raw.employeeId, leaveType: 'annual', startDate: raw.date, endDate: raw.date, durationUnits: 1, unit: 'days', reason: '', status: 'approved', createdAt: '', approvalSteps: [] };
const day = { date: raw.date, today: '2026-12-31', joiningDate: '2026-01-01', exempt: false, records: [] as AttendanceRecord[], requests: [] as LeaveRequest[], scheduleKnown: true, workday: true };

test('payroll vacation classification matches approved attendance and reverses on cancellation', () => {
  const result = applyApprovedPermissions(raw, [request]);
  assert.equal(result.lateMinutes, 0);
  assert.equal(classifyAttendanceDay({ ...day, requests: [request] }), 'إجازة معتمدة');
  assert.equal(classifyAttendanceDay({ ...day, requests: [request], records: [result] }), 'حضور أثناء إجازة معتمدة — مراجعة');
  for (const status of ['pending_approval', 'partially_approved', 'rejected', 'cancelled'] as const) {
    const changed = { ...request, status };
    assert.equal(applyApprovedPermissions(raw, [changed]).lateMinutes, 150);
    assert.equal(classifyAttendanceDay({ ...day, requests: [changed] }), 'لا يوجد سجل — مراجعة الغياب');
  }
  assert.equal(raw.lateMinutes, 150);
});

test('partial vacation flags remaining attendance for review instead of excusing a whole day', () => {
  const halfDay = { ...request, durationUnits: 0.5 };
  assert.equal(applyApprovedPermissions(raw, [halfDay]).lateMinutes, 150);
  assert.equal(classifyAttendanceDay({ ...day, requests: [halfDay] }), 'إجازة جزئية معتمدة — الحضور المتبقي يحتاج مراجعة');
  assert.equal(classifyAttendanceDay({ ...day, requests: [halfDay], records: [raw] }), 'حضور مع إجازة جزئية معتمدة — مراجعة الساعات');
});

test('approved permissions credit work but never classify the payroll day as vacation', () => {
  const permit = { ...request, leaveType: 'late_arrival' as const, durationUnits: 2, unit: 'hours' as const };
  const result = applyApprovedPermissions(raw, [permit]);
  assert.equal(result.lateMinutes, 30);
  assert.equal(result.regularHours, 7);
  assert.equal(result.approvedPermissionMinutes, 120);
  assert.equal(classifyAttendanceDay({ ...day, records: [result], requests: [permit] }), 'حضور مسجل');
  assert.equal(classifyAttendanceDay({ ...day, requests: [permit] }), 'لا يوجد سجل — مراجعة الغياب');
});

test('remote work requires an actual punch and never becomes approved vacation', () => {
  const remote = { ...request, leaveType: 'wfh' as const };
  assert.equal(classifyAttendanceDay({ ...day, requests: [remote] }), 'تصريح عمل معتمد — الحضور غير مسجل ويحتاج مراجعة');
  assert.equal(classifyAttendanceDay({ ...day, records: [raw], requests: [remote] }), 'عمل عن بُعد — حضور مسجل');
  assert.equal(classifyAttendanceDay({ ...day, records: [raw], requests: [{ ...remote, status: 'rejected' }] }), 'حضور مسجل');
});

test('executive vacation count excludes remote work, permissions and duplicate requests', () => {
  const requests = [request, { ...request, id: 'duplicate' },
    { ...request, employeeId: 'remote', leaveType: 'wfh' as const },
    { ...request, employeeId: 'permit', leaveType: 'late_arrival' as const, unit: 'hours' as const },
    { ...request, employeeId: 'partial', durationUnits: 0.5 },
    { ...request, employeeId: 'pending', status: 'partially_approved' as const }];
  assert.deepEqual([...approvedVacationEmployeeIds(requests, raw.date)], [raw.employeeId]);
  assert.equal(approvedVacationEmployeeIds(requests, '2026-12-16').size, 0);
});

test('report flags missing, duplicate, future and non-working days without inventing attendance', () => {
  assert.equal(classifyAttendanceDay({ ...day, records: [raw, { ...raw, id: 'duplicate' }] }), 'سجلات متعددة — مراجعة');
  assert.equal(classifyAttendanceDay({ ...day, workday: false }), 'راحة أسبوعية');
  assert.equal(classifyAttendanceDay({ ...day, today: '2026-12-14' }), 'مستقبلي');
  assert.equal(classifyAttendanceDay({ ...day, holidayName: 'عطلة' }), 'عطلة: عطلة');
  assert.equal(classifyAttendanceDay({ ...day, exempt: true }), 'غير خاضع للحضور');
});
