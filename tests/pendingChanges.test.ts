import test from 'node:test';
import assert from 'node:assert/strict';
import { createPendingChanges, notificationDelivered } from '../src/lib/pendingChanges';
import type { NotificationItem } from '../src/types';

test('undoing a still-pending change survives earlier saves for the same id', () => {
  const queue = createPendingChanges();
  const before = { id: '1', payload: { checked: false } };
  const edit = { id: '1', payload: { checked: true } };
  const saved = new Map([[before.id, JSON.stringify(before.payload)]]);
  const first = queue.plan('task', [edit], saved);
  assert.deepEqual(first.changed, [edit]);
  assert.deepEqual(queue.plan('zone', [before], saved).changed, []);
  const undo = queue.plan('task', [before], saved);
  assert.deepEqual(undo.changed, [before]);
  first.finish();
  saved.set(edit.id, JSON.stringify(edit.payload));
  const redo = queue.plan('task', [edit], saved);
  assert.deepEqual(redo.changed, [edit]);
  undo.finish();
  redo.finish();
  assert.deepEqual(queue.plan('task', [edit], saved).changed, []);
});

test('only the matching saved notification confirms a lost response, even after reading', () => {
  const item: NotificationItem = {
    id: 'notice', userId: 'recipient', createdBy: 'sender', isRead: false,
    titleEn: 'Done', titleAr: 'تم', messageAr: 'اكتمل', messageEn: 'Completed',
    type: 'task', priority: 'medium', createdAt: '2026-12-01T10:00:00Z',
  };
  const row = { kind: 'notification', document_id: item.id, owner_id: item.userId, payload: { ...item, isRead: true } };
  assert.equal(notificationDelivered(item, [row]), true);
  for (const changes of [
    { kind: 'other' }, { owner_id: null }, { document_id: 'another' }, { payload: null },
    { payload: { ...item, createdBy: 'someone else' } }, { payload: { ...item, messageAr: 'محتوى مختلف' } },
  ]) assert.equal(notificationDelivered(item, [{ ...row, ...changes }]), false);
});
