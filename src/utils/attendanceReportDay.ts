import type { AttendanceRecord, LeaveRequest } from '../types';
import { isApprovedVacationOnDate } from './leavePolicy';

/** Payroll classification never treats a partial vacation as a whole excused day. */
export function classifyAttendanceDay(options: {
  date: string;
  today: string;
  joiningDate: string;
  exempt: boolean;
  records: AttendanceRecord[];
  requests: LeaveRequest[];
  holidayName?: string;
  scheduleKnown: boolean;
  workday: boolean;
}) {
  const { date, today, joiningDate, exempt, records, requests, holidayName, scheduleKnown, workday } = options;
  const approved = requests.filter(request => request.status === 'approved' && request.startDate <= date && request.endDate >= date);
  const vacation = approved.find(request => isApprovedVacationOnDate(request, date, true))
    || approved.find(request => isApprovedVacationOnDate(request, date));
  const partialVacation = vacation && vacation.durationUnits < 1;
  const work = approved.find(request => ['wfh', 'external_site'].includes(request.leaveType));
  if (exempt) return 'غير خاضع للحضور';
  if (records.length > 1) return 'سجلات متعددة — مراجعة';
  if (records.length) {
    if (partialVacation) return 'حضور مع إجازة جزئية معتمدة — مراجعة الساعات';
    if (vacation) return 'حضور أثناء إجازة معتمدة — مراجعة';
    if (!work && records.some(record => record.status === 'outside_review')) return 'حضور يحتاج مراجعة الموقع';
    if (work) return work.leaveType === 'wfh' ? 'عمل عن بُعد — حضور مسجل' : 'عمل ميداني — حضور مسجل';
    return 'حضور مسجل';
  }
  if (date > today) return 'مستقبلي';
  if (date < joiningDate) return 'قبل تاريخ الالتحاق';
  if (partialVacation) return 'إجازة جزئية معتمدة — الحضور المتبقي يحتاج مراجعة';
  if (vacation) return 'إجازة معتمدة';
  if (work) return 'تصريح عمل معتمد — الحضور غير مسجل ويحتاج مراجعة';
  if (holidayName) return `عطلة: ${holidayName}`;
  if (!scheduleKnown) return 'الدوام غير محدد — مراجعة';
  return workday ? 'لا يوجد سجل — مراجعة الغياب' : 'راحة أسبوعية';
}
