import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_TASKS, INITIAL_MONTHLY_KPIS } from '../src/data/seedData';
import { activityInPeriod, completedWorkDuration, loggedHours } from '../src/utils/taskAnalytics';
import { latestPublished, meanScore, publishedMonthlyScores } from '../src/utils/kpiSummary';

test('multiple independent published scores are averaged once per employee/month; no scores are invented', () => {
  const sample = { ...INITIAL_MONTHLY_KPIS[0], status: 'published' as const, evaluatorId: 'a', month: 9, totalScore: 84,
    publishedAt: '2026-09-10T00:12:00Z' };
  const records = [sample, { ...sample, evaluatorId: 'b', id: 'second', totalScore: 92 }, { ...sample, month: 8, totalScore: 55 },
    { ...sample, id: 'first', totalScore: 60, publishedAt: '2026-09-03T10:22:00Z' },
    { ...sample, month: 10, status: 'draft' as const }, { ...sample, month: 11, totalScore: Infinity }];
  assert.equal(publishedMonthlyScores(records).length, 2);
  const latest = latestPublished(records).get(sample.employeeId)!;
  assert.equal(latest.month, 9);
  assert.equal(latest.totalScore, 88);
  assert.equal(latest.reviews.length, 2);
  assert.equal(meanScore([]), undefined);
  assert.equal(meanScore([0,100]), 50);
});

test('task analytics use company dates for quarter boundaries and exclude archived work', () => {
  const task = { ...INITIAL_TASKS[0], status: 'completed' as const, lastStatusChangedAt: '2025-12-31T23:10:00Z' };
  assert.equal(activityInPeriod(task, 'all', '2026-Q1'), true);
  assert.equal(activityInPeriod(task, 'all', '2025-Q4'), false);
  assert.equal(activityInPeriod(task, 'all', '2025-Q1'), false);
  assert.equal(activityInPeriod(task, task.departmentId, '2026'), true);
  assert.equal(activityInPeriod({ ...task, archivedAt: '2026-11-21' }, 'all', 'all'), false);
  assert.equal(activityInPeriod({ ...task, status: 'cancelled' }, 'all', 'all'), false);
});

test('unlogged and unfinished tasks cannot become faster deliveries or fabricated hours', () => {
  const task = { ...INITIAL_TASKS[0], status: 'completed' as const, estimatedHours: 12, actualHours: 8 };
  const open = { ...task, status: 'in_progress' as const, actualHours: 1 };
  const unlogged = { ...task, actualHours: 0 };
  assert.equal(loggedHours(unlogged), 0);
  assert.equal(loggedHours(open), 1);
  assert.equal(completedWorkDuration([open, unlogged]), null);
  assert.deepEqual(completedWorkDuration([task, open, unlogged]), { actualDays: 1, estimatedDays: 1.5, varianceDays: -0.5 });
  assert.deepEqual(completedWorkDuration([{ ...task, estimatedHours: 0 }]), { actualDays: 1, estimatedDays: null, varianceDays: null });
});
