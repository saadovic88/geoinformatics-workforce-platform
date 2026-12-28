import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_USERS, INITIAL_TASKS } from '../src/data/seedData';
import { departmentName, departmentNames, employeeDepartments, memberOf, reportingDirectory, taskDepartment, deliveryDepartment } from '../src/utils/departments';
import { completedWorkHours, departmentWorkload } from '../src/utils/taskAnalytics';
import { executiveSummary } from '../src/utils/executiveSummary';
import type { DepartmentId, Task, User } from '../src/types';

const users = INITIAL_USERS;
const employee = (code: number) => users.find(user => user.employeeCode === 'GEO-' + String(code).padStart(3, '0'))!;
const codes = (key: string) => users.filter(user => memberOf(user, key)).map(user => user.employeeCode).sort();
const assignment = (creator: number, targets: number[], actualHours = 0): Task => ({
  ...INITIAL_TASKS[0], id: creator + '-' + targets.join('-'), status: 'completed', archivedAt: undefined,
  creatorId: employee(creator).id, departmentId: employee(creator).departmentId,
  assigneeIds: targets.map(id => employee(id).id), actualHours, estimatedHours: 8,
});

test('shared Business and RS teams never duplicate company headcount or change base profiles', () => {
  assert.deepEqual(codes('business'), ['GEO-004','GEO-008','GEO-009','GEO-010']);
  assert.deepEqual(codes('remote_sensing'), ['GEO-008','GEO-009','GEO-010','GEO-011']);
  assert.deepEqual(codes('administration'), ['GEO-004','GEO-017']);
  assert.equal(codes('executive').filter(code => code === 'GEO-004').length, 1);
  assert.deepEqual(employeeDepartments({ ...employee(4), reportingDepartments: ['business'] }),
    ['business', 'administrative', 'executive']);
  assert.equal(codes('gis').length, 7);
  assert.equal(employee(4).departmentId, 'administrative');
  assert.equal(departmentNames(employee(8), false), 'Remote Sensing · Business Development');
  assert.equal(departmentName('business', true), 'تطوير الأعمال');
  const team = [4, 8, 9, 10, 11, 17].map(employee);
  const summary = executiveSummary(team, [], [], [], '2026-12-28');
  assert.equal(summary.staff.length, 6);
  assert.equal(summary.expected.length, 6);
  assert.deepEqual(employeeDepartments({ ...employee(8), roleId: 'sys_admin' } as User), []);
});

test('server memberships take precedence, keep primary first and normalize administrative alias', () => {
  const roster = reportingDirectory([
    { employee_id: 'one', department_key: 'business', is_primary: false },
    { employee_id: 'one', department_key: 'remote_sensing', is_primary: true },
    { employee_id: 'one', department_key: 'business', is_primary: false },
    { employee_id: 'two', department_key: 'administration', is_primary: true },
  ]);
  assert.deepEqual(roster.get('one'), ['remote_sensing', 'business']);
  assert.deepEqual(roster.get('two'), ['administrative']);
  assert.equal(memberOf({ ...employee(8), reportingDepartments: ['remote_sensing'] }, 'business'), false);
});

test('one task belongs to one delivery team, including legacy tasks and shared recipients', () => {
  for (const [creator, recipients, expected] of [
    [4, [8, 9, 10], 'business'], [4, [17], 'administrative'], [5, [9, 10], 'remote_sensing'],
    [8, [10], 'remote_sensing'], [5, [6], 'gis'], [4, [5], 'executive'],
  ] as [number, number[], DepartmentId][]) {
    assert.equal(taskDepartment(assignment(creator, recipients), users), expected);
    assert.equal(deliveryDepartment(employee(creator), recipients.map(employee)), expected);
  }
  const old = assignment(4, [8]);
  assert.equal(taskDepartment(old, [employee(4)]), 'administrative');
  assert.equal(taskDepartment({...old, departmentSource: 'delivery'}, users), 'administrative');
  assert.equal(taskDepartment({...old, departmentId: 'gis'}, users), 'gis');
  assert.equal(old.departmentId, 'administrative');
});

test('zero logged hours never reuse estimates, and department task totals are not inflated', () => {
  const tasks = [assignment(4,[8]), assignment(4,[9]), assignment(4,[10]), assignment(4,[8,9]),
    assignment(4,[8,10]), assignment(4,[9,10]), assignment(8,[10]), assignment(5,[6]), assignment(4,[5])];
  const { totalHours, rows } = departmentWorkload(tasks.map(t => ({ ...t, departmentId: taskDepartment(t, users) })));
  assert.equal(totalHours, 0);
  assert.ok(rows.every(row => row.percent === 0));
  assert.equal(rows.reduce((n, row) => n + row.taskCount, 0), 9);
  assert.equal(rows.find(row => row.id === 'business')?.countPercent, 66.7);
  assert.equal(rows.reduce((n, row) => n + Math.round(row.countPercent * 10), 0), 1000);
  assert.equal(completedWorkHours(tasks), null);
});

test('logged shares use the same denominator, exclude archived tasks and handle uneven rounding', () => {
  const tasks = [assignment(4,[8],83), assignment(5,[6],16), assignment(8,[10],8)];
  const result = departmentWorkload([...tasks, {...tasks[0], id:'hidden', archivedAt:'2026-11-04'}]);
  assert.equal(result.totalHours, 107);
  assert.deepEqual(result.rows.map(row => row.percent), [77.6, 14.9, 7.5]);
  assert.deepEqual(result.rows.map(row => row.countPercent), [33.4, 33.3, 33.3]);
  assert.deepEqual(completedWorkHours([assignment(4,[8],5), assignment(4,[9],0), assignment(4,[10],7)]),
    { count: 2, actualHours: 6, estimatedHours: 8, varianceHours: -2 });
});
