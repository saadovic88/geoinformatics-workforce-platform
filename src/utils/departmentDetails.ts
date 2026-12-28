import type { AttendanceRecord, DepartmentId, Holiday, LeaveRequest, Task, User, WorkSchedule } from '../types';
import { tracksPersonalAttendance } from './accountNavigation';
import { attendanceDayKey, attendanceDays } from './attendanceDays';
import { isCompanyDate } from './companyDate';
import { isBusinessManager, memberOf } from './departments';
import { isActiveStaff } from './executiveSummary';
import { isApprovedVacationOnDate } from './leavePolicy';
import { taskActivityDate } from './taskAnalytics';
import { isTaskArchived } from './taskWorkflow';
import { workCalendar } from './workCalendar';

interface DepartmentInput {
  departmentId: DepartmentId;
  today: string;
  month: string;
  users: User[];
  attendanceRecords: AttendanceRecord[];
  workSchedules: WorkSchedule[];
  holidays: Holiday[];
  leaveRequests: LeaveRequest[];
  tasks: Task[];
  monthlyTasks: boolean;
}

export interface MemberDay {
  date: string;
  kind: 'present' | 'absent' | 'leave' | 'missing' | 'pending' | 'off' | 'exempt' | 'before_joining';
  record?: AttendanceRecord;
  workMinutes: number | null;
  partialLeave: boolean;
  remotePermit: boolean;
  permissionMinutes: number;
}

export interface DepartmentMember {
  employee: User;
  exempt: boolean;
  today: MemberDay;
  days: MemberDay[];
  present: number;
  absent: number;
  missing: number;
  leave: number;
  workMinutes: number;
  overtimeMinutes: number;
  tasks: Task[];
  completed: number;
  completion: number | null;
}

function elapsedDates(month: string, today: string) {
  if (!isCompanyDate(month + '-01') || month > today.slice(0, 7)) return [];
  const last = month === today.slice(0, 7) ? Number(today.slice(8)) :
    new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) => month + '-' + String(last - i).padStart(2, '0'));
}

const minutes = (hours: number) => Number.isFinite(hours) ? Math.max(0, Math.round(hours * 60)) : 0;

/** Read the same permission-adjusted punches as the attendance screen. Missing
 * punches are review items, never automatic payroll or absence decisions. */
export function departmentDetails(input: DepartmentInput): DepartmentMember[] {
  const { departmentId, today, month, users, workSchedules, holidays, attendanceRecords, leaveRequests, tasks, monthlyTasks } = input;
  const members = users.filter(user => isActiveStaff(user) && memberOf(user, departmentId));
  if (departmentId === 'business') members.sort((a, b) => Number(isBusinessManager(b)) - Number(isBusinessManager(a)));
  const memberIds = new Set(members.map(user => user.id));
  const dates = elapsedDates(month, today);
  const calendar = workCalendar(workSchedules, holidays);
  const relevant = attendanceRecords.filter(r => memberIds.has(r.employeeId) && (r.date === today || r.date.startsWith(month + '-')));
  const punches = new Map(attendanceDays(relevant).records.map(r => [attendanceDayKey(r.employeeId, r.date), r]));
  const approved = leaveRequests.filter(r => r.status === 'approved' && memberIds.has(r.employeeId));

  // A shared assignment belongs once to each assignee, whatever its delivery
  // department. Task hours are not attendance and never contribute to payroll.
  const assignments = new Map<string, Task[]>();
  const seen = new Set<string>();
  const dated = tasks.filter(task => !isTaskArchived(task) && task.assigneeIds?.some(id => memberIds.has(id)))
    .map(task => ({ task, date: taskActivityDate(task) ?? '' }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.task.id.localeCompare(a.task.id));
  for (const { task, date } of dated) {
    if (seen.has(task.id) || (monthlyTasks && !date.startsWith(month + '-'))) continue;
    seen.add(task.id);
    for (const id of new Set(task.assigneeIds)) {
      if (!memberIds.has(id)) continue;
      const assigned = assignments.get(id) ?? [];
      assigned.push(task);
      assignments.set(id, assigned);
    }
  }

  return members.map(employee => {
    const exempt = !tracksPersonalAttendance(employee);
    const requests = approved.filter(request => request.employeeId === employee.id);
    function dayFor(date: string): MemberDay {
      const day: MemberDay = { date, kind: 'exempt', workMinutes: null, partialLeave: false, remotePermit: false, permissionMinutes: 0 };
      if (exempt) return day;
      if (employee.joiningDate > date) return { ...day, kind: 'before_joining' };
      const record = punches.get(attendanceDayKey(employee.id, date));
      const scheduled = calendar.isWorkday(employee, date) && !calendar.holidayOn(date);
      const vacation = requests.some(r => isApprovedVacationOnDate(r, date, true));
      day.record = record;
      day.partialLeave = !vacation && requests.some(r => isApprovedVacationOnDate(r, date));
      day.remotePermit = requests.some(r => (r.leaveType === 'wfh' || r.leaveType === 'external_site')
        && r.startDate <= date && r.endDate >= date);
      if (vacation || record?.status === 'on_leave') day.kind = scheduled || record?.checkInTime ? 'leave' : 'off';
      else if (record?.status === 'absent') day.kind = 'absent';
      else if (record?.checkInTime) day.kind = 'present';
      else if (!scheduled) day.kind = 'off';
      else day.kind = date === today ? 'pending' : 'missing';

      // Keep any actual punches on vacation available for review. A rejected
      // check-in may still carry its old duration, but cannot earn hours.
      if (record?.checkInTime && day.kind !== 'absent' && record.reviewStatus !== 'rejected') {
        day.permissionMinutes = record.approvedPermissionMinutes ?? 0;
        if (record.checkOutTime && Number.isFinite(record.netWorkedHours)) day.workMinutes = minutes(record.netWorkedHours);
      }
      return day;
    }
    const days = dates.map(dayFor);
    const assigned = assignments.get(employee.id) ?? [];
    const completed = assigned.filter(task => task.status === 'completed').length;
    const count = (kind: MemberDay['kind']) => days.filter(day => day.kind === kind).length;
    return {
      employee, exempt, today: days.find(day => day.date === today) ?? dayFor(today), days,
      present: count('present'), absent: count('absent'), missing: count('missing'), leave: count('leave'),
      workMinutes: days.reduce((sum, day) => sum + (day.workMinutes ?? 0), 0),
      overtimeMinutes: days.reduce((sum, day) => sum + (day.workMinutes !== null && day.record ? minutes(day.record.overtimeHours) : 0), 0),
      tasks: assigned, completed, completion: assigned.length ? Math.round(completed * 1000 / assigned.length) / 10 : null,
    };
  });
}
