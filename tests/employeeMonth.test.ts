import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_USERS, INITIAL_WORK_SCHEDULES } from '../src/data/seedData';
import type { AttendanceRecord, LeaveRequest, Task, TaskActivity } from '../src/types';
import { applyApprovedPermissions } from '../src/utils/attendanceHours';
import { attendanceDayKey } from '../src/utils/attendanceDays';
import { buildEmployeeMonth, type EmployeeMonthInput } from '../src/utils/employeeMonth';

const person = (code: string) => ({ ...INITIAL_USERS.find(user => user.employeeCode === code)!, joiningDate: '2020-01-01' });
const employee = person('GEO-008');
const other = person('GEO-010');
const defaults: EmployeeMonthInput = {
  employee, users: [employee, other], isRtl: false, today: '2026-12-28', month: '2026-12',
  attendanceRecords: [], duplicateAttendanceDays: new Set(), leaveRequests: [], tasks: [],
  workSchedules: [], holidays: [], geofenceZones: [],
};
const report = (input: Partial<EmployeeMonthInput> = {}) => buildEmployeeMonth({ ...defaults, ...input });
const checkIn = (date: string, changes: Partial<AttendanceRecord> = {}): AttendanceRecord => ({
  id: date, employeeId: employee.id, date, checkInTime: '09:10', checkOutTime: '17:02',
  checkInLatitude: 30, checkInLongitude: 31, totalDurationMinutes: 472, breakDurationMinutes: 0,
  status: 'present_inside', regularHours: 8, netWorkedHours: 8.03, requiredDailyHours: 8, overtimeHours: .03,
  earlyLeaveMinutes: 0, lateMinutes: 0, source: 'manual', ...changes,
});
const leave = (date: string, changes: Partial<LeaveRequest> = {}): LeaveRequest => ({
  id: date, employeeId: employee.id, startDate: date, endDate: date, status: 'approved', unit: 'days',
  durationUnits: 1, leaveType: 'annual', createdAt: date, approvalSteps: [], reason: 'Request', ...changes,
});
const assigned = (id: string, changes: Partial<Task> = {}): Task => ({
  id, title: id, description: '', projectName: 'Example', departmentId: 'gis',
  creatorId: other.id, assigneeIds: [employee.id], priority: 'high', status: 'in_progress',
  startDate: '2026-11-01', dueDate: '2026-11-30', deadlineTime: '17:00', estimatedHours: 5, actualHours: 18,
  progressPercent: 0, subtasks: [], attachments: [], comments: [], activityLogs: [], ...changes,
});

test('calendar follows shifts, holidays, start date, today and exemptions without inventing absence', () => {
  const { days, summary } = report({
    employee: { ...employee, joiningDate: '2026-12-21' },
    holidays: [{ id: 'day', date: '2020-12-24', nameAr: 'عطلة', nameEn: 'Holiday', isRecurring: true }],
    leaveRequests: [leave('2026-12-22'), leave('2026-12-23', { durationUnits: .5 }), leave('2026-12-27', { leaveType: 'wfh' })],
  });
  assert.equal(days.length, 31);
  assert.deepEqual(days.slice(19, 29).map(day => day.kind), [
    'before_joining', 'missing', 'leave', 'missing', 'off', 'off', 'off', 'missing', 'pending', 'future',
  ]);
  assert.equal(days[23].status, 'Holiday');
  assert.match(days[22].review, /Partial leave/);
  assert.match(days[26].requests, /Remote/);
  assert.equal(summary.leave, 1);
  assert.equal(summary.remote, 0);
  assert.equal(summary.absent, 0);
  assert.equal(summary.missing, 3);
  assert.equal(report({ month: '2024-02' }).days.length, 29);
  const exempt = report({ employee: person('GEO-001') });
  assert.ok(exempt.exempt && exempt.days.every(day => day.kind === 'exempt'));
  assert.equal(exempt.summary.absent + exempt.summary.missing + exempt.summary.workMinutes, 0);
  const shifts = [{ ...INITIAL_WORK_SCHEDULES[0], id: employee.workScheduleId, workingDays: [5] }];
  assert.equal(report({ workSchedules: shifts }).summary.missing, 4);
  assert.throws(() => report({ month: '2026-13' }));
  assert.throws(() => report({ employee: { ...employee, roleId: 'sys_admin' } }));
});

test('per-person reports count a closed day once, retain notes and flag duplicates, rejected, open and future records', () => {
  const records = [
    checkIn('2026-12-03', { id: 'old', checkOutTime: undefined }),
    checkIn('2026-12-03', { employeeNote: 'Ready' }),
    checkIn('2026-12-06', { status: 'absent', reviewStatus: 'rejected' }),
    checkIn('2026-12-07', { checkOutTime: undefined, lateMinutes: 13 }),
    checkIn('2026-12-08', { employeeId: other.id }),
    checkIn('2026-12-09', { earlyLeaveMinutes: 2 }),
    checkIn('2026-12-31'),
    checkIn('2026-11-23'),
  ];
  const before = JSON.stringify(records);
  const { days, summary } = report({
    attendanceRecords: records,
    duplicateAttendanceDays: new Set([attendanceDayKey(employee.id, '2026-12-09')]),
    geofenceZones: [{ id: 'hq', nameAr: 'المقر', nameEn: 'Office', latitude: 30, longitude: 31, radiusMeters: 250, isActive: true, isPrimary: true }],
  });
  assert.equal(JSON.stringify(records), before);
  assert.equal(days[2].record?.employeeNote, 'Ready');
  assert.equal(days[2].location, 'Office');
  assert.match(days[2].review, /Duplicate/);
  assert.match(days[8].review, /Duplicate/);
  assert.match(days[6].review, /Missing check-out/);
  for (const day of [days[5], days[6], days[30]]) assert.equal(day.workMinutes, null);
  assert.equal(days[7].record, undefined);
  assert.equal(summary.present, 3);
  assert.equal(summary.absent, 1);
  assert.equal(summary.workMinutes, 964);
  assert.equal(summary.regularMinutes, 960);
  assert.equal(summary.overtimeMinutes, 4);
  assert.equal(summary.lateMinutes, 13);
  assert.equal(summary.earlyMinutes, 2);
});

test('live permit effects are applied once, crossed-month requests and decisions remain visible', () => {
  const date = '2026-12-01';
  const permit = leave(date, { unit: 'hours', leaveType: 'late_arrival', approvalSteps: [
    { approverId: 'unknown', approverName: 'Admin', status: 'approved', notes: 'Approved by reviewer' },
  ] });
  const requests = [
    permit, leave('2026-11-25', { endDate: date, leaveType: 'wfh' }),
    leave(date, { leaveType: 'unpaid', status: 'rejected' }),
    leave('2026-12-30', { endDate: '2027-01-02', status: 'cancelled' }),
    leave('2026-11-30'), leave('2027-01-01'), leave(date, { employeeId: other.id }),
  ];
  const raw = checkIn(date, { checkInTime: '10:00', checkOutTime: '17:00', status: 'late', lateMinutes: 30,
    totalDurationMinutes: 420, netWorkedHours: 7, regularHours: 7, overtimeHours: 0 });
  const { days, summary, requests: rows } = report({
    isRtl: true, attendanceRecords: [applyApprovedPermissions(raw, requests)], leaveRequests: requests,
  });
  assert.equal(rows.length, 4);
  assert.match(rows[1].approvals, /إدارة المنصة/);
  assert.match(rows[1].approvals, /Approved by reviewer/);
  assert.match(days[0].requests, /إذن تأخير/);
  assert.match(days[0].requests, /بدون أجر.*مرفوض/);
  assert.equal(summary.present, 1);
  assert.equal(summary.remote, 1);
  assert.equal(summary.leave, 0);
  assert.equal(summary.lateMinutes, 0);
  assert.equal(summary.permissionMinutes, 60);
  assert.equal(summary.workMinutes, 480);
  const reverted = report({ attendanceRecords: [raw], leaveRequests: [{ ...permit, status: 'cancelled' }] });
  assert.equal(reverted.summary.permissionMinutes, 0);
  assert.equal(reverted.summary.workMinutes, 420);
  assert.equal(reverted.summary.lateMinutes, 30);
});

test('task scope uses interval or Cairo activity, only counts employee logs and keeps archived rows informational', () => {
  const own: TaskActivity = { id: 'own', timestamp: '2026-11-30T22:30:00Z', userId: employee.id, action: 'Logged 1.25 working hours' };
  const shared = assigned('shared', { assigneeIds: [employee.id, other.id, employee.id], activityLogs: [
    own, own, { ...own, id: 'teammate', userId: other.id },
    { ...own, id: 'next-month', timestamp: '2026-12-31T22:30:00Z' },
    { ...own, id: 'invalid', action: 'Logged 250 working hours' },
  ] });
  const tasks = [
    shared, shared, assigned('spanning', { dueDate: '2027-01-20', creatorId: 'private-data' }),
    assigned('finished', { status: 'completed', completedAt: '2026-11-30T22:45:00Z' }),
    assigned('comment', { comments: [{ id: 'c', content: '', userId: other.id, createdAt: '2026-12-21' }] }),
    assigned('archived', { status: 'completed', archivedAt: defaults.today, activityLogs: [own] }),
    assigned('outside'), assigned('other employee', { assigneeIds: [other.id], creatorId: employee.id, dueDate: '2026-12-05' }),
  ];
  const { tasks: rows, summary } = report({ tasks });
  assert.deepEqual(rows.map(row => row.task.id).sort(), ['archived', 'comment', 'finished', 'shared', 'spanning']);
  assert.equal(rows.at(-1)?.status, 'Archived');
  assert.equal(rows.find(row => row.task.id === 'finished')?.completedDate, '2026-12-01');
  assert.equal(rows.find(row => row.task.id === 'shared')?.overdue, true);
  assert.equal(rows.find(row => row.task.id === 'shared')?.assignees, employee.nameEn + ', ' + other.nameEn);
  assert.equal(rows.find(row => row.task.id === 'spanning')?.creator, '—');
  assert.equal(rows.find(row => row.task.id === 'spanning')?.loggedHours, null);
  assert.equal(summary.completed, 1);
  assert.equal(summary.loggedHours, 1.25);
  assert.equal(summary.workMinutes, 0);
  assert.equal(report({ tasks: [assigned('unknown', { dueDate: '2026-12-31' })] }).summary.loggedHours, null);
});
