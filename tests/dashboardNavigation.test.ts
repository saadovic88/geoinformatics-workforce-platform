import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_USERS, INITIAL_ATTENDANCE, INITIAL_LEAVE_REQUESTS, INITIAL_GEOFENCE_ZONES, INITIAL_TASKS } from '../src/data/seedData';
import { accountDestination, accountNavigation } from '../src/utils/accountNavigation';
import { awaitsMyDecision } from '../src/utils/leavePolicy';
import { isOpenTask } from '../src/utils/taskWorkflow';
import { dailyOvertime, executiveSummary, formatOvertime, matchesDashboardEmployee, matchesDashboardMetric } from '../src/utils/executiveSummary';
import type { User, AttendanceRecord } from '../src/types';

const employee = (id: string) => INITIAL_USERS.find(user => user.id === 'emp_' + id)!;
const ceo = employee('badawy');
const admin: User = { ...ceo, id: 'sys', email: 'platform.admin@geoinformatics.invalid', roleId: 'sys_admin' };

test('approval and open task cards only count work still waiting for action', () => {
  const request = {
    ...INITIAL_LEAVE_REQUESTS[0], status: 'pending_approval' as const, employeeId: 'requester',
    approvalSteps: [{ approverId: 'reviewer', approverName: 'Reviewer', status: 'pending' as const }],
  };
  assert.equal(awaitsMyDecision(request, 'reviewer'), true);
  assert.equal(awaitsMyDecision(request, 'other'), false);
  assert.equal(awaitsMyDecision({ ...request, employeeId: 'reviewer' }, 'reviewer'), false);
  assert.equal(awaitsMyDecision({ ...request, status: 'approved' }, 'reviewer'), false);
  assert.equal(awaitsMyDecision({ ...request, status: 'rejected' }, 'reviewer'), false);
  const task = { ...INITIAL_TASKS[0], status: 'in_progress' as const, archivedAt: undefined };
  assert.equal(isOpenTask(task), true);
  assert.equal(isOpenTask({ ...task, status: 'completed' }), false);
  assert.equal(isOpenTask({ ...task, status: 'cancelled' }), false);
  assert.equal(isOpenTask({ ...task, archivedAt: '2026-12-22' }), false);
});

test('CEO and admin keep team destinations without personal leave, time or KPI pages', () => {
  for (const user of [ceo, admin]) {
    const pages = accountNavigation(user, true, true, []);
    for (const key of ['attendance_my','leaves_requests','permissions_requests','leaves_balances','leaves_wfh_field','kpi_my'] as const) {
      assert.equal(pages[key], false, key);
    }
    for (const key of ['leaves_dual_approval','attendance_team','reports_center','tasks_team','kpi_team','directory'] as const) {
      assert.equal(pages[key], true, key);
    }
    assert.equal(accountDestination('permissions_requests', pages), 'leaves_dual_approval');
    assert.equal(accountDestination('kpi_my', pages), 'kpi_team');
    assert.equal(pages.tasks_my, false);
    assert.equal(pages.tasks_kanban, true);
    assert.equal(accountDestination('tasks_my', pages), 'tasks_team');
  }
  const pages = accountNavigation(admin, true, true, []);
  assert.equal(pages.my_cv, false);
  assert.equal(accountDestination('tasks_my', pages), 'tasks_team');
});

test('managers retain self-service; observers and employees only reach applicable pages', () => {
  for (const id of ['salama', 'soghayar']) {
    const pages = accountNavigation(employee(id), true, true, []);
    assert.equal(pages.tasks_my, true);
    for (const key of ['attendance_my','leaves_requests','permissions_requests','leaves_balances','leaves_dual_approval','leaves_wfh_field','kpi_my'] as const) {
      assert.equal(pages[key], true, key);
    }
  }
  const observer = accountNavigation(employee('omar'), false, false, []);
  assert.equal(observer.executive, true);
  for (const key of ['attendance_my','attendance_team','leaves_requests','leaves_dual_approval','tasks_team','directory','reports_center','kpi_team'] as const) {
    assert.equal(accountDestination(key, observer), 'dashboard', key);
  }
  const staff = accountNavigation(employee('ahmed_salah'), false, true, []);
  assert.equal(staff.leaves_requests, true);
  assert.equal(staff.tasks_my, true);
  assert.equal(staff.tasks_team, false);
  assert.equal(staff.leaves_dual_approval, false);
  assert.equal(staff.directory, false);
  assert.equal(accountNavigation(employee('sherif'), false, true, []).tasks_team, true);
  const adel = INITIAL_USERS.find(user => user.email === 'adel.ahmed@geoinformatics.com')!;
  assert.equal(accountNavigation(adel, false, true, []).leaves_requests, false);
});

test('daily drill-downs and overtime agree with the source rows, including exceptions', () => {
  const date = '2026-12-28';
  const zones = INITIAL_GEOFENCE_ZONES;
  const inactive: User = { ...ceo, id: 'former', status: 'inactive' };
  const users = [...INITIAL_USERS, inactive, admin];
  const row = (id: string, status: AttendanceRecord['status'], extra: Partial<AttendanceRecord> = {}): AttendanceRecord =>
    ({ ...INITIAL_ATTENDANCE[0], date, employeeId: id, id, status, checkInLatitude: undefined, checkInLongitude: undefined, ...extra });
  const records = [
    row('emp_salama', 'late'), row('emp_soghayar', 'remote_approved'), row('emp_sherif', 'external_approved'),
    row('emp_barghouth', 'outside_review', { distanceMeters: undefined }),
    row('emp_ahmed_salah', 'outside_exception'), row('emp_kyrillos', 'outside_review', { distanceMeters: 890 }),
    row('emp_mostafa_nasser', 'outside_review', { checkInLatitude: zones[0].latitude, checkInLongitude: zones[0].longitude }),
    row('former', 'present_inside', { overtimeHours: 1 }), row('sys', 'present_inside', { overtimeHours: 4 }),
    row('emp_youssef_osama', 'present_inside', { date: '2026-12-27', overtimeHours: 0.5 }),
  ];
  const vacation = { ...INITIAL_LEAVE_REQUESTS[0], employeeId: 'emp_youssef_osama', startDate: date, endDate: date, status: 'approved' as const };
  const requests = [vacation, vacation, { ...vacation, employeeId: 'sys' }, { ...vacation, employeeId: 'former' },
    { ...vacation, employeeId: 'emp_soghayar', leaveType: 'wfh' as const }];
  const summary = executiveSummary(users, records, requests, zones, date);
  assert.deepEqual(summary.vacationers.map(user => user.id), ['emp_youssef_osama']);
  assert.equal(summary.overtime.totalMinutes, 60);
  assert.equal(summary.staff.length, INITIAL_USERS.length);
  for (const metric of ['inside','remote','unknown','outside'] as const) {
    const filtered = records.filter(record => record.date === date &&
      matchesDashboardEmployee(users.find(user => user.id === record.employeeId), metric) &&
      matchesDashboardMetric(record, zones, metric));
    assert.deepEqual(summary[metric], filtered);
    assert.equal(filtered.length, metric === 'unknown' ? 1 : 2);
  }
  assert.equal(executiveSummary(users, [], [], zones, date).overtime.totalMinutes, 0);
});

test('daily overtime sums rounded minutes per person, ignores duplicate ids and excludes other dates', () => {
  const date = '2026-12-28';
  const row = (id: string, employeeId: string, overtimeHours: number) =>
    ({ ...INITIAL_ATTENDANCE[0], date, id, employeeId, overtimeHours });
  const minute = row('m', 'emp_salama', 0.02);
  const records = [minute, minute, row('a', 'emp_salama', 1.03), row('b', 'emp_sherif', 1.5),
    row('z', 'emp_soghayar', 0), row('n', 'emp_soghayar', -1), row('bad', 'emp_soghayar', NaN),
    row('s', 'sys', 8), { ...minute, id: 'prev', date: '2026-12-27', overtimeHours: 12 }];
  const users = [...INITIAL_USERS, admin];
  const { overtime } = executiveSummary(users, records, [], [], date);
  assert.equal(formatOvertime(overtime.totalMinutes), '02:33');
  assert.deepEqual(overtime.rows.map(r => [r.employee.id, formatOvertime(r.minutes)]),
    [['emp_sherif', '01:30'], ['emp_salama', '01:03']]);
  assert.equal(dailyOvertime(users, records, '2026-12-27').totalMinutes, 720);
  assert.equal(formatOvertime(dailyOvertime(users, records, '2026-12-26').totalMinutes), '00:00');
  assert.equal(formatOvertime(25 * 60 + 4), '25:04');
});
