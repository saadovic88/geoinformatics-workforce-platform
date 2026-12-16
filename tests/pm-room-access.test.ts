import assert from 'node:assert/strict';
import test from 'node:test';
import { canAccessPM } from '../src/utils/pmAccess.ts';

test('PM navigation is limited to the six agreed accounts and dedicated admin', () => {
  for (const email of ['m.badawy', 'amr.soghayar', 'badr.ibrahim', 'ahmed.salah', 'sherif.younes', 'saad.barghouth']) {
    assert.equal(canAccessPM(`${email}@geoinformatics.com`), true);
  }
  assert.equal(canAccessPM('platform.admin@geoinformatics.invalid'), true);
  assert.equal(canAccessPM('m.omar@geoinformatics.com'), false);
  assert.equal(canAccessPM(undefined), false);
});
