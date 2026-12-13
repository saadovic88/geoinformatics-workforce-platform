import assert from 'node:assert/strict';
import test from 'node:test';
import { getCurrentCoordinates } from '../src/utils/geoUtils.ts';

test('startup and attendance share the same device location request', async () => {
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let calls = 0;
  let complete: ((position: GeolocationPosition) => void) | undefined;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { geolocation: {
    getCurrentPosition: (success: (position: GeolocationPosition) => void) => { calls++; complete = success; },
  } } });
  try {
    const startup = getCurrentCoordinates();
    const attendance = getCurrentCoordinates();
    assert.equal(calls, 1);
    complete!({ coords: { latitude: 30, longitude: 31 } } as GeolocationPosition);
    assert.deepEqual(await startup, { latitude: 30, longitude: 31 });
    assert.deepEqual(await attendance, { latitude: 30, longitude: 31 });
  } finally {
    if (oldNavigator) Object.defineProperty(globalThis, 'navigator', oldNavigator);
    else Reflect.deleteProperty(globalThis, 'navigator');
  }
});
