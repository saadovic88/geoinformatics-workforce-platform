import type { AttendanceRecord, GeofenceZone, LeaveRequest, User } from '../types';
import { isSystemAccount } from './employeeEligibility';
import { displayedAttendanceStatus, isAttendanceLocationUnknown } from './geoUtils';
import { approvedVacationEmployeeIds } from './leavePolicy';

export { approvedVacationEmployeeIds };

export type AttendanceMetric = 'inside' | 'remote' | 'outside' | 'unknown' | 'overtime';
export type DashboardTarget =
  | { page: 'directory'; departmentId?: string; vacationDate?: string }
  | { page: 'attendance_team'; metric: AttendanceMetric; date: string }
  | { page: 'attendance_my' }
  | { page: 'tasks_my'; action: 'open' | 'create' }
  | { page: 'leaves_requests'; action: 'create' }
  | { page: 'tasks_team'; taskId?: string }
  | { page: 'leaves_dual_approval'; requestId?: string };

export function isActiveStaff(user: User) {
  return user.status === 'active' && !isSystemAccount(user);
}

// Historical overtime remains visible even after someone leaves the company.
export function matchesDashboardEmployee(user: User | undefined, metric: AttendanceMetric) {
  return !!user && (metric === 'overtime' ? !isSystemAccount(user) : isActiveStaff(user));
}

export function matchesDashboardMetric(record: AttendanceRecord, zones: GeofenceZone[], metric: AttendanceMetric) {
  if (metric === 'overtime') return Number.isFinite(record.overtimeHours) && record.overtimeHours > 0;
  const status = displayedAttendanceStatus(record, zones);
  switch (metric) {
    case 'unknown': return isAttendanceLocationUnknown(record);
    case 'inside': return status === 'present_inside' || status === 'late';
    case 'remote': return status === 'remote_approved' || status === 'external_approved';
    case 'outside': return !isAttendanceLocationUnknown(record) && (status === 'outside_review' || status === 'outside_exception');
  }
}

export function executiveSummary(users: User[], records: AttendanceRecord[], requests: LeaveRequest[], zones: GeofenceZone[], date: string) {
  const staff = users.filter(isActiveStaff);
  const byId = new Map(users.map(user => [user.id, user]));
  const vacationIds = approvedVacationEmployeeIds(requests, date);
  const staffIds = new Set(staff.map(user => user.id));
  const todayAttendance = records.filter(record => record.date === date && staffIds.has(record.employeeId));
  const totalOvertime = records.reduce((sum, record) =>
    matchesDashboardMetric(record, zones, 'overtime') && matchesDashboardEmployee(byId.get(record.employeeId), 'overtime')
      ? sum + record.overtimeHours : sum, 0);
  return {
    staff, todayAttendance, totalOvertime,
    inside: todayAttendance.filter(record => matchesDashboardMetric(record, zones, 'inside')),
    remote: todayAttendance.filter(record => matchesDashboardMetric(record, zones, 'remote')),
    outside: todayAttendance.filter(record => matchesDashboardMetric(record, zones, 'outside')),
    unknown: todayAttendance.filter(record => matchesDashboardMetric(record, zones, 'unknown')),
    vacationers: staff.filter(user => vacationIds.has(user.id)),
  };
}
