import assert from 'node:assert/strict';
import test from 'node:test';
import { displayedAttendanceStatus, isAttendanceLocationUnknown } from '../src/utils/geoUtils.ts';
import type { AttendanceRecord, GeofenceZone } from '../src/types/index.ts';

const zone: GeofenceZone = { id: 'hq', nameEn: 'HQ', nameAr: 'المقر', latitude: 30, longitude: 31, radiusMeters: 300, isActive: true, isPrimary: true };
const record = { status: 'outside_review', reviewStatus: 'pending', checkInLatitude: 30, checkInLongitude: 31 } as AttendanceRecord;

test('attendance display uses the current geofence only when coordinates are known', () => {
  assert.equal(displayedAttendanceStatus(record, [zone]), 'present_inside');
  assert.equal(displayedAttendanceStatus({ ...record, status: 'present_inside', checkInLatitude: 30.004 }, [zone]), 'outside_review');
  assert.equal(displayedAttendanceStatus({ ...record, checkInLatitude: undefined }, [zone]), 'outside_review');
  assert.equal(displayedAttendanceStatus(record, []), 'outside_review');
});

test('attendance display preserves an explicit review decision', () => {
  assert.equal(displayedAttendanceStatus({ ...record, status: 'absent', reviewStatus: 'rejected' }, [zone]), 'absent');
  assert.equal(displayedAttendanceStatus({ ...record, status: 'outside_exception', reviewStatus: 'approved' }, [zone]), 'outside_exception');
});

test('missing location remains unverified instead of being labelled outside', () => {
  assert.equal(isAttendanceLocationUnknown({ ...record, checkInLatitude: undefined, checkInLongitude: undefined }), true);
  assert.equal(isAttendanceLocationUnknown(record), false);
  assert.equal(isAttendanceLocationUnknown({ ...record, status: 'absent', reviewStatus: 'rejected', checkInLatitude: undefined }), false);
});
