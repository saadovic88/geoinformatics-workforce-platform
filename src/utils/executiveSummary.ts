import type { AttendanceRecord, DepartmentId, GeofenceZone, Holiday, LeaveRequest, User, WorkSchedule } from '../types';
import { tracksPersonalAttendance } from './accountNavigation';
import { workCalendar } from './workCalendar';
import { isSystemAccount } from './employeeEligibility';
import { displayedAttendanceStatus, isAttendanceLocationUnknown } from './geoUtils';
import { approvedVacationEmployeeIds } from './leavePolicy';

export { approvedVacationEmployeeIds };

export type AttendanceMetric = 'inside' | 'remote' | 'outside' | 'unknown' | 'overtime';
export type DashboardTarget =
  | { page: 'directory'; departmentId?: DepartmentId; detailsFor?: DepartmentId; vacationDate?: string; missingDate?: string }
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
  return !!user && (metric === 'overtime' ? !isSystemAccount(user) : isActiveStaff(user) && tracksPersonalAttendance(user));
}

function hasPunch(record: AttendanceRecord) {
  return !!record.checkInTime && record.status !== 'absent' && record.status !== 'on_leave';
}

export function matchesDashboardMetric(record: AttendanceRecord, zones: GeofenceZone[], metric: AttendanceMetric) {
  if (metric === 'overtime') return overtimeMinutes(record) > 0;
  if (!hasPunch(record)) return false;
  const status = displayedAttendanceStatus(record, zones);
  switch (metric) {
    case 'unknown': return isAttendanceLocationUnknown(record);
    case 'inside': return status === 'present_inside' || status === 'late';
    case 'remote': return status === 'remote_approved' || status === 'external_approved';
    case 'outside': return !isAttendanceLocationUnknown(record) && (status === 'outside_review' || status === 'outside_exception');
  }
}

// Attendance stores decimal hours rounded to two places. Recover each
// punch's minutes before summing so individual rows add up to the card.
function overtimeMinutes(record: AttendanceRecord) {
  return Number.isFinite(record.overtimeHours) ? Math.max(0, Math.round(record.overtimeHours * 60)) : 0;
}

export function formatOvertime(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':');
}

export function dailyOvertime(users: User[], records: AttendanceRecord[], date: string) {
  const byId = new Map(users.map(user => [user.id, user]));
  const entries = new Map<string, { employee: User; minutes: number; records: AttendanceRecord[] }>();
  const seen = new Set<string>();
  for (const record of records) {
    if (record.date !== date || seen.has(record.id)) continue;
    const employee = byId.get(record.employeeId);
    const minutes = overtimeMinutes(record);
    if (!employee || !matchesDashboardEmployee(employee, 'overtime') || !minutes) continue;
    seen.add(record.id);
    const entry = entries.get(employee.id) ?? { employee, minutes: 0, records: [] as AttendanceRecord[] };
    entry.minutes += minutes;
    entry.records.push(record);
    entries.set(employee.id, entry);
  }
  const rows = [...entries.values()].sort((a, b) => b.minutes - a.minutes || a.employee.employeeCode.localeCompare(b.employee.employeeCode));
  return { rows, totalMinutes: rows.reduce((sum, row) => sum + row.minutes, 0) };
}

// This is a staffing snapshot, never an absence decision or a payroll deduction.
export function dailyStaffCoverage(
  users: User[], records: AttendanceRecord[], requests: LeaveRequest[], date: string,
  schedules: WorkSchedule[] = [], holidays: Holiday[] = [],
) {
  const staff = users.filter(isActiveStaff);
  const vacationIds = approvedVacationEmployeeIds(requests, date);
  const calendar = workCalendar(schedules, holidays);
  const holiday = calendar.holidayOn(date);
  const tracked = staff.filter(tracksPersonalAttendance);
  const trackedIds = new Set(tracked.map(user => user.id));
  const todayAttendance = records.filter(record => record.date === date && trackedIds.has(record.employeeId) && hasPunch(record));
  const punched = new Set(todayAttendance.map(record => record.employeeId));
  const expected = tracked.filter(user => {
    if (holiday || user.joiningDate > date || vacationIds.has(user.id)) return false;
    return calendar.isWorkday(user, date);
  });
  const expectedIds = new Set(expected.map(user => user.id));
  return {
    staff, todayAttendance, expected,
    usesStandardSchedule: tracked.some(user => !calendar.scheduleFor(user)),
    checkedIn: expected.filter(user => punched.has(user.id)),
    missing: expected.filter(user => !punched.has(user.id)),
    extraCheckIns: tracked.filter(user => punched.has(user.id) && !expectedIds.has(user.id)),
    vacationers: staff.filter(user => vacationIds.has(user.id)),
  };
}

export function executiveSummary(
  users: User[], records: AttendanceRecord[], requests: LeaveRequest[], zones: GeofenceZone[], date: string,
  schedules: WorkSchedule[] = [], holidays: Holiday[] = [],
) {
  const coverage = dailyStaffCoverage(users, records, requests, date, schedules, holidays);
  const { todayAttendance } = coverage;
  const overtime = dailyOvertime(users, records, date);
  return {
    ...coverage, overtime,
    inside: todayAttendance.filter(record => matchesDashboardMetric(record, zones, 'inside')),
    remote: todayAttendance.filter(record => matchesDashboardMetric(record, zones, 'remote')),
    outside: todayAttendance.filter(record => matchesDashboardMetric(record, zones, 'outside')),
    unknown: todayAttendance.filter(record => matchesDashboardMetric(record, zones, 'unknown')),
  };
}
