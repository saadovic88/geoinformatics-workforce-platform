import type { MonthlyKPIRecord } from '../types';

export function meanScore(values: number[]) {
  return values.length ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(1)) : undefined;
}

function publishedTime(record: MonthlyKPIRecord) {
  return Date.parse(record.publishedAt || '') || 0;
}

/** Count each evaluator once, even if older imports used different document IDs. */
export function publishedMonthlyScores(records: MonthlyKPIRecord[]) {
  const groups = new Map<string, Map<string, MonthlyKPIRecord>>();
  for (const record of records) {
    if (record.status !== 'published' || !record.employeeId ||
      !Number.isInteger(record.year) || !Number.isInteger(record.month) || record.month < 1 || record.month > 12 ||
      !Number.isFinite(record.totalScore) || record.totalScore < 0 || record.totalScore > 100 ||
      ![record.attendanceScore, record.workScore, record.behaviorScore, record.selfDevScore].every(
        (pillar, index) => Number.isFinite(pillar?.scoreOutOfWeight) && pillar.scoreOutOfWeight >= 0 &&
          pillar.scoreOutOfWeight <= (index === 1 ? 40 : 20))) continue;
    const key = [record.employeeId, record.year, record.month].join('/');
    const group = groups.get(key) ?? new Map<string, MonthlyKPIRecord>();
    const evaluator = record.evaluatorId || record.reviewedBy || record.id;
    const previous = group.get(evaluator);
    if (!previous || publishedTime(previous) < publishedTime(record) ||
        (publishedTime(previous) === publishedTime(record) && previous.id < record.id)) group.set(evaluator, record);
    groups.set(key, group);
  }
  return [...groups.values()].map(group => {
    const reviews = [...group.values()].sort((a, b) => publishedTime(b) - publishedTime(a) || b.id.localeCompare(a.id));
    const { id, employeeId, year, month } = reviews[0];
    return {
      id, employeeId, year, month, reviews,
      totalScore: meanScore(reviews.map(review => review.totalScore))!,
      attendance: meanScore(reviews.map(review => review.attendanceScore.scoreOutOfWeight))!,
      work: meanScore(reviews.map(review => review.workScore.scoreOutOfWeight))!,
      behavior: meanScore(reviews.map(review => review.behaviorScore.scoreOutOfWeight))!,
      selfDev: meanScore(reviews.map(review => review.selfDevScore.scoreOutOfWeight))!,
    };
  });
}

export function latestPublished(records: MonthlyKPIRecord[]) {
  const latest = new Map<string, ReturnType<typeof publishedMonthlyScores>[number]>();
  for (const score of publishedMonthlyScores(records)) {
    const previous = latest.get(score.employeeId);
    if (!previous || score.year > previous.year || (score.year === previous.year && score.month > previous.month)) {
      latest.set(score.employeeId, score);
    }
  }
  return latest;
}
