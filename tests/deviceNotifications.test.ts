import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('push reaches the device notification centre even when an app tab is visible', async () => {
  const handlers = new Map<string, (event: unknown) => void>();
  const shown: unknown[][] = [];
  const worker = { addEventListener: (name: string, handler: (event: unknown) => void) => handlers.set(name, handler),
    navigator: { language: 'ar-EG' }, location: { origin: 'https://example.test' },
    clients: { matchAll: async () => [{ visibilityState: 'visible' }] },
    registration: { showNotification: async (...args: unknown[]) => { shown.push(args); } } };
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), { self: worker, URL });
  let completion: Promise<unknown> | undefined;
  handlers.get('push')!({ data: { json: () => ({ title: 'Request rejected', titleAr: 'تم رفض الطلب', bodyAr: 'السبب: مواعيد التسليم', notificationId: 'n1', actionUrl: 'permission:r1' }) }, waitUntil: (promise: Promise<unknown>) => { completion = promise; } });
  await completion;
  assert.equal(shown.length, 1);
  assert.equal(shown[0][0], 'تم رفض الطلب');
  const options = shown[0][1] as { body: string; silent: boolean; data: { actionUrl: string } };
  assert.equal(options.body, 'السبب: مواعيد التسليم');
  assert.equal(options.silent, false);
  assert.equal(options.data.actionUrl, 'permission:r1');
});
