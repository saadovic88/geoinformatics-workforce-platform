import type { AttendanceRecord, GeofenceZone } from '../types';
import { attendancePosition } from './attendanceMap';
import { calculateHaversineDistanceMeters } from './geoUtils';

/** Uses the same saved-location evidence as the table, map and export. */
export function matchesAttendanceWorksiteFilter(record: AttendanceRecord, zones: GeofenceZone[], filter: string) {
  if (filter === 'all') return true;
  const site = attendanceWorksite(record, zones);
  return filter.startsWith('site:') ? !!site.zone && filter === `site:${site.zone.id}` : filter === site.state;
}

export function attendanceWorksite(record: AttendanceRecord, zones: GeofenceZone[]) {
  const position = attendancePosition(record);
  if (!position) return { state: 'unknown' as const, zone: undefined, nearestZone: undefined, distanceMeters: undefined, source: undefined, capturedAt: undefined };
  const candidates = zones.filter(zone => zone.isActive && Number.isFinite(zone.latitude) && Math.abs(zone.latitude) <= 90
    && Number.isFinite(zone.longitude) && Math.abs(zone.longitude) <= 180 && Number.isFinite(zone.radiusMeters) && zone.radiusMeters > 0)
    .map(zone => ({ zone, distance: calculateHaversineDistanceMeters(position.latitude, position.longitude, zone.latitude, zone.longitude) }))
    .sort((a, b) => a.distance - b.distance || a.zone.id.localeCompare(b.zone.id));
  // The nearest center may be outside its small radius while a second site contains the point.
  const match = candidates.find(item => item.distance <= item.zone.radiusMeters);
  return { state: match ? 'matched' as const : 'outside' as const, zone: match?.zone,
    nearestZone: candidates[0]?.zone, distanceMeters: (match || candidates[0])?.distance,
    source: position.later ? 'later_verification' as const : 'check_in' as const,
    capturedAt: position.later ? record.locationVerification?.capturedAt : record.checkInAt };
}

export function attendanceWorksiteLabel(record: AttendanceRecord, zones: GeofenceZone[], isRtl = true) {
  const result = attendanceWorksite(record, zones);
  if (result.zone) {
    const name = isRtl ? result.zone.nameAr || result.zone.nameEn : result.zone.nameEn || result.zone.nameAr;
    return result.source === 'later_verification' ? `${isRtl ? 'تحقق لاحق' : 'Later verification'}: ${name}` : name;
  }
  const location = result.state === 'unknown' ? (isRtl ? 'الموقع غير متاح' : 'Location unavailable')
    : (isRtl ? 'خارج المواقع المسجلة' : 'Outside registered sites');
  const work = record.status === 'remote_approved' ? (isRtl ? 'عمل عن بُعد معتمد' : 'Approved remote work')
    : record.status === 'external_approved' ? (isRtl ? 'عمل ميداني معتمد' : 'Approved field work') : '';
  const label = work ? `${work} — ${location}` : location;
  return result.source === 'later_verification' ? `${isRtl ? 'تحقق لاحق' : 'Later verification'}: ${label}` : label;
}
