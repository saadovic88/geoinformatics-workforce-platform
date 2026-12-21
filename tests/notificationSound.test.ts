import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotificationSound } from '../src/lib/notificationSound.ts';
import { newestFirst } from '../src/utils/newestFirst.ts';

const flush = () => new Promise<void>(resolve => setImmediate(resolve));
function audio() {
  let starts = 0, resumes = 0, allow = true;
  const node = () => ({ connect: () => ({ connect: () => {} }), disconnect: () => {}, start: () => { starts++; }, stop: () => {}, frequency: { setValueAtTime: () => {} }, gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} } });
  const context = {
    state: 'suspended', currentTime: 1, sampleRate: 48000, destination: {},
    resume: async () => { resumes++; if (allow) context.state = 'running'; else throw new Error('Gesture required'); },
    close: async () => { context.state = 'closed'; },
    createBuffer: () => ({}), createBufferSource: node, createOscillator: node, createGain: node,
  };
  return { context, sound: createNotificationSound(() => context as unknown as AudioContext), starts: () => starts, resumes: () => resumes, allow: (value: boolean) => { allow = value; } };
}

test('a notification chime recovers after mobile audio is suspended again', async () => {
  const a = audio();
  await a.sound.unlock();
  a.sound.notify();
  const first = a.starts();
  assert.ok(first >= 6);
  a.context.state = 'interrupted'; a.context.currentTime += 3;
  a.sound.notify(); await flush();
  assert.equal(a.resumes(), 2);
  assert.ok(a.starts() >= first + 6);
  a.sound.dispose();
});

test('a blocked cue waits for a gesture, combines bursts, and respects cancellation', async () => {
  const a = audio(); a.allow(false);
  a.sound.notify(); await flush();
  assert.equal(a.context.state, 'suspended');
  a.allow(true); await a.sound.unlock();
  const played = a.starts();
  a.sound.notify(); a.sound.notify();
  assert.equal(a.starts(), played, 'bursts should produce one chime');
  a.context.currentTime += 3; a.context.state = 'suspended'; a.allow(false);
  a.sound.notify(); await flush(); a.sound.cancel();
  a.allow(true); const beforeUnlock = a.starts(); await a.sound.unlock();
  assert.equal(a.starts(), beforeUnlock + 1, 'only the silent Safari warm-up should run');
  a.sound.dispose(); const disposed = a.starts(); a.sound.notify(); await a.sound.unlock();
  assert.equal(a.starts(), disposed);
});

test('creation order handles timezones and missing dates without mutating shared data', () => {
  const items = [{ id: 'old', createdAt: '2026-12-20T17:00:00+02:00' }, { id: 'missing' }, { id: 'new', createdAt: '2026-12-20T16:30:00Z' }];
  assert.deepEqual([...items].sort(newestFirst).map(item => item.id), ['new', 'old', 'missing']);
  assert.equal(items[0].id, 'old');
});
