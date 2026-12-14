import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PERMISSION_MATRIX, INITIAL_USERS } from '../src/data/seedData.ts';
import { calculateHaversineDistanceMeters, evaluateGeofence } from '../src/utils/geoUtils.ts';
import { canSubmitOwnLeave, getLeaveApprovers, isLeaveExempt, isLeaveObserver } from '../src/utils/leavePolicy.ts';

const userByEmail = (email: string) => {
  const user = INITIAL_USERS.find((candidate) => candidate.email === email);
  assert.ok(user, `Missing seeded user ${email}`);
  return user;
};

test('geofence distance and boundary decisions are deterministic', () => {
  assert.equal(calculateHaversineDistanceMeters(30.0351022, 31.2175823, 30.0351022, 31.2175823), 0);
  const zone = { id: 'hq', nameEn: 'HQ', nameAr: 'المقر', latitude: 30.0351022, longitude: 31.2175823, radiusMeters: 500, isActive: true, isPrimary: true };
  assert.equal(evaluateGeofence(30.0351022, 31.2175823, [zone]).isInside, true);
  assert.equal(evaluateGeofence(30.1444, 31.3357, [zone]).isInside, false);
  assert.equal(evaluateGeofence(30.0444, 31.2357, [{ ...zone, isActive: false }]).isInside, false);
});

test('only the CEO is leave-exempt under the approved authority plan', () => {
  const ceo = userByEmail('m.badawy@geoinformatics.com');
  const amr = userByEmail('amr.soghayar@geoinformatics.com');
  assert.equal(isLeaveExempt(ceo), true);
  assert.equal(canSubmitOwnLeave(ceo), false);
  assert.equal(isLeaveExempt(amr), false);
  assert.equal(canSubmitOwnLeave(amr), true);
});

test('Mohamed Omar is monitoring-only and never enters approval chains', () => {
  const user = userByEmail('m.omar@geoinformatics.com');
  assert.equal(isLeaveObserver(user), true);
  assert.equal(canSubmitOwnLeave(user), false);
  assert.deepEqual(getLeaveApprovers(user, INITIAL_USERS), []);
});

test('Business and Administration leave remains unavailable until a route is approved', () => {
  const adel = userByEmail('adel.ahmed@geoinformatics.com');
  assert.equal(canSubmitOwnLeave(adel), false);
  assert.deepEqual(getLeaveApprovers(adel, INITIAL_USERS), []);
});

test('GIS leave follows the approved Badr and Amr route', () => {
  const requester = INITIAL_USERS.find((user) => user.departmentId === 'gis' && user.roleId === 'gis_specialist');
  assert.ok(requester);
  const approvers = getLeaveApprovers(requester, INITIAL_USERS);
  assert.deepEqual(new Set(approvers.map((user) => user.roleId)), new Set(['admin_manager', 'tech_manager']));
  assert.equal(approvers.some((user) => user.roleId === 'co_founder'), false);
});

test('Badr and Amr leave require each other and the CEO', () => {
  const emails = (requester: string) => new Set(getLeaveApprovers(userByEmail(requester), INITIAL_USERS).map((user) => user.email));
  assert.deepEqual(emails('badr.ibrahim@geoinformatics.com'), new Set(['amr.soghayar@geoinformatics.com', 'm.badawy@geoinformatics.com']));
  assert.deepEqual(emails('amr.soghayar@geoinformatics.com'), new Set(['badr.ibrahim@geoinformatics.com', 'm.badawy@geoinformatics.com']));
});

test('monitoring-only co-founders have no task mutation rights', () => {
  assert.equal(DEFAULT_PERMISSION_MATRIX.co_founder.tasks.view, false);
  assert.equal(DEFAULT_PERMISSION_MATRIX.co_founder.tasks.create, false);
  assert.equal(DEFAULT_PERMISSION_MATRIX.co_founder.tasks.edit, false);
  assert.equal(DEFAULT_PERMISSION_MATRIX.co_founder.tasks.approve, false);
  assert.equal(DEFAULT_PERMISSION_MATRIX.co_founder.tasks.manage, false);
});
