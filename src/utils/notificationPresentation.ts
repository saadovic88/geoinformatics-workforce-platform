import type { NotificationItem } from '../types';
import { staffActorName } from './employeeEligibility';

// Match the generated actor fields only. A comment, project name or decision
// note can legitimately contain the word "Admin" and must be left verbatim.
function displayBody(item: NotificationItem, body: string, ar: boolean) {
  if (!body || typeof body !== 'string') return body;
  const actor = (label: string) => staffActorName(item.createdBy, label, ar);
  const route = item.actionUrl?.split(':')[0];
  if (item.id?.startsWith('ceo_activity_')) {
    // Migration 0080 uses actor first for settings, last for project events.
    // On tasks and leave the last field is optional. Only mask an exact alias.
    const fields = body.split(' · ');
    if (fields.length < 2) return body;
    const last = fields.length - 1;
    if (route === 'notification') fields[0] = actor(fields[0]);
    else if (route === 'kpi_team' || route === 'pm_room') fields[last] = actor(fields[last]);
    else if (route === 'tasks_team' || (route === 'leaves_dual_approval' && ar)) {
      fields[last] = staffActorName(undefined, fields[last], ar);
    }
    return fields.join(' · ');
  }
  if (route === 'task') {
    if (item.id?.startsWith('comment_')) {
      const marker = ar ? ' أضاف تعليقًا على المهمة «' : ' commented on “';
      const end = body.indexOf(marker);
      return end > 0 ? actor(body.slice(0, end)) + body.slice(end) : body;
    }
    if (!ar && item.titleEn === 'New task assigned · Awaiting start') {
      return body.replace(/^(.+?)(?= assigned you “)/, actor);
    }
    const heading = ar ? item.titleAr : item.titleEn;
    const update = ar ? 'تحديث مهمة · ' : 'Task update · ';
    if (heading?.startsWith(update)) {
      const stage = heading.slice(update.length);
      const marker = ar ? ` إلى ${stage} بواسطة ` : ` to ${stage} by `;
      const prefix = body.indexOf(marker);
      const start = prefix + marker.length;
      const end = body.indexOf(ar ? '. الأولوية: ' : '. Priority: ', start);
      if (prefix > 0 && end > start) {
        return body.slice(0, start) + actor(body.slice(start, end)) + body.slice(end);
      }
    }
  }
  return body;
}

export function notificationForDisplay(item: NotificationItem): NotificationItem {
  const messageEn = displayBody(item, item.messageEn, false);
  const messageAr = displayBody(item, item.messageAr, true);
  return messageEn === item.messageEn && messageAr === item.messageAr ? item : { ...item, messageEn, messageAr };
}
