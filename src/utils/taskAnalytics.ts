import type { DepartmentId, Task } from '../types';
import { isTaskArchived, toCompanyCalendarDate } from './taskWorkflow';

export function taskActivityDate(task: Task) {
  return toCompanyCalendarDate(task.lastStatusChangedAt || task.completedAt || task.startDate || task.dueDate);
}

export function activityInPeriod(task: Task, department: string, period: string) {
  if (isTaskArchived(task) || (department !== 'all' && task.departmentId !== department)) return false;
  if (period === 'all') return true;
  const date = taskActivityDate(task);
  if (!date) return false;
  const year = date.slice(0, 4);
  const quarter = Math.ceil(Number(date.slice(5, 7)) / 3);
  return period === year || period === year + '-Q' + quarter;
}

export function loggedHours(task: Task) {
  return Number.isFinite(task.actualHours) && task.actualHours > 0 ? task.actualHours : 0;
}

// Allocate tenths of a percent by largest remainder so displayed shares
// total exactly 100.0, without giving unlogged work any invented hours.
function percentageShares(values: number[]) {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return values.map(() => 0);
  const tenths = values.map(value => value / total * 1000);
  const portions = tenths.map(Math.floor);
  const remaining = 1000 - portions.reduce((sum, value) => sum + value, 0);
  const order = tenths.map((value, index) => ({ index, fraction: value - portions[index] }))
    .sort((a, b) => b.fraction - a.fraction);
  for (const { index } of order.slice(0, remaining)) portions[index]++;
  return portions.map(value => value / 10);
}

export function departmentWorkload(tasks: Task[]) {
  const totals = new Map<DepartmentId, {id: DepartmentId; taskCount: number; hours: number}>();
  for (const task of tasks) {
    if (isTaskArchived(task)) continue;
    const id = task.departmentId;
    const row = totals.get(id) ?? { id, taskCount: 0, hours: 0 };
    row.taskCount++;
    row.hours += loggedHours(task);
    totals.set(id, row);
  }
  const departments = [...totals.values()].map(row => ({ ...row, hours: Number(row.hours.toFixed(2)) }));
  const hours = percentageShares(departments.map(row => row.hours));
  const counts = percentageShares(departments.map(row => row.taskCount));
  return {
    totalHours: Number(departments.reduce((sum, row) => sum + row.hours, 0).toFixed(2)),
    rows: departments.map((row, i) => ({ ...row, percent: hours[i], countPercent: counts[i] })),
  };
}

// Unlogged tasks have actualHours=0. Only compare like-for-like completed work.
function averageCompletedWork(tasks: Task[]) {
  const completed = tasks.filter(task => task.status === 'completed' && loggedHours(task) > 0);
  if (!completed.length) return null;
  const actual = completed.reduce((sum, task) => sum + task.actualHours, 0) / completed.length;
  const hasEstimates = completed.every(task => Number.isFinite(task.estimatedHours) && task.estimatedHours > 0);
  const estimate = hasEstimates ? completed.reduce((sum, task) => sum + task.estimatedHours, 0) / completed.length : null;
  return { count: completed.length, actual, estimate };
}

export function completedWorkHours(tasks: Task[]) {
  const stats = averageCompletedWork(tasks);
  if (!stats) return null;
  const { actual, estimate, count } = stats;
  return {
    count, actualHours: Number(actual.toFixed(2)),
    estimatedHours: estimate === null ? null : Number(estimate.toFixed(2)),
    varianceHours: estimate === null ? null : Number((actual - estimate).toFixed(2)),
  };
}

export function completedWorkDuration(tasks: Task[]) {
  const stats = averageCompletedWork(tasks);
  if (!stats) return null;
  const actual = stats.actual / 8;
  const estimate = stats.estimate === null ? null : stats.estimate / 8;
  return {
    actualDays: Number(actual.toFixed(2)),
    estimatedDays: estimate === null ? null : Number(estimate.toFixed(2)),
    varianceDays: estimate === null ? null : Number((actual - estimate).toFixed(2)),
  };
}
