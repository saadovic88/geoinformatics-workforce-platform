import type { AttendanceRecord } from '../types';

export function attendancePosition(record: AttendanceRecord) {
  const valid = (lat: unknown, lon: unknown) => typeof lat === 'number' && typeof lon === 'number'
    && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  if (valid(record.checkInLatitude, record.checkInLongitude)) return { latitude: record.checkInLatitude!, longitude: record.checkInLongitude!, later: false };
  if (record.locationVerification && valid(record.locationVerification.latitude, record.locationVerification.longitude)) {
    return { ...record.locationVerification, later: true };
  }
  return null;
}

export function attendanceNewestFirst(a: AttendanceRecord, b: AttendanceRecord) {
  const time = (value: string) => {
    const [hour, minute, second = 0] = (value || '').split(':').map(Number);
    return Number.isFinite(hour) && Number.isFinite(minute) && Number.isFinite(second) ? hour * 3600 + minute * 60 + second : -1;
  };
  return b.date.localeCompare(a.date) || time(b.checkInTime) - time(a.checkInTime) || b.id.localeCompare(a.id);
}
