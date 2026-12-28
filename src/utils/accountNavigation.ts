import type { LeaveRequest, User } from '../types';
import type { ActivePage } from '../components/layout/Sidebar';
import { isSystemAccount } from './employeeEligibility';
import { canSubmitOwnLeave, isLeaveExempt } from './leavePolicy';
import { canAccessPM } from './pmAccess';

export function tracksPersonalAttendance(user: User) {
  return !isSystemAccount(user) && user.roleId !== 'co_founder' && !isLeaveExempt(user);
}

export function hasPersonalKpi(user: User) {
  return tracksPersonalAttendance(user) &&
    !['m.omar@geoinformatics.com', 'dr.ghada@geoinformatics.com'].includes(user.email.toLowerCase());
}

// Used for both sidebar visibility and route selection. Record-level access
// still belongs to each destination and its database policies.
export function accountNavigation(user: User, fullAccess: boolean, viewTasks: boolean, requests: LeaveRequest[]) {
  const personalLeave = user.roleId !== 'co_founder' && !isSystemAccount(user) && canSubmitOwnLeave(user);
  const approvals = user.roleId !== 'co_founder' && (fullAccess ||
    ['ceo', 'admin_manager', 'tech_manager', 'rs_manager'].includes(user.roleId) ||
    requests.some(request => request.approvalSteps.some(step => step.approverId === user.id)));
  return {
    dashboard: true,
    executive: fullAccess || user.roleId === 'co_founder',
    directory: fullAccess,
    my_cv: !isSystemAccount(user),
    attendance_my: tracksPersonalAttendance(user),
    attendance_team: fullAccess,
    geofence_settings: fullAccess,
    schedules: fullAccess,
    tasks_my: viewTasks && user.roleId !== 'ceo' && !isSystemAccount(user),
    tasks_team: viewTasks && (fullAccess || user.email.toLowerCase() === 'sherif.younes@geoinformatics.com'),
    tasks_kanban: viewTasks,
    task_insights: viewTasks && fullAccess,
    pm_room: canAccessPM(user.email),
    leaves_requests: personalLeave,
    permissions_requests: personalLeave,
    leaves_balances: personalLeave,
    leaves_wfh_field: personalLeave,
    leaves_dual_approval: approvals,
    kpi_my: hasPersonalKpi(user),
    kpi_team: fullAccess,
    kpi_reports: fullAccess,
    reports_center: fullAccess,
    roles_matrix: fullAccess,
    audit_logs: fullAccess,
    company_settings: fullAccess,
    notification_detail: true,
  } satisfies Record<ActivePage, boolean>;
}

export function accountDestination(requested: ActivePage, pages: ReturnType<typeof accountNavigation>) {
  if (pages[requested]) return requested;
  // Old push links can refer to a personal page on a management-only account.
  if (requested === 'tasks_my' && pages.tasks_team) return 'tasks_team';
  if (requested === 'attendance_my' && pages.attendance_team) return 'attendance_team';
  if (requested === 'kpi_my' && pages.kpi_team) return 'kpi_team';
  if (['leaves_requests', 'permissions_requests', 'leaves_wfh_field'].includes(requested)
    && pages.leaves_dual_approval) return 'leaves_dual_approval';
  return 'dashboard';
}
