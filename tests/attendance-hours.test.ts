import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateAttendanceHours } from '../src/utils/attendanceHours.ts';

test('grace period credits eight hours without subtracting a break', () => {
  assert.deepEqual(calculateAttendanceHours(450, 570, 1020), { breakDurationMinutes: 0, netWorkedHours: 8, regularHours: 8, overtimeHours: 0 });
  assert.deepEqual(calculateAttendanceHours(510, 570, 1080), { breakDurationMinutes: 0, netWorkedHours: 9, regularHours: 8, overtimeHours: 1 });
});
test('after grace or leaving early counts actual time without a break', () => {
  assert.deepEqual(calculateAttendanceHours(449, 571, 1020), { breakDurationMinutes: 0, netWorkedHours: 7.48, regularHours: 7.48, overtimeHours: 0 });
  assert.deepEqual(calculateAttendanceHours(420, 540, 960), { breakDurationMinutes: 0, netWorkedHours: 7, regularHours: 7, overtimeHours: 0 });
});
