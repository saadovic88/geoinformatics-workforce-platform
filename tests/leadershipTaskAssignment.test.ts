import assert from 'node:assert/strict';
import test from 'node:test';
import { isLeadershipTaskPeer } from '../src/utils/leadershipTaskAssignment';

test('only Badr and Amr may use the mutual task peer exception', () => {
  const badr = 'badr.ibrahim@geoinformatics.com', amr = 'amr.soghayar@geoinformatics.com';
  assert.equal(isLeadershipTaskPeer(badr, amr), true);
  assert.equal(isLeadershipTaskPeer(amr.toUpperCase(), badr), true);
  for (const [actor, target] of [[badr, badr], [amr, amr], ['employee@geoinformatics.com', amr], [badr, 'm.badawy@geoinformatics.com'], ['sherif.younes@geoinformatics.com', badr]]) {
    assert.equal(isLeadershipTaskPeer(actor, target), false);
  }
});
