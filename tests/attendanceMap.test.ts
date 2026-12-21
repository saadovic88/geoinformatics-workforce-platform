import assert from 'node:assert/strict';
import test from 'node:test';
import type { AttendanceRecord } from '../src/types/index.ts';
import { attendancePosition, attendanceNewestFirst } from '../src/utils/attendanceMap.ts';

const record = (values: Partial<AttendanceRecord>) => ({ id: 'record', date: '2026-12-21', checkInTime: '09:00:00', ...values } as AttendanceRecord);
test('map uses the selected record check-in, with a validated later verification fallback', () => {
  const later = { latitude: 30.1, longitude: 31.2, capturedAt: '2026-12-21T10:00:00Z' };
  assert.deepEqual(attendancePosition(record({ checkInLatitude: 30, checkInLongitude: 31, locationVerification: later })), { latitude: 30, longitude: 31, later: false });
  assert.deepEqual(attendancePosition(record({ checkInLatitude: NaN, locationVerification: later })), { ...later, later: true });
});
test('missing, partial or invalid coordinates never become invented map pins', () => {
  for (const item of [{}, { checkInLatitude: 30 }, { checkInLatitude: 91, checkInLongitude: 31 }, { checkInLatitude: 30, checkInLongitude: Infinity }]) {
    assert.equal(attendancePosition(record(item)), null);
  }
  assert.deepEqual(attendancePosition(record({ checkInLatitude: 0, checkInLongitude: 0 })), { latitude: 0, longitude: 0, later: false });
});
test('attendance stays newest-day first, then latest clock-in, including legacy unpadded times', () => {
  const items = [record({ id: 'old', date: '2026-12-20', checkInTime: '17:00:00' }), record({ id: 'early', checkInTime: '9:00' }), record({ id: 'latest', checkInTime: '10:00:00' })];
  assert.deepEqual([...items].sort(attendanceNewestFirst).map(item => item.id), ['latest', 'early', 'old']);
  assert.equal(items[0].id, 'old');
});
