import assert from 'node:assert/strict';
import test from 'node:test';
import type { AttendanceRecord, MonthlyKPIRecord, Task, User } from '../src/types';
import { calculateQuarterlyPerformance, kpiDepartments, quarterlyExportRows, rawQuarterlyCSV } from '../src/utils/kpiQuarterlyExport';

const user = (id: string, changes: Partial<User> = {}) => ({
  id, email: id + '@example.test', employeeCode: id, nameEn: id, nameAr: id,
  status: 'active', roleId: 'gis_specialist', departmentId: 'gis', ...changes,
}) as User;

const review = (month: number, work = 30, changes: Partial<MonthlyKPIRecord> = {}) => ({
  id: 'record_' + month, employeeId: 'one', year: 2027, month, status: 'published',
  attendanceScore: { scoreOutOfWeight: 12 },
  workScore: { scoreOutOfWeight: work, managerNotes: 'Report checked' },
  behaviorScore: { scoreOutOfWeight: 20 },
  selfDevScore: { scoreOutOfWeight: 18 },
  totalScore: 50 + work, ...changes,
}) as MonthlyKPIRecord;

test('rankings weight each published month equally and preserve actual pillar scores', () => {
  const users = [
    user('one'), user('missing'), user('inactive', { status: 'inactive' }),
    user('admin', { roleId: 'sys_admin' }), user('ceo', { email: 'm.badawy@geoinformatics.com' }),
  ];
  const records = [
    review(3), review(2), review(1, 20),
    review(1, 40, { id: 'second-review', evaluatorId: 'another' }),
    review(3, 40, { status: 'draft' }),
    ...users.slice(1).flatMap(({ id }) => [1, 2, 3].map(m => review(m, 40, {
      employeeId: id, status: id === 'missing' && m === 3 ? 'submitted' : 'published',
    }))),
  ];
  const { items, stats } = calculateQuarterlyPerformance(users, records, 'Q1', 2027);
  assert.deepEqual(items.map(item => item.employee.id), ['one']);
  assert.equal(stats.eligibleEmployees, 2);
  assert.equal(stats.averageScore, 80);
  assert.deepEqual(items[0].monthlyScores.map(s => [s.month, s.score]), [[1, 80], [2, 80], [3, 80]]);
  assert.equal(items[0].attendanceAvg, 12);
  assert.equal(items[0].workAvg, 30);
  assert.equal(items[0].behaviorAvg, 20);
  assert.equal(items[0].selfDevAvg, 18);
  assert.equal(calculateQuarterlyPerformance(users, records, 'Q1', 2026).stats.averageScore, undefined);
  assert.equal(calculateQuarterlyPerformance(users, records, 'Q1', 2027, 'training').items.length, 0);
});

test('yearly downloads preview complete quarters and offer only published months for partial quarters', () => {
  const options = {
    users: [user('one')], year: 2027, quarter: 'ALL' as const,
    kpiRecords: [review(12), review(2), review(3), review(1), review(7, 40, { status: 'draft' }), review(6, 40, { year: 2026 })],
  };
  assert.deepEqual(quarterlyExportRows(options).map(row => row.quarter), ['Q1']);
  assert.deepEqual(quarterlyExportRows({ ...options, format: 'time_series' }).map(row => row.scores[0].month), [1, 2, 3, 12]);
  assert.equal(rawQuarterlyCSV({ ...options, quarter: 'Q4' }), '');
  const quarterly = rawQuarterlyCSV(options);
  assert.doesNotMatch(quarterly, /REVIEWED|520\.0|14\.5|Dual_Approver|Endorsement/);
  assert.match(quarterly, /"January",80,12,30,20,18/);
  assert.match(quarterly, /Report checked/);
});

test('department filters include shared employees without inflating company totals or ranks', () => {
  const users = [
    user('manager', { employeeCode: 'GEO-004', departmentId: 'administrative' }),
    user('shared', { departmentId: 'remote_sensing', reportingDepartments: ['remote_sensing', 'business'] }),
    user('rs', { departmentId: 'remote_sensing' }),
    user('former', { status: 'inactive', departmentId: 'technical' }),
  ];
  const kpiRecords = users.flatMap(({ id }, index) => [1, 2, 3].map(month =>
    review(month, 40 - index * 10, { employeeId: id, id: id + month })));
  const options = { users, kpiRecords, quarter: 'Q1' as const, year: 2027 };
  const business = { ...options, departmentFilter: 'business' };
  const company = calculateQuarterlyPerformance(users, kpiRecords, 'Q1', 2027);
  assert.equal(company.stats.totalEmployees, 3);
  assert.equal(company.stats.eligibleEmployees, 3);
  assert.equal(company.stats.averageScore, 80);
  assert.deepEqual(kpiDepartments(users).map(d => d.nameEn).sort(), ['Administration', 'Business Development', 'Executive Management', 'Remote Sensing']);
  for (const departmentFilter of ['administrative', 'executive']) {
    assert.deepEqual(quarterlyExportRows({ ...options, departmentFilter }).map(r => r.employee.id), ['manager']);
  }
  assert.deepEqual(kpiDepartments([users[1]]).map(d => d.id).sort(), ['business', 'remote_sensing']);
  assert.deepEqual(quarterlyExportRows(options).map(r => r.departmentRank), [1, 1, 2]);
  assert.deepEqual(quarterlyExportRows(business).map(r => [r.employee.id, r.departmentRank]), [['manager', 1], ['shared', 2]]);
  assert.deepEqual(quarterlyExportRows({ ...options, departmentFilter: 'remote_sensing' }).map(r => r.employee.id), ['shared', 'rs']);
  const monthly = rawQuarterlyCSV({ ...business, format: 'time_series' }).split('\r\n').slice(1);
  assert.equal(monthly.length, 6);
  assert.ok(monthly.every(line => line.includes('"business","Business Development"')));
  assert.ok(monthly.some(line => line.includes('Remote Sensing · Business Development')));
  assert.match(rawQuarterlyCSV({ ...business, isRtl: true }), /تطوير الأعمال/);
});

test('published monthly exports count only relevant work and never invent hours or quality scores', () => {
  const day = (date: string, status = 'present_inside') => ({
    employeeId: 'one', date, status, checkInTime: '09:00:00', checkOutTime: '18:00:00',
    netWorkedHours: 9, overtimeHours: 1, lateMinutes: 0,
  }) as AttendanceRecord;
  const task = { assigneeIds: ['one'], startDate: '2027-01-07', status: 'completed', completedAt: '2027-01-10', reviewScore: 77 } as Task;
  const csv = rawQuarterlyCSV({
    users: [user('one')], year: 2027, quarter: 'Q1', format: 'time_series',
    kpiRecords: [review(1), review(2)],
    attendanceRecords: [day('2027-01-02'), day('2027-01-03', 'absent'), day('2026-02-04')],
    tasks: [task, { ...task, startDate: '2026-01-07', completedAt: '2026-01-10' }, { ...task, status: 'cancelled' }],
  });
  const [header, first, second] = csv.split('\r\n').map(line => line.split(',').map(cell => cell.replaceAll('"', '')));
  assert.equal(first.length, header.length);
  assert.equal(first[header.indexOf('Tasks_Assigned')], '1');
  assert.equal(first[header.indexOf('Tasks_Completed')], '1');
  assert.equal(first[header.indexOf('Avg_Task_Review_Score')], '77');
  assert.equal(first[header.indexOf('Net_Hours_Logged')], '9.00');
  assert.equal(first[header.indexOf('Overtime_Hours_Logged')], '1.00');
  assert.equal(second[header.indexOf('Avg_Task_Review_Score')], '');
  assert.equal(second[header.indexOf('Net_Hours_Logged')], '0.00');
});

test('a task assigned in January and delivered in February Cairo time only counts once in each measure', () => {
  const task = {
    assigneeIds: ['one'], startDate: '2027-01-22', status: 'completed',
    completedAt: '2027-01-31T23:00:00Z', reviewScore: 66,
  } as Task;
  const csv = rawQuarterlyCSV({
    users: [user('one')], year: 2027, quarter: 'Q1', format: 'time_series',
    kpiRecords: [review(1), review(2)], tasks: [task],
  });
  const [header, first, second] = csv.split('\r\n').map(line => line.split(',').map(cell => cell.replaceAll('"', '')));
  for (const [field, january, february] of [
    ['Tasks_Assigned', '1', '0'], ['Tasks_Completed', '0', '1'], ['Avg_Task_Review_Score', '', '66'],
  ]) {
    assert.equal(first[header.indexOf(field)], january);
    assert.equal(second[header.indexOf(field)], february);
  }
});
