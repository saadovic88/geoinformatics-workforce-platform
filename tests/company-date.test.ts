import assert from 'node:assert/strict';
import test from 'node:test';
import { addCompanyDays, companyDate, companyDateTimeToEpoch, isCompanyDate, isCompanyDateRange } from '../src/utils/companyDate.ts';

test('company calendar emits a stable Cairo YYYY-MM-DD value', () => {
  assert.equal(companyDate(new Date('2026-10-27T22:30:00.000Z')), '2026-10-28');
  assert.equal(companyDate(new Date('2026-10-27T20:30:00.000Z')), '2026-10-27');
});

test('Cairo attendance wall time is independent of the device timezone', () => {
  assert.equal(companyDateTimeToEpoch('2026-12-14', '09:30:00'), Date.parse('2026-12-14T07:30:00Z'));
  assert.equal(companyDateTimeToEpoch('2026-07-14', '09:30:00'), Date.parse('2026-07-14T06:30:00Z'));
  assert.equal(Number.isNaN(companyDateTimeToEpoch('2026-12-14', '25:30')), true);
});

test('company date validation rejects invalid and reversed calendar ranges', () => {
  assert.equal(isCompanyDate('2026-02-29'), false);
  assert.equal(isCompanyDate('2028-02-29'), true);
  assert.equal(isCompanyDateRange('2026-10-28', '2026-10-27'), false);
  assert.equal(isCompanyDateRange('2026-10-28', '2026-10-28'), true);
  assert.equal(addCompanyDays('2026-10-28', 7), '2026-11-04');
});
