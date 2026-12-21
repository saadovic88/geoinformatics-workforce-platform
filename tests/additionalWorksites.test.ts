import test from 'node:test';
import assert from 'node:assert/strict';
import sites from '../src/data/additionalWorksites.json';
import { evaluateGeofence } from '../src/utils/geoUtils';

test('five additional workplace geofences accept their centers and reject points beyond 500m', () => {
  assert.equal(sites.length, 5);
  assert.equal(new Set(sites.map(site => site.id)).size, 5);
  for (const site of sites) {
    assert.equal(site.isPrimary, false);
    assert.equal(site.radiusMeters, 500);
    assert.equal(evaluateGeofence(site.latitude, site.longitude, sites).isInside, true);
    assert.equal(evaluateGeofence(site.latitude + 0.0035, site.longitude, [site]).isInside, true);
    assert.equal(evaluateGeofence(site.latitude + 0.006, site.longitude, [site]).isInside, false);
    assert.equal(evaluateGeofence(site.latitude, site.longitude, [{ ...site, isActive: false }]).isInside, false);
  }
});
