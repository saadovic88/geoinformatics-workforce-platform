import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('push is Arabic and requests audible delivery even on an English device with a visible app', async () => {
  const handlers = new Map<string, (event: unknown) => void>();
  const shown: unknown[][] = [];
  const worker = { addEventListener: (name: string, handler: (event: unknown) => void) => handlers.set(name, handler),
    navigator: { language: 'en-US' }, location: { origin: 'https://example.test' },
    clients: { matchAll: async () => [{ visibilityState: 'visible' }] },
    registration: { showNotification: async (...args: unknown[]) => { shown.push(args); } } };
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), { self: worker, URL });
  let completion: Promise<unknown> | undefined;
  handlers.get('push')!({ data: { json: () => ({ title: 'Request rejected', titleAr: 'تم رفض الطلب', bodyAr: 'السبب: مواعيد التسليم', notificationId: 'n1', actionUrl: 'permission:r1' }) }, waitUntil: (promise: Promise<unknown>) => { completion = promise; } });
  await completion;
  assert.equal(shown.length, 1);
  assert.equal(shown[0][0], 'تم رفض الطلب');
  const options = shown[0][1] as { body: string; silent: boolean; lang: string; dir: string; data: { actionUrl: string } };
  assert.equal(options.body, 'السبب: مواعيد التسليم');
  assert.equal(options.silent, false);
  assert.equal(options.lang, 'ar');
  assert.equal(options.dir, 'rtl');
  assert.equal(options.data.actionUrl, 'permission:r1');
  handlers.get('push')!({ data: { json: () => ({ title: 'Legacy English alert', body: 'English details' }) }, waitUntil: (promise: Promise<unknown>) => { completion = promise; } });
  await completion;
  assert.match(String(shown[1][0]), /[\u0600-\u06ff]/);
  assert.match((shown[1][1] as { body: string }).body, /[\u0600-\u06ff]/);
});
