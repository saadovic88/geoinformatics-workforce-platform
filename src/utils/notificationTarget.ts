import type { ActivePage } from '../components/layout/Sidebar';
import type { AttendanceRecord, LeaveRequest, MonthlyKPIRecord, NotificationItem } from '../types';

export function notificationActionUrl(notification: Pick<NotificationItem, 'id' | 'actionUrl' | 'titleEn' | 'titleAr'>) {
  const action = notification.actionUrl?.trim();
  const legacyCover = notification.titleEn === 'Leave Cover Assignment' || notification.titleAr === 'تكليف بتغطية مهام زميل';
  const supported = new Set(['leave', 'leaves', 'permission', 'permissions', 'remote', 'leaves_requests', 'permissions_requests', 'leaves_wfh_field', 'leaves_dual_approval', 'task', 'tasks', 'tasks_my', 'tasks_team', 'tasks_kanban', 'attendance', 'geofence', 'attendance_my', 'attendance_team', 'kpi', 'kpi_my', 'kpi_team', 'kpi_reports', 'pm_room', 'notification']);
  return !action || action === 'notification' || !supported.has(action.split(':')[0]) || legacyCover ? `notification:${notification.id}` : action;
}

export interface NotificationTargetContext {
  userId: string;
  isFullAccessUser: boolean;
  canReviewLeave: boolean;
  leaveRequests: LeaveRequest[];
  attendanceRecords: AttendanceRecord[];
  kpiRecords: MonthlyKPIRecord[];
}

/** Navigation only: destination views retain their own item-level access checks. */
export function resolveNotificationTarget(actionUrl: string | undefined, context: NotificationTargetContext): { page: ActivePage; itemId?: string } {
  const action = (actionUrl || '').trim();
  const separator = action.indexOf(':');
  const kind = separator < 0 ? action : action.slice(0, separator);
  const itemId = separator < 0 ? undefined : action.slice(separator + 1) || undefined;
  if (['leave', 'leaves', 'permission', 'permissions', 'remote', 'leaves_requests', 'permissions_requests', 'leaves_wfh_field', 'leaves_dual_approval'].includes(kind)) {
    const request = itemId ? context.leaveRequests.find(item => item.id === itemId) : undefined;
    const ownPage: ActivePage = request
      ? ['late_arrival', 'early_leave', 'short_hourly'].includes(request.leaveType) ? 'permissions_requests'
        : ['wfh', 'external_site'].includes(request.leaveType) ? 'leaves_wfh_field' : 'leaves_requests'
      : ['permission', 'permissions', 'permissions_requests'].includes(kind) ? 'permissions_requests'
        : ['remote', 'leaves_wfh_field'].includes(kind) ? 'leaves_wfh_field' : 'leaves_requests';
    const reviewer = request
      ? request.employeeId !== context.userId && (context.isFullAccessUser || request.approvalSteps.some(step => step.approverId === context.userId))
      : kind === 'leaves_dual_approval' || (!kind.includes('_') && context.canReviewLeave);
    return { page: reviewer ? 'leaves_dual_approval' : ownPage, itemId };
  }
  if (['task', 'tasks', 'tasks_my', 'tasks_team', 'tasks_kanban'].includes(kind)) {
    return { page: kind === 'tasks_team' && context.isFullAccessUser ? 'tasks_team' : kind === 'tasks_kanban' ? 'tasks_kanban' : 'tasks_my', itemId };
  }
  if (['attendance', 'geofence', 'attendance_my', 'attendance_team'].includes(kind)) {
    const record = context.attendanceRecords.find(item => item.id === itemId);
    const team = context.isFullAccessUser && (record ? record.employeeId !== context.userId : kind !== 'attendance_my');
    return { page: team ? 'attendance_team' : 'attendance_my', itemId };
  }
  if (['kpi', 'kpi_my', 'kpi_team', 'kpi_reports'].includes(kind)) {
    const record = context.kpiRecords.find(item => item.id === itemId);
    return { page: context.isFullAccessUser && (record ? record.employeeId !== context.userId : kind !== 'kpi_my') ? 'kpi_team' : 'kpi_my', itemId };
  }
  if (kind === 'pm_room') return { page: 'pm_room', itemId };
  if (kind === 'notification') return { page: 'notification_detail', itemId };
  return { page: 'dashboard' };
}
