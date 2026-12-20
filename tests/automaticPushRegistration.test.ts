import assert from 'node:assert/strict';
import test from 'node:test';
import { automaticPushRegistration } from '../src/lib/automaticPushRegistration.ts';

const flush = () => new Promise<void>(resolve => setImmediate(resolve));
function harness(initial: NotificationPermission | 'unsupported', results = [true]) {
  let permission = initial;
  const calls: boolean[] = [];
  const timers: { callback: () => void; delay: number; cancelled: boolean }[] = [];
  const controller = automaticPushRegistration({
    permission: () => permission,
    enable: async ask => { calls.push(ask); return { ok: results.shift() ?? true }; },
    later: (callback, delay) => { const timer = { callback, delay, cancelled: false }; timers.push(timer); return () => { timer.cancelled = true; }; },
  });
  return { controller, calls, timers, setPermission: (next: typeof permission) => { permission = next; } };
}

test('a previously approved device registers on login without a permission prompt', async () => {
  const h = harness('granted');
  assert.deepEqual(h.calls, [false]);
  h.controller.interact();
  await flush();
  h.controller.interact();
  assert.equal(h.calls.length, 1);
  h.controller.resume();
  assert.deepEqual(h.calls, [false, false]);
  h.controller.stop();
});

test('first permission request runs immediately inside a gesture, never on mount or focus', async () => {
  const h = harness('default', [false]);
  h.controller.resume();
  assert.equal(h.calls.length, 0);
  h.controller.interact();
  assert.deepEqual(h.calls, [true]);
  await flush();
  h.controller.interact(); h.controller.resume();
  assert.equal(h.calls.length, 1, 'dismissing the prompt must not cause repeated prompts');
  assert.equal(h.timers.length, 0);
  h.controller.stop();
});

test('blocked and unsupported devices are left alone', () => {
  for (const permission of ['denied', 'unsupported'] as const) {
    const h = harness(permission);
    h.controller.interact(); h.controller.resume();
    assert.equal(h.calls.length, 0);
    h.controller.stop();
  }
});

test('temporary failures retry approved devices and stop after three retries', async () => {
  const h = harness('granted', [false, false, false, false]);
  await flush();
  for (let i = 0; i < 3; i++) { h.timers[i].callback(); await flush(); }
  assert.deepEqual(h.timers.map(t => t.delay), [10000, 30000, 60000]);
  assert.equal(h.calls.length, 4);
  h.controller.resume();
  await flush();
  assert.equal(h.calls.length, 5, 'network recovery can retry after the retry budget');
  h.controller.stop();
});

test('logging out or changing account cancels the previous account retry', async () => {
  const old = harness('granted', [false]);
  await flush();
  old.controller.stop();
  assert.equal(old.timers[0].cancelled, true);
  old.timers[0].callback(); old.controller.interact(); old.controller.resume();
  assert.equal(old.calls.length, 1);
  const next = harness('granted');
  assert.deepEqual(next.calls, [false]);
  next.controller.stop();
});

test('permission enabled later in browser settings registers on return', async () => {
  const h = harness('denied');
  h.setPermission('granted'); h.controller.resume();
  await flush();
  assert.deepEqual(h.calls, [false]);
  h.controller.stop();
});
