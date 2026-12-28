import type { AttendanceRecord, GeofenceZone, Holiday, LeaveRequest, Task, User, WorkSchedule } from '../types';
import { translations } from '../i18n/translations';
import { tracksPersonalAttendance } from './accountNavigation';
import { attendanceDayKey, attendanceDays } from './attendanceDays';
import { attendanceWorksiteLabel } from './attendanceWorksite';
import { isCompanyDate } from './companyDate';
import { isSystemAccount, staffActorName } from './employeeEligibility';
import { displayedAttendanceStatus, isAttendanceLocationUnknown } from './geoUtils';
import { isApprovedVacationOnDate } from './leavePolicy';
import { isTaskArchived, isTaskOverdue, TASK_STAGE_META, toCompanyCalendarDate } from './taskWorkflow';
import { workCalendar } from './workCalendar';

export interface EmployeeMonthInput {
  employee: User;
  month: string;
  today: string;
  users: User[];
  attendanceRecords: AttendanceRecord[];
  duplicateAttendanceDays: ReadonlySet<string>;
  leaveRequests: LeaveRequest[];
  tasks: Task[];
  geofenceZones: GeofenceZone[];
  workSchedules: WorkSchedule[];
  holidays: Holiday[];
  isRtl: boolean;
}

export interface EmployeeMonthDay {
  date: string;
  kind: 'present' | 'absent' | 'leave' | 'missing' | 'pending' | 'off' | 'exempt' | 'before_joining' | 'future';
  status: string;
  record?: AttendanceRecord;
  workMinutes: number | null;
  regularMinutes: number | null;
  overtimeMinutes: number | null;
  lateMinutes: number | null;
  earlyMinutes: number | null;
  permissionMinutes: number | null;
  review: string;
  location: string;
  requests: string;
}

export interface EmployeeMonthTask {
  task: Task;
  status: string;
  priority: string;
  loggedHours: number | null;
  dailyLogs: { date: string; hours: number }[];
  creator: string;
  assignees: string;
  completedDate: string;
  overdue: boolean;
}

export interface EmployeeMonthRequest {
  request: LeaveRequest;
  type: string;
  status: string;
  approvals: string;
}

export interface EmployeeMonth {
  employee: User;
  month: string;
  today: string;
  isRtl: boolean;
  scheduleName: string;
  exempt: boolean;
  days: EmployeeMonthDay[];
  tasks: EmployeeMonthTask[];
  requests: EmployeeMonthRequest[];
  summary: {
    present: number; absent: number; missing: number; leave: number; remote: number; review: number;
    workMinutes: number; regularMinutes: number; overtimeMinutes: number; lateMinutes: number;
    earlyMinutes: number; permissionMinutes: number; completed: number; loggedHours: number | null;
  };
}

const minutes = (value: number, factor = 1) =>
  Number.isFinite(value) && value >= 0 ? Math.round(value * factor) : null;
const remote = (r?: AttendanceRecord) => r?.status === 'remote_approved' || r?.status === 'external_approved';
const calendarDate = (timestamp?: string) => timestamp ? toCompanyCalendarDate(timestamp) || '' : '';

// Task.actualHours is cumulative across all dates and assignees.
function assignmentRows(input: EmployeeMonthInput, first: string, last: string, name: (id: string) => string) {
  const { employee, isRtl, today } = input;
  const lang = isRtl ? 'ar' : 'en';
  const asOf = new Date(today + 'T12:00:00Z');
  const inMonth = (timestamp?: string) => {
    const date = calendarDate(timestamp);
    return date >= first && date <= last && date <= today;
  };
  const rows: EmployeeMonthTask[] = [];
  const seen = new Set<string>();
  for (const task of input.tasks) {
    if (!task.assigneeIds?.includes(employee.id) || seen.has(task.id)) continue;
    seen.add(task.id);
    const start = calendarDate(task.startDate);
    const due = calendarDate(task.dueDate);
    const overlaps = (start || due) <= last && (due || start) >= first;
    const logs = (task.activityLogs ?? []).filter(log => inMonth(log.timestamp));
    if (!overlaps && !logs.length &&
      ![task.lastStatusChangedAt, task.completedAt, task.archivedAt].some(inMonth) &&
      !task.stageHistory?.some(entry => inMonth(entry.timestamp)) &&
      !task.comments?.some(comment => inMonth(comment.createdAt)) &&
      !task.attachments?.some(file => inMonth(file.uploadedAt))) continue;

    const counted = new Set<string>();
    const timeByDate = new Map<string, number>();
    for (const log of logs) {
      if (log.userId !== employee.id || (log.id && counted.has(log.id))) continue;
      const value = Number(/^Logged (\d+(?:\.\d+)?) working hours$/.exec(log.action)?.[1]);
      if (value > 0 && value <= 24) {
        const date = calendarDate(log.timestamp);
        timeByDate.set(date, (timeByDate.get(date) ?? 0) + value);
        if (log.id) counted.add(log.id);
      }
    }
    const dailyLogs = Array.from(timeByDate, ([date, hours]) => ({ date, hours }));
    const hours = dailyLogs.reduce((sum, log) => sum + log.hours, 0);
    const archived = isTaskArchived(task);
    const latestCompletion = task.stageHistory?.filter(entry => entry.to === 'completed')
      .map(entry => calendarDate(entry.timestamp)).sort().at(-1);
    rows.push({
      task,
      status: TASK_STAGE_META[archived ? 'cancelled' : task.status]?.[lang] || '—',
      priority: translations[lang][`priority_${task.priority}`] || '—',
      creator: name(task.creatorId),
      assignees: [...new Set(task.assigneeIds)].filter(id => !isSystemAccount({ id })).map(id => name(id)).join(isRtl ? '، ' : ', '),
      dailyLogs,
      loggedHours: hours ? Number(hours.toFixed(2)) : null,
      completedDate: task.status === 'completed' || archived ? calendarDate(task.completedAt) || latestCompletion || '' : '',
      overdue: !archived && !!due && isTaskOverdue(task, asOf),
    });
  }
  return rows.sort((a, b) => Number(isTaskArchived(a.task)) - Number(isTaskArchived(b.task)) ||
    (a.task.dueDate || '').localeCompare(b.task.dueDate || '') || (a.task.title || '').localeCompare(b.task.title || ''));
}

/** Build a read-only snapshot using the permission-adjusted punches from DataContext. */
export function buildEmployeeMonth(input: EmployeeMonthInput): EmployeeMonth {
  const { employee, month, today, isRtl, users, geofenceZones, workSchedules, holidays } = input;
  const first = month + '-01';
  if (!isCompanyDate(first) || !isCompanyDate(today)) throw new RangeError('Invalid reporting month or date');
  if (isSystemAccount(employee)) throw new Error('This account has no employee report');
  const length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const last = month + '-' + length;
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const t = translations[isRtl ? 'ar' : 'en'];
  const calendar = workCalendar(workSchedules, holidays);
  const shift = calendar.scheduleFor(employee);
  const exempt = !tracksPersonalAttendance(employee);
  const scheduleName = exempt ? tr('معفى من الحضور', 'Attendance exempt') :
    shift ? tr(shift.nameAr, shift.nameEn) : tr('الدوام الافتراضي • الأحد إلى الخميس', 'Standard • Sun–Thu');
  const people = new Map([...users, employee].map(person => [person.id, person]));
  const name = (id: string, fallback = '') => {
    const user = people.get(id);
    if (isSystemAccount(user)) return tr('إدارة المنصة', 'Platform management');
    const label = user ? tr(user.nameAr, user.nameEn) || user.nameEn || user.nameAr : fallback;
    return staffActorName(id, label && label !== id ? label : '—', isRtl);
  };
  const decisions = {
    pending: tr('بانتظار التوقيع', 'Awaiting signature'), pending_approval: tr('بانتظار الموافقة', 'Pending approval'),
    partially_approved: tr('موافقة جزئية', 'Partially approved'), approved: tr('معتمد', 'Approved'),
    rejected: tr('مرفوض', 'Rejected'), cancelled: tr('ملغي', 'Cancelled'),
  };
  const requests = input.leaveRequests
    .filter(r => r.employeeId === employee.id && r.startDate <= last && (r.endDate || r.startDate) >= first)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map(request => ({
      request,
      type: request.leaveType === 'unpaid' ? tr('إجازة بدون أجر', 'Unpaid leave') : t[`leave_${request.leaveType}`] || '—',
      status: decisions[request.status] || '—',
      approvals: (request.approvalSteps ?? []).map(step =>
        [name(step.approverId, step.approverName), decisions[step.status], calendarDate(step.actionDate), step.notes]
          .filter(Boolean).join(' · ')).join('\n'),
    }));
  const { records, duplicates } = attendanceDays(input.attendanceRecords
    .filter(record => record.employeeId === employee.id && record.date >= first && record.date <= last));
  const byDate = new Map(records.map(record => [record.date, record]));

  function dayFor(date: string): EmployeeMonthDay {
    const record = byDate.get(date);
    const key = attendanceDayKey(employee.id, date);
    const holiday = calendar.holidayOn(date);
    const scheduled = !holiday && calendar.isWorkday(employee, date);
    const covering = requests.filter(({ request: r }) => r.startDate <= date && (r.endDate || r.startDate) >= date);
    const vacation = record?.status === 'on_leave' || covering.some(r => isApprovedVacationOnDate(r.request, date, true));
    const partial = !vacation && covering.some(r => isApprovedVacationOnDate(r.request, date));
    const rejected = record?.status === 'absent' || record?.reviewStatus === 'rejected';
    const punch = !!record?.checkInTime;
    let kind: EmployeeMonthDay['kind'];
    let status: string;
    const flags: string[] = [];
    if (exempt) {
      kind = 'exempt'; status = scheduleName;
    } else if (date < employee.joiningDate) {
      kind = 'before_joining'; status = tr('قبل الالتحاق', 'Before joining');
    } else if (date > today) {
      kind = 'future'; status = tr('يوم قادم', 'Upcoming');
    } else if (vacation && (scheduled || punch)) {
      kind = 'leave'; status = t.on_leave;
      if (punch) flags.push(tr('تسجيل أثناء الإجازة', 'Punch during leave'));
    } else if (rejected) {
      kind = 'absent'; status = t.absent;
    } else if (punch) {
      kind = 'present';
      const state = displayedAttendanceStatus(record, geofenceZones);
      status = isAttendanceLocationUnknown(record) ? tr('الموقع غير متاح', 'Location unavailable') : t[state];
      if (state === 'outside_review') flags.push(tr('مراجعة الموقع', 'Check location'));
      if (!scheduled) flags.push(tr('تسجيل خارج الجدول', 'Unscheduled punch'));
    } else if (!scheduled) {
      kind = 'off'; status = holiday ? tr(holiday.nameAr, holiday.nameEn) : tr('راحة أسبوعية', 'Weekly rest');
    } else if (date === today) {
      kind = 'pending'; status = tr('لم يسجل بعد', 'Not checked in yet');
    } else {
      kind = 'missing'; status = tr('لا يوجد تسجيل', 'No check-in');
      flags.push(tr('التحقق من الحضور', 'Verify attendance'));
    }
    if (partial && scheduled && date <= today && !exempt) flags.push(tr('إجازة جزئية', 'Partial leave'));
    if (duplicates.has(key) || input.duplicateAttendanceDays.has(key)) flags.push(tr('سجلات مكررة', 'Duplicate records'));
    if (record?.reviewStatus === 'rejected') flags.push(tr('تسجيل مرفوض', 'Rejected punch'));
    if (punch && !record.checkOutTime && date < today) flags.push(tr('انصراف غير مسجل', 'Missing check-out'));
    if (record && !punch && !rejected && !vacation) flags.push(tr('وقت الحضور مفقود', 'Missing check-in time'));
    if (record && ['future', 'before_joining', 'exempt'].includes(kind)) flags.push(tr('سجل خارج مدة الدوام', 'Unexpected record'));
    const eligible = punch && !rejected && (kind === 'present' || kind === 'leave');
    const closed = eligible && !!record.checkOutTime;
    const workMinutes = closed ? minutes(record.netWorkedHours, 60) : null;
    if (closed && workMinutes === null) flags.push(tr('ساعات غير صالحة', 'Invalid hours'));
    return {
      date, kind, status, record, workMinutes,
      regularMinutes: closed && workMinutes !== null ? minutes(record.regularHours, 60) : null,
      overtimeMinutes: closed && workMinutes !== null ? minutes(record.overtimeHours, 60) : null,
      lateMinutes: eligible ? minutes(record.lateMinutes) : null,
      earlyMinutes: closed ? minutes(record.earlyLeaveMinutes) : null,
      permissionMinutes: closed ? minutes(record.approvedPermissionMinutes ?? 0) : null,
      review: flags.join(' · '),
      location: punch ? attendanceWorksiteLabel(record, geofenceZones, isRtl) : '',
      requests: covering.map(({ type, status, request }) => {
        const hours = request.unit === 'hours' && Number.isFinite(request.durationUnits)
          ? request.durationUnits + ' ' + (request.durationUnits === 1 ? t.hourSingle : t.hoursUnit) : '';
        return [type, status, hours].filter(Boolean).join(' · ');
      }).join('\n'),
    };
  }

  const days = Array.from({ length }, (_, index) => dayFor(month + '-' + String(index + 1).padStart(2, '0')));
  const tasks = assignmentRows(input, first, last, name);
  const active = tasks.filter(row => !isTaskArchived(row.task));
  const hours = active.reduce((sum, row) => sum + (row.loggedHours ?? 0), 0);
  const count = (kind: EmployeeMonthDay['kind']) => days.filter(day => day.kind === kind).length;
  const sum = (key: 'workMinutes' | 'regularMinutes' | 'overtimeMinutes' | 'lateMinutes' | 'earlyMinutes' | 'permissionMinutes') =>
    days.reduce((total, day) => total + (day[key] ?? 0), 0);
  return {
    employee, month, today, isRtl, scheduleName, exempt, days, tasks, requests,
    summary: {
      present: count('present'), absent: count('absent'), missing: count('missing'), leave: count('leave'),
      remote: days.filter(day => day.kind === 'present' && remote(day.record)).length,
      review: days.filter(day => day.review).length,
      workMinutes: sum('workMinutes'), regularMinutes: sum('regularMinutes'), overtimeMinutes: sum('overtimeMinutes'),
      lateMinutes: sum('lateMinutes'), earlyMinutes: sum('earlyMinutes'), permissionMinutes: sum('permissionMinutes'),
      completed: active.filter(row => row.task.status === 'completed').length,
      loggedHours: hours ? Number(hours.toFixed(2)) : null,
    },
  };
}
