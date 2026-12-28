import test from 'node:test';
import assert from 'node:assert/strict';
import type { NotificationItem } from '../src/types';
import { buildTaskStageNotification } from '../src/utils/taskWorkflow';
import { notificationForDisplay } from '../src/utils/notificationPresentation';
import systemAccounts from '../src/data/systemAccountIds.json';

const sample: NotificationItem = {
  id: 'comment_123', createdBy: systemAccounts.ids[0], createdAt: '2026-12-15', userId: 'user', isRead: false,
  type: 'task', priority: 'medium', actionUrl: 'task:task1', titleAr: 'تعليق جديد على مهمة', titleEn: 'New task comment',
  messageEn: 'Admin commented on “Admin”: Admin · please contact Admin',
  messageAr: 'الأدمن أضاف تعليقًا على المهمة «الأدمن»: الأدمن · تواصل مع الأدمن',
};

test('generated task commentary masks only the speaker, with raw documents and identifiers preserved', () => {
  const shown = notificationForDisplay(Object.freeze(sample));
  assert.equal(shown.messageEn, 'Platform management commented on “Admin”: Admin · please contact Admin');
  assert.equal(shown.messageAr, 'إدارة المنصة أضاف تعليقًا على المهمة «الأدمن»: الأدمن · تواصل مع الأدمن');
  assert.deepEqual({ ...shown, messageEn: sample.messageEn, messageAr: sample.messageAr }, sample);
  const actualEmployee = { ...sample, createdBy: 'member', messageEn: 'Admin Assistant commented on “Admin”: Admin', messageAr: 'محمد أضاف تعليقًا على المهمة «الأدمن»: الأدمن' };
  assert.equal(notificationForDisplay(actualEmployee), actualEmployee);
  const unrelated = { ...sample, id: 'manual', titleEn: 'Notice', messageEn: 'Admin assigned you “Admin”', messageAr: 'الأدمن' };
  assert.equal(notificationForDisplay(unrelated), unrelated);
});

test('old assignments and old/new task updates preserve titles and quoted notes', () => {
  const assignment = { ...sample, id: 'notif_5', titleEn: 'New task assigned · Awaiting start', messageEn: 'Admin assigned you “Admin”' };
  assert.equal(notificationForDisplay(assignment).messageEn, 'Platform management assigned you “Admin”');
  const generated = buildTaskStageNotification({
    task: { id: 'abc', title: 'Report by Admin. Priority: high', projectName: 'تقرير بواسطة الأدمن. الأولوية: عالية', priority: 'high', dueDate: '2027-01-01' },
    from: 'submitted', to: 'completed', actor: { id: systemAccounts.ids[0], nameAr: 'الأدمن', nameEn: 'Admin' },
    recipientId: 'user', note: 'Contact Admin · بواسطة الأدمن. الأولوية: عالية',
  });
  assert.equal(generated.createdBy, sample.createdBy);
  assert.match(generated.messageEn, /by Platform management\. Priority/);
  assert.match(generated.messageAr, /بواسطة إدارة المنصة\. الأولوية/);
  assert.match(generated.messageAr, /Contact Admin · بواسطة الأدمن/);
  const legacy = { ...generated, messageAr: generated.messageAr.replace('إدارة المنصة', 'الأدمن'), messageEn: generated.messageEn.replace('Platform management', 'Admin') };
  assert.deepEqual(notificationForDisplay(legacy), generated);
});

test('CEO event summaries use the actor slot for each route, never the actual task, project or worksite', () => {
  for (const [page, messageAr, expected] of [
    ['pm_room', 'الأدمن · مشروع · الأدمن', 'الأدمن · مشروع · إدارة المنصة'],
    ['notification', 'الأدمن · عطلة · الأدمن', 'إدارة المنصة · عطلة · الأدمن'],
    ['tasks_team', 'الأدمن · محمد · الأدمن', 'الأدمن · محمد · إدارة المنصة'],
    ['tasks_team', 'الأدمن · محمد', 'الأدمن · محمد'],
    ['kpi_team', 'محمد · 11 · 2026 · الأدمن', 'محمد · 11 · 2026 · إدارة المنصة'],
    ['leaves_dual_approval', 'محمد · إجازة · 2026-12-26 · الأدمن', 'محمد · إجازة · 2026-12-26 · إدارة المنصة'],
    ['attendance_team', 'محمد · 2026-12-26', 'محمد · 2026-12-26'],
  ]) {
    const event = { ...sample, id: 'ceo_activity_123', actionUrl: page + ':abc', messageAr };
    assert.equal(notificationForDisplay(event).messageAr, expected);
  }
});
