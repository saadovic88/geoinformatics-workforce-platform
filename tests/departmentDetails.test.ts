import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_ATTENDANCE, INITIAL_LEAVE_REQUESTS, INITIAL_TASKS, INITIAL_USERS, INITIAL_WORK_SCHEDULES } from '../src/data/seedData';
import type { AttendanceRecord, LeaveRequest, Task, User } from '../src/types';
import { applyApprovedPermissions } from '../src/utils/attendanceHours';
import { departmentDetails } from '../src/utils/departmentDetails';
import { executiveSummary } from '../src/utils/executiveSummary';

const employee = (code: string): User => ({ ...INITIAL_USERS.find(user => user.employeeCode === code)!, joiningDate: '2020-01-01' });
const amr = employee('GEO-004');
const sherif = employee('GEO-008');
const today = '2026-12-28';
const defaults: Parameters<typeof departmentDetails>[0] = {
  users: [sherif], departmentId: 'business', today, month: '2026-12', monthlyTasks: false,
  attendanceRecords: [], leaveRequests: [], workSchedules: [], holidays: [], tasks: [],
};
const punch = (date: string, changes: Partial<AttendanceRecord> = {}): AttendanceRecord => ({
  ...INITIAL_ATTENDANCE[0], id: date, date, employeeId: sherif.id, checkInTime: '09:15', checkOutTime: '17:00',
  netWorkedHours: 8, overtimeHours: 0, status: 'present_inside', reviewStatus: undefined, ...changes,
});
const request = (date: string, changes: Partial<LeaveRequest> = {}): LeaveRequest => ({
  ...INITIAL_LEAVE_REQUESTS[0], employeeId: sherif.id, startDate: date, endDate: date,
  unit: 'days', durationUnits: 1, status: 'approved', leaveType: 'annual', ...changes,
});
const assignment = (id: string, status: Task['status'], changes: Partial<Task> = {}): Task => ({
  ...INITIAL_TASKS[0], id, status, creatorId: amr.id, assigneeIds: [sherif.id],
  archivedAt: undefined, lastStatusChangedAt: today, ...changes,
});

test('department roster matches management dashboard, including shared and exempt staff', () => {
  const users = [...INITIAL_USERS, { ...sherif, id: 'former', status: 'inactive' as const },
    { ...sherif, id: 'system', roleId: 'sys_admin' as const }];
  const group = departmentDetails({ ...defaults, users });
  assert.equal(group[0].employee.id, amr.id);
  assert.deepEqual(group.map(row => row.employee.employeeCode).sort(), ['GEO-004', 'GEO-008', 'GEO-009', 'GEO-010']);
  assert.ok(departmentDetails({ ...defaults, users, departmentId: 'remote_sensing' }).some(row => row.employee.id === sherif.id));
  const ceo = departmentDetails({ ...defaults, users, departmentId: 'executive' }).find(row => row.employee.roleId === 'ceo')!;
  assert.equal(ceo.today.kind, 'exempt');
  assert.equal(ceo.absent + ceo.missing + ceo.workMinutes, 0);
});

test('records once per day, ignores unclosed hours and future records, keeps rejected punches out of credited time', () => {
  const records = [
    punch(today, { checkOutTime: undefined }),
    punch('2026-12-27', { checkOutTime: undefined, id: 'old' }),
    punch('2026-12-27', { netWorkedHours: 8.03, overtimeHours: 0.03, checkOutTime: '17:02' }),
    punch('2026-12-24', { status: 'absent', reviewStatus: 'rejected', overtimeHours: 2 }),
    punch('2026-12-29'), punch('2026-11-30'),
  ];
  const before = JSON.stringify(records);
  const [row] = departmentDetails({ ...defaults, attendanceRecords: records });
  assert.equal(row.present, 2);
  assert.equal(row.absent, 1);
  assert.equal(row.workMinutes, 482);
  assert.equal(row.overtimeMinutes, 2);
  assert.equal(row.days.length, 28);
  assert.equal(row.days[0].workMinutes, null);
  assert.equal(row.days[1].record?.id, '2026-12-27');
  assert.equal(row.today.kind, 'present');
  assert.equal(JSON.stringify(records), before);
  const [prior] = departmentDetails({ ...defaults, month: '2026-11', attendanceRecords: records });
  assert.equal(prior.workMinutes, 480);
  assert.equal(prior.today.date, today);
  assert.equal(prior.days.length, 30);
  assert.equal(departmentDetails({ ...defaults, month: '2024-02' })[0].days.length, 29);
});

test('no invented absences for missing punches, holidays, time before joining, approved leave or weekends', () => {
  const users = [{ ...sherif, joiningDate: '2026-12-21' }];
  const leaveRequests = [request('2026-12-21'), request('2026-12-22', { durationUnits: 0.5 }),
    request('2026-12-23', { leaveType: 'wfh' }), request('2026-12-27', { status: 'cancelled' })];
  const holidays = [{ id: 'day', date: '2022-12-24', isRecurring: true, nameEn: 'Holiday', nameAr: 'عطلة' }];
  const [row] = departmentDetails({ ...defaults, users, leaveRequests, holidays });
  assert.deepEqual(row.days.slice(0, 9).map(day => day.kind), ['pending', 'missing', 'off', 'off', 'off', 'missing', 'missing', 'leave', 'before_joining']);
  assert.equal(row.days[5].remotePermit, true);
  assert.equal(row.days[6].partialLeave, true);
  assert.equal(row.missing, 3);
  assert.equal(row.leave, 1);
  assert.equal(row.absent, 0);
  const schedules = [{ ...INITIAL_WORK_SCHEDULES[0], id: sherif.workScheduleId, workingDays: [5] }];
  const [custom] = departmentDetails({ ...defaults, users, leaveRequests, holidays, workSchedules: schedules });
  assert.equal(custom.missing, 1);
  assert.equal(custom.today.kind, 'off');
  assert.equal(executiveSummary(users, [], leaveRequests, [], today, schedules, holidays).expected.length, 0);
});

test('hours use live approval effects once when permissions or vacation change', () => {
  const raw = punch(today, { status: 'late', checkInTime: '10:00', netWorkedHours: 7, totalDurationMinutes: 420, lateMinutes: 30 });
  const permit = request(today, { leaveType: 'late_arrival', unit: 'hours' });
  const remote = request(today, { leaveType: 'wfh' });
  const compute = (leaveRequests: LeaveRequest[]) => departmentDetails({
    ...defaults, attendanceRecords: [applyApprovedPermissions(raw, leaveRequests)], leaveRequests,
  })[0];
  const approved = compute([permit, remote]);
  assert.equal(approved.workMinutes, 480);
  assert.equal(approved.today.permissionMinutes, 60);
  assert.equal(approved.today.record?.status, 'remote_approved');
  assert.equal(approved.today.record?.lateMinutes, 0);
  assert.equal(approved.present, 1);
  assert.equal(approved.leave, 0);
  const cancelled = compute([{ ...permit, status: 'cancelled' }]);
  assert.equal(cancelled.workMinutes, 420);
  assert.equal(cancelled.today.record?.lateMinutes, 30);
  assert.equal(compute([request(today)]).today.kind, 'leave');
  assert.equal(compute([]).today.kind, 'present');
});

test('completion uses distinct assigned tasks, even across projects, not created tasks or progress estimates', () => {
  const shared = assignment('shared', 'completed', { assigneeIds: [sherif.id, sherif.id, amr.id] });
  const tasks = [shared, shared, assignment('cancelled', 'cancelled'), assignment('old', 'completed', { archivedAt: today }),
    assignment('previous', 'completed', { lastStatusChangedAt: '2026-11-15' }),
    assignment('active', 'submitted', { progressPercent: 100, lastStatusChangedAt: '2026-11-30T23:30:00Z' })];
  const [manager, row, empty] = departmentDetails({ ...defaults, users: [sherif, amr, employee('GEO-009')], tasks });
  assert.equal(manager.tasks.length, 1);
  assert.equal(manager.completion, 100);
  assert.equal(row.tasks.length, 3);
  assert.equal(row.completed, 2);
  assert.equal(row.completion, 66.7);
  assert.equal(row.workMinutes, 0);
  assert.equal(empty.completion, null);
  const [filtered] = departmentDetails({ ...defaults, monthlyTasks: true, tasks });
  assert.deepEqual(filtered.tasks.map(task => task.id), ['shared', 'active']);
  assert.equal(filtered.completion, 50);
});
