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

test('Arabic device alerts replace the exact technical speaker, leaving notes and links untouched', async () => {
  for (const [notificationId, actionUrl, bodyAr, expected, titleAr] of [
    ['comment_123', 'task:1', 'الأدمن أضاف تعليقًا على المهمة «الأدمن»: تواصل مع الأدمن', 'إدارة المنصة أضاف تعليقًا على المهمة «الأدمن»: تواصل مع الأدمن'],
    ['comment_124', 'task:1', 'محمد أضاف تعليقًا على المهمة «الأدمن»: تواصل مع الأدمن', 'محمد أضاف تعليقًا على المهمة «الأدمن»: تواصل مع الأدمن'],
    ['ceo_activity_2', 'pm_room:2', 'الأدمن · مدير النظام', 'الأدمن · إدارة المنصة'],
    ['ceo_activity_3', 'notification:3', 'Admin · الأدمن', 'إدارة المنصة · الأدمن'],
    ['ceo_activity_4', 'tasks_team:4', 'الأدمن · موظف · الأدمن', 'الأدمن · موظف · إدارة المنصة'],
    ['notif_task_1', 'task:1', 'تم نقل مهمة «الأدمن» إلى مكتملة بواسطة الأدمن. الأولوية: عادية', 'تم نقل مهمة «الأدمن» إلى مكتملة بواسطة إدارة المنصة. الأولوية: عادية', 'تحديث مهمة · مكتملة'],
    ['other', 'permission:5', 'تواصل مع الأدمن', 'تواصل مع الأدمن'],
  ]) {
    const app = harness();
    let pending = Promise.resolve();
    app.listeners.push({ data: { json: () => ({ actionUrl, notificationId, bodyAr, titleAr }) }, waitUntil: (p: Promise<void>) => { pending = p; } });
    await pending;
    assert.equal(app.shown().body, expected);
    assert.equal(app.shown().data.actionUrl, actionUrl);
  }
});
