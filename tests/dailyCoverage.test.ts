import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_ATTENDANCE, INITIAL_LEAVE_REQUESTS, INITIAL_USERS, INITIAL_WORK_SCHEDULES } from '../src/data/seedData';
import type { AttendanceRecord, LeaveRequest, User } from '../src/types';
import { attendanceDayKey, attendanceDays } from '../src/utils/attendanceDays';
import { attendanceReportRows } from '../src/utils/attendanceReportRows';
import { dailyStaffCoverage, executiveSummary } from '../src/utils/executiveSummary';

const date = '2026-12-28';
const staff = (id: string, overrides: Partial<User> = {}): User =>
  ({ ...INITIAL_USERS.find(u => u.id === 'emp_salama')!, id, joiningDate: '2020-02-01', ...overrides });
const punch = (id: string, overrides: Partial<AttendanceRecord> = {}): AttendanceRecord =>
  ({ ...INITIAL_ATTENDANCE[0], date, id, employeeId: id, status: 'present_inside', checkInTime: '09:12', overtimeHours: 0,
    lateMinutes: 0, earlyLeaveMinutes: 0, ...overrides });
const leave = (employeeId: string, overrides: Partial<LeaveRequest> = {}): LeaveRequest =>
  ({ ...INITIAL_LEAVE_REQUESTS[0], employeeId, unit: 'days', durationUnits: 1, status: 'approved',
    leaveType: 'annual', startDate: date, endDate: date, ...overrides });
const ids = (users: User[]) => users.map(user => user.id);

test('scheduled attendance, leave, location reviews and missing check-ins are distinct', () => {
  const staffList = ['in', 'outside', 'remote', 'off', 'permit', 'partial', 'missing'].map(id => staff(id));
  const people = [...staffList, staff('inactive', { status: 'inactive' }), staff('future', { joiningDate: '2027-01-01' }),
    staff('system', { roleId: 'sys_admin' }), ...INITIAL_USERS.filter(u => ['co_founder','ceo'].includes(u.roleId))];
  const records = [punch('in'), punch('outside', { status: 'outside_review' }), punch('remote', { status: 'remote_approved' }),
    punch('system'), punch('inactive'), punch('missing', { checkInTime: '' }), punch('partial', { date: '2026-12-27' })];
  const requests = [leave('off'), leave('remote', { leaveType: 'wfh' }), leave('permit', { leaveType: 'late_arrival', unit: 'hours' }),
    leave('partial', { durationUnits: 0.5 }), leave('missing', { status: 'cancelled' })];
  const summary = executiveSummary(people, records, requests, [], date);
  assert.deepEqual(ids(summary.expected), ['in', 'outside', 'remote', 'permit', 'partial', 'missing']);
  assert.deepEqual(ids(summary.checkedIn), ['in', 'outside', 'remote']);
  assert.deepEqual(ids(summary.vacationers), ['off']);
  assert.deepEqual(ids(summary.missing), ['permit', 'partial', 'missing']);
  assert.equal(summary.usesStandardSchedule, true);
  assert.equal(summary.inside.length, 1);
  assert.equal(summary.remote.length, 1);
  assert.equal(summary.checkedIn.length + summary.missing.length, summary.expected.length);
  assert.deepEqual(ids(dailyStaffCoverage(people, records, [], date).missing), ['off', 'permit', 'partial', 'missing']);
});

test('custom schedules, recurring holidays and weekend punches do not create false absences', () => {
  const users = [staff('first'), staff('unscheduled', { workScheduleId: 'other' })];
  const schedules = [INITIAL_WORK_SCHEDULES[0], { ...INITIAL_WORK_SCHEDULES[0], id: 'other', workingDays: [5] }];
  const holiday = { id: 'holiday', nameAr: 'عطلة', nameEn: 'Holiday', date: '2025-12-28', isRecurring: true };
  const rows = [punch('unscheduled')];
  const workday = dailyStaffCoverage(users, rows, [], date, schedules, [{ ...holiday, archivedAt: date }]);
  assert.deepEqual(ids(workday.expected), ['first']);
  assert.deepEqual(ids(workday.extraCheckIns), ['unscheduled']);
  assert.equal(workday.usesStandardSchedule, false);
  assert.equal(dailyStaffCoverage(users, rows, [], date, schedules, [holiday]).missing.length, 0);
  assert.deepEqual(ids(dailyStaffCoverage(users, [], [], '2027-01-01', schedules).expected), ['unscheduled']);
  assert.equal(dailyStaffCoverage(users, [], [], '2027-01-01').expected.length, 0);
});

test('historical duplicate punches count once, remain flagged, and never change the underlying documents', () => {
  const open = punch('employee', { checkOutTime: undefined });
  const closed = { ...open, id: 'daily', checkInTime: '09:13', checkOutTime: '17:02', overtimeHours: 0.03 };
  for (const source of [[closed,open],[open,closed]]) {
    const before = JSON.stringify(source);
    const days = attendanceDays(source);
    assert.deepEqual(days.records, [closed]);
    assert.ok(days.duplicates.has(attendanceDayKey('employee', date)));
    assert.equal(executiveSummary([staff('employee')], days.records, [], [], date).overtime.totalMinutes, 2);
    assert.equal(JSON.stringify(source), before);
  }
});

test('attendance exports filter the requested day or month and report, newest first', () => {
  const rows = [punch('old', { date: '2025-12-28', overtimeHours: 8 }), punch('regular', { date: '2026-12-01' }),
    punch('extra', { overtimeHours: 1 }), punch('permission', { date: '2026-12-02', approvedPermissionMinutes: 60 }),
    punch('early', { date: '2026-12-03', earlyLeaveMinutes: 7 }), punch('review', { date: '2026-12-09', status: 'outside_review' })];
  assert.deepEqual(attendanceReportRows(rows, [], 'daily_attendance', date).map(row => row.id), ['extra']);
  assert.deepEqual(attendanceReportRows(rows, [], 'overtime', '2026-12').map(row => row.id), ['extra']);
  assert.deepEqual(attendanceReportRows(rows, [], 'timesheet', '2026-12').map(row => row.id), ['extra','review','early','permission','regular']);
  assert.deepEqual(attendanceReportRows(rows, [], 'late_early', '2026-12').map(row => row.id), ['early']);
  assert.deepEqual(attendanceReportRows(rows, [], 'geofence_exceptions', '2026-12').map(row => row.id), ['review']);
});
