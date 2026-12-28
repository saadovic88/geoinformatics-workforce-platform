import type { AttendanceRecord } from '../types';

export const attendanceDayKey = (employeeId: string, date: string) => employeeId + '|' + date;

// Pick the same source document on every device. Keep duplicate evidence
// separate from the editable payload, so it never leaks into cloud writes.
export function attendanceDays(records: AttendanceRecord[]) {
  const days = new Map<string, AttendanceRecord>();
  const duplicates = new Set<string>();
  for (const record of records) {
    const key = attendanceDayKey(record.employeeId, record.date);
    const previous = days.get(key);
    if (previous && previous.id !== record.id) duplicates.add(key);
    if (!previous || (!previous.checkOutTime && !!record.checkOutTime) ||
      (!!previous.checkOutTime === !!record.checkOutTime &&
        (record.checkInTime < previous.checkInTime ||
          (record.checkInTime === previous.checkInTime && record.id < previous.id)))) days.set(key, record);
  }
  return { records: [...days.values()], duplicates };
}
