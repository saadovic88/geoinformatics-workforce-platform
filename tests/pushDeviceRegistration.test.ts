import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';

const source = build({
  entryPoints: ['src/lib/pushNotifications.ts'], bundle: true, format: 'cjs', write: false,
  define: { 'import.meta.env.VITE_VAPID_PUBLIC_KEY': 'undefined' },
  plugins: [{ name: 'fake-supabase', setup(builder) {
    builder.onResolve({ filter: /^\.\/supabase$/ }, () => ({ path: 'client', namespace: 'test' }));
    builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const supabase=globalThis.testClient;', loader: 'js' }));
  } }],
}).then(result => result.outputFiles[0].text);

async function device(sessionUser: string, conflict = false) {
  let prompts = 0, unsubscribed = 0, subscribed = 0;
  const saved: { user_id: string; endpoint: string }[] = [];
  const oldSubscription = { endpoint: 'old-endpoint', toJSON: () => ({ endpoint: 'old-endpoint' }), unsubscribe: async () => { unsubscribed++; return true; } };
  const freshSubscription = { endpoint: 'fresh-endpoint', toJSON: () => ({ endpoint: 'fresh-endpoint' }) };
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: sessionUser } } } }) },
    from: () => ({ upsert: async (entry: typeof saved[number]) => {
      saved.push(entry);
      return { error: conflict && saved.length === 1 ? { code: '42501', message: 'Owned by another user' } : null };
    } }),
  };
  const notification = { permission: 'granted', requestPermission: async () => { prompts++; return 'granted'; } };
  const registration = { pushManager: { getSubscription: async () => oldSubscription, subscribe: async () => { subscribed++; return freshSubscription; } } };
  const context = vm.createContext({
    module: { exports: {} }, testClient: client, Notification: notification,
    window: { Notification: notification, PushManager: {} },
    navigator: { serviceWorker: { ready: Promise.resolve(registration) }, platform: 'Test', userAgent: 'Test browser' },
    atob, setTimeout, clearTimeout, console,
  });
  vm.runInContext(await source, context);
  const api = context.module.exports as { enablePushNotifications: (id: string, ask: boolean) => Promise<{ ok: boolean }> };
  const result = await api.enablePushNotifications('current-user', false);
  return { result, saved, prompts, unsubscribed, subscribed };
}

test('shared computers get a fresh endpoint without taking over the previous account record', async () => {
  const actual = await device('current-user', true);
  assert.equal(actual.result.ok, true);
  assert.equal(actual.prompts, 0);
  assert.equal(actual.unsubscribed, 1);
  assert.equal(actual.subscribed, 1);
  assert.equal(actual.saved[1].endpoint, 'fresh-endpoint');
  assert.equal(actual.saved[1].user_id, 'current-user');
});

test('an old login cannot save or unsubscribe devices after its session has changed', async () => {
  const actual = await device('another-user');
  assert.equal(actual.result.ok, false);
  assert.equal(actual.saved.length, 0);
  assert.equal(actual.unsubscribed, 0);
  assert.equal(actual.subscribed, 0);
});
