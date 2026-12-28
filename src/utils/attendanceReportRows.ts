import type { AttendanceRecord, GeofenceZone } from '../types';
import { attendanceNewestFirst } from './attendanceMap';
import { displayedAttendanceStatus } from './geoUtils';

export type AttendanceReport = 'daily_attendance' | 'timesheet' | 'overtime' | 'late_early' | 'geofence_exceptions';

export function attendanceReportRows(records: AttendanceRecord[], zones: GeofenceZone[], report: AttendanceReport, period: string) {
  return records.filter(record => {
    if (report === 'daily_attendance') return record.date === period;
    if (!period || !record.date.startsWith(period + '-')) return false;
    if (report === 'overtime') return Number.isFinite(record.overtimeHours) && record.overtimeHours > 0;
    if (report === 'late_early') return record.lateMinutes > 0 || record.earlyLeaveMinutes > 0;
    if (report === 'geofence_exceptions') {
      const status = displayedAttendanceStatus(record, zones);
      return status === 'outside_review' || status === 'outside_exception' || record.reviewStatus === 'rejected';
    }
    return true;
  }).sort(attendanceNewestFirst);
}
