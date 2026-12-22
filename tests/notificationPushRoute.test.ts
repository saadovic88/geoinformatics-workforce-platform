import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const harness = (existing = false) => {
  const listeners: Record<string, (event: any) => void> = {};
  let shown: any, opened: string | undefined, message: any;
  const self = { location: { origin: 'https://workforce.example' },
    addEventListener: (type: string, callback: (event: any) => void) => { listeners[type] = callback; },
    registration: { showNotification: async (_title: string, options: any) => { shown = options; } },
    clients: { matchAll: async () => existing ? [{ url: 'https://workforce.example/', focus: async () => {}, postMessage: (data: any) => { message = data; } }] : [], openWindow: async (url: string) => { opened = url; } },
  };
  vm.runInNewContext(source, { self, URL, caches: {} });
  return { listeners, shown: () => shown, opened: () => opened, message: () => message };
};

test('push click preserves the exact action in both a new window and a focused existing app', async () => {
  for (const existing of [false, true]) {
    const app = harness(existing);
    let pending: Promise<void> = Promise.resolve();
    const actionUrl = 'permission:request-1';
    app.listeners.push({ data: { json: () => ({ actionUrl, notificationId: 'n' }) }, waitUntil: (job: Promise<void>) => { pending = job; } });
    await pending;
    app.listeners.notificationclick({ notification: { data: app.shown().data, close() {} }, waitUntil: (job: Promise<void>) => { pending = job; } });
    await pending;
    if (existing) assert.equal(app.message().actionUrl, actionUrl);
    else assert.equal(new URL(app.opened()!).searchParams.get('notification'), actionUrl);
  }
});

test('generic and legacy cover push payloads resolve to the exact recipient notification', async () => {
  for (const payload of [{ notificationId: 'n', actionUrl: '/' }, { notificationId: 'n', actionUrl: 'tasks_my', title: 'Leave Cover Assignment' }]) {
    const app = harness();
    let pending: Promise<void> = Promise.resolve();
    app.listeners.push({ data: { json: () => payload }, waitUntil: (job: Promise<void>) => { pending = job; } });
    await pending;
    assert.equal(app.shown().data.actionUrl, 'notification:n');
  }
});
