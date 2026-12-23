import type { AttendanceRecord, GeofenceZone, LeaveRequest } from '../types';
import { isApprovedVacationOnDate } from './leavePolicy';
import { evaluateGeofence } from './geoUtils';

const parseTime = (time?: string) => {
  if (!time || !/^\d{2}:\d{2}(?::\d{2})?$/.test(time)) return undefined;
  const [hours, minutes] = time.split(':').map(Number);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : undefined;
};

/** Recover the punch basis if an older client saved calculated leave/permit effects. */
function attendanceBeforeLeaveEffects(record: AttendanceRecord, zones: GeofenceZone[]): AttendanceRecord {
  if (record.status !== 'on_leave' && !(record.approvedPermissionMinutes && record.approvedPermissionMinutes > 0)) return record;
  const start = parseTime(record.checkInTime), end = parseTime(record.checkOutTime);
  const lateMinutes = start === undefined ? record.lateMinutes : Math.max(0, start - 570);
  const validPosition = Number.isFinite(record.checkInLatitude) && Math.abs(record.checkInLatitude!) <= 90
    && Number.isFinite(record.checkInLongitude) && Math.abs(record.checkInLongitude!) <= 180;
  const inside = validPosition && evaluateGeofence(record.checkInLatitude!, record.checkInLongitude!, zones).isInside;
  const status = record.status !== 'on_leave'
    ? ['present_inside', 'late'].includes(record.status) ? (lateMinutes > 0 ? 'late' : 'present_inside') : record.status
    : record.reviewStatus === 'rejected' ? 'absent' : record.reviewStatus === 'approved' ? 'outside_exception'
      : inside ? (lateMinutes > 0 ? 'late' : 'present_inside') : 'outside_review';
  const hours = start !== undefined && end !== undefined && Number.isFinite(record.totalDurationMinutes)
    ? calculateAttendanceHours(record.totalDurationMinutes, start, end, record.requiredDailyHours || 8) : {};
  return { ...record, ...hours, status, lateMinutes,
    earlyLeaveMinutes: end === undefined ? record.earlyLeaveMinutes : Math.max(0, 1020 - end),
    approvedPermissionMinutes: 0,
    statusNotes: record.reviewStatus === 'approved' || record.reviewStatus === 'rejected' ? record.statusNotes
      : 'Attendance recalculated from saved punches and current approvals.' };
}

export function calculateAttendanceHours(durationMinutes: number, inMinutes: number, outMinutes: number, requiredHours = 8) {
  const actualMinutes = Math.max(0, Math.floor(durationMinutes));
  const fullDay = inMinutes <= 570 && outMinutes >= 1020;
  const actualHours = actualMinutes / 60;
  const regularHours = fullDay ? requiredHours : Math.min(actualHours, requiredHours);
  const overtimeHours = fullDay ? Math.max(0, outMinutes - 1020) / 60 : Math.max(0, actualHours - requiredHours);
  const round = (value: number) => Number(value.toFixed(2));
  return { breakDurationMinutes: 0, regularHours: round(regularHours), overtimeHours: round(overtimeHours), netWorkedHours: round(fullDay ? regularHours + overtimeHours : actualHours) };
}

// Keep punches immutable: approvals are applied to the view, so changing or
// cancelling an approval immediately restores the original attendance.
export function applyApprovedPermissions(record: AttendanceRecord, requests: LeaveRequest[], zones: GeofenceZone[] = []): AttendanceRecord {
  record = attendanceBeforeLeaveEffects(record, zones);
  const approvedVacation = requests.find(request => request.employeeId === record.employeeId && isApprovedVacationOnDate(request, record.date, true));
  if (approvedVacation) {
    // Keep actual punches/hours for HR review if somebody worked during leave;
    // approved absence excuses lateness, without inventing work or overtime.
    return { ...record, status: 'on_leave', lateMinutes: 0, earlyLeaveMinutes: 0,
      statusNotes: 'Approved vacation covers this day; recorded work remains available for review.' };
  }
  const approvedRemote = requests.find((request) => request.employeeId === record.employeeId && request.status === 'approved' &&
    (request.leaveType === 'wfh' || request.leaveType === 'external_site') && request.startDate <= record.date && request.endDate >= record.date);
  // A punch can have been saved while its remote permit was approved. Derive
  // its current authorization again without rewriting the historical punch.
  const pendingLocationDecision = !record.reviewStatus || record.reviewStatus === 'pending';
  if (!approvedRemote && ['remote_approved', 'external_approved'].includes(record.status)) {
    const validPosition = Number.isFinite(record.checkInLatitude) && Math.abs(record.checkInLatitude!) <= 90
      && Number.isFinite(record.checkInLongitude) && Math.abs(record.checkInLongitude!) <= 180;
    const inside = validPosition && evaluateGeofence(record.checkInLatitude!, record.checkInLongitude!, zones).isInside;
    const reviewed = record.reviewStatus === 'approved' || record.reviewStatus === 'rejected';
    record = { ...record, status: reviewed ? (record.reviewStatus === 'approved' ? 'outside_exception' : 'absent')
        : inside ? (record.lateMinutes > 0 ? 'late' : 'present_inside') : 'outside_review',
      reviewStatus: reviewed ? record.reviewStatus : inside ? undefined : 'pending',
      statusNotes: reviewed ? record.statusNotes : inside ? 'Remote work approval no longer applies; attendance is inside the approved workplace.'
        : 'Remote work approval no longer applies; recorded attendance requires location review.' };
  }
  const originalRecord = record;
  if (approvedRemote && ['outside_review', 'present_inside', 'late', 'remote_approved', 'external_approved'].includes(record.status) && pendingLocationDecision) {
    record = { ...record, status: approvedRemote.leaveType === 'wfh' ? 'remote_approved' : 'external_approved', statusNotes: 'Approved work arrangement.', reviewStatus: undefined };
  }
  const approved = requests.filter((request) => request.employeeId === record.employeeId && request.status === 'approved' &&
    request.startDate === record.date && request.endDate === record.date && request.unit === 'hours' &&
    Number.isFinite(request.durationUnits) && request.durationUnits > 0);
  const allowance = (type: LeaveRequest['leaveType']) => Math.max(0, ...approved.filter((request) => request.leaveType === type).map((request) => Math.round(request.durationUnits * 60)));
  const lateAllowance = allowance('late_arrival');
  const earlyAllowance = allowance('early_leave');
  const hourlyAllowance = allowance('short_hourly');
  if (!lateAllowance && !earlyAllowance && !hourlyAllowance) return record;
  const start = parseTime(record.checkInTime);
  if (start === undefined) return approvedRemote ? record : originalRecord;
  const lateMinutes = Math.max(0, start - 570 - lateAllowance);
  const lateCredit = Math.min(lateAllowance, Math.max(0, start - 540));
  const end = parseTime(record.checkOutTime);
  const earlyCredit = end === undefined ? 0 : Math.min(earlyAllowance, Math.max(0, 1020 - end));
  const result: AttendanceRecord = {
    ...record,
    lateMinutes,
    earlyLeaveMinutes: end === undefined ? record.earlyLeaveMinutes : Math.max(0, 1020 - end - earlyAllowance),
    status: record.status === 'late' && lateMinutes === 0 ? 'present_inside' : record.status,
    statusNotes: record.status === 'late' && lateMinutes === 0 ? 'Approved late arrival permission.' : record.statusNotes,
    approvedPermissionMinutes: lateCredit + earlyCredit,
  };
  if (end !== undefined && Number.isFinite(record.totalDurationMinutes)) {
    const calculated = calculateAttendanceHours(record.totalDurationMinutes + lateCredit + earlyCredit, start - lateCredit, end + earlyCredit, record.requiredDailyHours || 8);
    Object.assign(result, calculated);
    // The application does not record exit and return punches for hourly
    // permissions. Credit only an existing shortfall, never overtime or hours
    // already counted by the continuously running attendance clock.
    const hourlyCredit = Math.min(hourlyAllowance, Math.max(0, Math.round(((record.requiredDailyHours || 8) - calculated.regularHours) * 60)));
    result.regularHours = Number((calculated.regularHours + hourlyCredit / 60).toFixed(2));
    result.netWorkedHours = Number((calculated.netWorkedHours + hourlyCredit / 60).toFixed(2));
    result.approvedPermissionMinutes = lateCredit + earlyCredit + hourlyCredit;
  }
  return result;
}
