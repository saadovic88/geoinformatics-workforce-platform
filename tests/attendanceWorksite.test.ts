import test from 'node:test';
import assert from 'node:assert/strict';
import type { AttendanceRecord, GeofenceZone } from '../src/types';
import sites from '../src/data/additionalWorksites.json';
import { attendanceWorksite, attendanceWorksiteLabel, matchesAttendanceWorksiteFilter } from '../src/utils/attendanceWorksite';

const hq: GeofenceZone = { id: 'hq', nameAr: 'المقر الرئيسي', nameEn: 'HQ', latitude: 30.0351, longitude: 31.2175, radiusMeters: 400, isActive: true, isPrimary: true };
const record = (latitude?: number, longitude?: number) => ({ id: 'a', date: '2026-12-21', employeeId: 'person', checkInLatitude: latitude, checkInLongitude: longitude, status: 'present_inside' } as AttendanceRecord);

test('every registered site resolves independently, rather than falling back to headquarters', () => {
  for (const site of [hq, ...sites]) {
    const result = attendanceWorksite(record(site.latitude, site.longitude), [hq, ...sites]);
    assert.equal(result.zone?.id, site.id);
    assert.equal(result.distanceMeters, 0);
    assert.equal(result.source, 'check_in');
  }
});

test('unavailable coordinates and legacy distance never manufacture a worksite name', () => {
  for (const input of [record(), record(NaN, 31), record(100, 31), { ...record(), distanceMeters: 20 }]) {
    assert.equal(attendanceWorksite(input, [hq]).state, 'unknown');
    assert.equal(attendanceWorksiteLabel(input, [hq]), 'الموقع غير متاح');
  }
  assert.equal(attendanceWorksite(record(29, 33), [hq]).state, 'outside');
  assert.equal(attendanceWorksite(record(hq.latitude, hq.longitude), [{ ...hq, isActive: false }]).zone, undefined);
});

test('check-in evidence takes precedence and later verification is explicitly distinguished', () => {
  const later = { latitude: sites[0].latitude, longitude: sites[0].longitude, capturedAt: '2026-12-21T12:00:00Z' };
  assert.equal(attendanceWorksite({ ...record(hq.latitude, hq.longitude), locationVerification: later }, [hq, ...sites]).zone?.id, hq.id);
  const missing = { ...record(), locationVerification: later };
  assert.equal(attendanceWorksite(missing, sites).source, 'later_verification');
  assert.match(attendanceWorksiteLabel(missing, sites), /^تحقق لاحق:/);
  assert.match(attendanceWorksiteLabel({ ...record(), locationVerification: { ...later, latitude: 29, longitude: 33 } }, sites), /^تحقق لاحق:/);
  assert.equal(attendanceWorksite({ ...record(), locationVerification: { ...later, latitude: NaN } }, sites).state, 'unknown');
});

test('overlapping radii select a containing site even when the nearest small zone does not contain the point', () => {
  const small = { ...hq, id: 'small', radiusMeters: 100 };
  const large = { ...hq, id: 'large', latitude: hq.latitude + 0.006, radiusMeters: 600 };
  const result = attendanceWorksite(record(hq.latitude + 0.002, hq.longitude), [small, large]);
  assert.equal(result.zone?.id, 'large');
  assert.equal(result.nearestZone?.id, 'small');
});

test('remote approval does not fabricate a physical office location', () => {
  const remote = { ...record(), status: 'remote_approved' as const };
  assert.match(attendanceWorksiteLabel(remote, [hq]), /الموقع غير متاح/);
  assert.equal(attendanceWorksite(remote, [hq]).zone, undefined);
});

test('worksite filters isolate all six sites and keep outside and unavailable records separate', () => {
  const zones = [hq, ...sites];
  const records = zones.map(zone => record(zone.latitude, zone.longitude));
  records.push(record(29, 33), { ...record(), distanceMeters: 20 });
  for (const [index, zone] of zones.entries()) {
    assert.deepEqual(records.filter(item => matchesAttendanceWorksiteFilter(item, zones, `site:${zone.id}`)), [records[index]]);
  }
  assert.deepEqual(records.filter(item => matchesAttendanceWorksiteFilter(item, zones, 'outside')), [records[6]]);
  assert.deepEqual(records.filter(item => matchesAttendanceWorksiteFilter(item, zones, 'unknown')), [records[7]]);
  assert.equal(records.filter(item => matchesAttendanceWorksiteFilter(item, zones, 'all')).length, 8);
  assert.equal(matchesAttendanceWorksiteFilter(records[0], zones, 'site:removed-site'), false);
  assert.equal(matchesAttendanceWorksiteFilter(records[0], [{ ...hq, isActive: false }], 'site:hq'), false);
});

test('filter matches the displayed saved site, including later verification without replacing check-in', () => {
  const later = { latitude: sites[0].latitude, longitude: sites[0].longitude, capturedAt: '2026-12-21T12:00:00Z' };
  const zones = [hq, ...sites];
  const original = { ...record(hq.latitude, hq.longitude), locationVerification: later };
  assert.equal(matchesAttendanceWorksiteFilter(original, zones, 'site:hq'), true);
  assert.equal(matchesAttendanceWorksiteFilter(original, zones, `site:${sites[0].id}`), false);
  const verifiedLater = { ...record(), locationVerification: later };
  assert.equal(matchesAttendanceWorksiteFilter(verifiedLater, zones, `site:${sites[0].id}`), true);
  assert.match(attendanceWorksiteLabel(verifiedLater, zones), /^تحقق لاحق:/);
});
