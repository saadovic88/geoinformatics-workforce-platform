import test from 'node:test';
import assert from 'node:assert/strict';
import type { AttendanceRecord, GeofenceZone, LeaveRequest } from '../src/types';
import { applyApprovedPermissions, calculateAttendanceHours } from '../src/utils/attendanceHours';
import { classifyAttendanceDay } from '../src/utils/attendanceReportDay';
import { isApprovedVacationOnDate, leaveDecisionStatus } from '../src/utils/leavePolicy';

const date = '2026-12-23';
const permit = { id: 'remote', employeeId: 'person', leaveType: 'wfh', status: 'approved', unit: 'days', durationUnits: 1, startDate: date, endDate: date, approvalSteps: [] } as unknown as LeaveRequest;
const clock = (status: AttendanceRecord['status'] = 'outside_review', end = 1020) => ({ id: 'attendance', employeeId: 'person', date, checkInTime: '09:15:00', checkOutTime: `${Math.floor(end / 60)}:00:00`, checkInLatitude: 29.8258876, checkInLongitude: 31.3645385, status, totalDurationMinutes: end - 555, requiredDailyHours: 8, lateMinutes: 0, ...calculateAttendanceHours(end - 555, 555, end) } as AttendanceRecord);
const payroll = (records: AttendanceRecord[], requests: LeaveRequest[]) => classifyAttendanceDay({ date, today: date, joiningDate: '2026-01-01', exempt: false, records, requests, scheduleKnown: true, workday: true });
const headquarters: GeofenceZone = { id: 'hq', nameAr: 'المقر', nameEn: 'HQ', isActive: true, isPrimary: true, latitude: 30.0351022, longitude: 31.2175823, radiusMeters: 250 };

test('one authorized remote signature flows through attendance and payroll; reversal restores only its effects', () => {
  const raw = Object.freeze({ ...clock(), checkInTime: '10:04:02', lateMinutes: 34, employeeNote: 'Keep original note' });
  for (const leaveType of ['wfh', 'external_site'] as const) {
    const approvalSteps = [{ approverId: 'amr', approverName: 'Amr', status: 'approved' as const }, { approverId: 'badr', approverName: 'Badr', status: 'pending' as const }];
    const signed: LeaveRequest = { ...permit, leaveType, approvalSteps };
    const approved = { ...signed, status: leaveDecisionStatus(signed) };
    assert.equal(approved.status, 'approved');
    const worked = applyApprovedPermissions(raw, [approved], [headquarters]);
    assert.equal(worked.status, leaveType === 'wfh' ? 'remote_approved' : 'external_approved');
    assert.equal(worked.lateMinutes, 34, 'remote approval alone is not a late-arrival permit');
    assert.equal(worked.netWorkedHours, raw.netWorkedHours);
    assert.equal(isApprovedVacationOnDate(approved, date), false);
    assert.match(payroll([worked], [approved]), leaveType === 'wfh' ? /عمل عن بُعد/ : /عمل ميداني/);
    const reversed = { ...signed, approvalSteps: approvalSteps.map(step => ({ ...step, status: 'pending' as const })) };
    const withdrawn = { ...reversed, status: leaveDecisionStatus(reversed) };
    const reviewed = applyApprovedPermissions(worked, [withdrawn], [headquarters]);
    assert.equal(reviewed.status, 'outside_review');
    assert.equal(reviewed.lateMinutes, 34);
    assert.equal(reviewed.employeeNote, raw.employeeNote);
    assert.equal(payroll([reviewed], [withdrawn]), 'حضور يحتاج مراجعة الموقع');
    assert.equal(applyApprovedPermissions(reviewed, [approved], [headquarters]).status, worked.status);
    assert.equal(raw.status, 'outside_review');
  }
});

test('revoking an approval saved at check-in updates attendance and payroll without mutating the punch', () => {
  const raw = Object.freeze({ ...clock('remote_approved'), employeeNote: 'Retained note' });
  for (const status of ['cancelled', 'rejected', 'partially_approved', 'pending_approval'] as const) {
    const requests = [{ ...permit, status }];
    const result = applyApprovedPermissions(raw, requests, [headquarters]);
    assert.equal(result.status, 'outside_review');
    assert.equal(result.reviewStatus, 'pending');
    assert.equal(result.netWorkedHours, raw.netWorkedHours);
    assert.equal(result.checkInTime, raw.checkInTime);
    assert.equal(result.checkOutTime, raw.checkOutTime);
    assert.equal(result.employeeNote, 'Retained note');
    assert.equal(payroll([result], requests), 'حضور يحتاج مراجعة الموقع');
    assert.equal(raw.status, 'remote_approved');
    assert.equal(applyApprovedPermissions(raw, [permit], [headquarters]).status, 'remote_approved');
  }
  assert.equal(applyApprovedPermissions(raw, [], [headquarters]).status, 'outside_review');
});

test('revocation preserves inside attendance, explicit manager decisions and other valid permits', () => {
  const requests = [{ ...permit, status: 'cancelled' as const }];
  const inside = { ...clock('remote_approved'), checkInLatitude: headquarters.latitude, checkInLongitude: headquarters.longitude };
  assert.equal(applyApprovedPermissions(inside, requests, [headquarters]).status, 'present_inside');
  assert.equal(applyApprovedPermissions({ ...inside, lateMinutes: 20 }, requests, [headquarters]).status, 'late');
  const unknown = { ...inside, checkInLatitude: undefined, checkInLongitude: undefined, distanceMeters: 10 };
  assert.equal(applyApprovedPermissions(unknown, requests, [headquarters]).status, 'outside_review');
  const rejected = { ...clock('absent'), reviewStatus: 'rejected' as const };
  assert.equal(applyApprovedPermissions(rejected, requests, [headquarters]).status, 'absent');
  const reviewed = { ...clock('outside_exception'), reviewStatus: 'approved' as const };
  assert.equal(applyApprovedPermissions(reviewed, requests, [headquarters]).status, 'outside_exception');
  assert.equal(applyApprovedPermissions({ ...clock('remote_approved'), reviewStatus: 'approved' }, requests, [headquarters]).status, 'outside_exception');
  assert.equal(applyApprovedPermissions({ ...clock('remote_approved'), reviewStatus: 'rejected' }, requests, [headquarters]).status, 'absent');
  assert.equal(applyApprovedPermissions(clock('remote_approved'), [...requests, { ...permit, id: 'other-valid' }], [headquarters]).status, 'remote_approved');
  assert.equal(applyApprovedPermissions(clock('remote_approved'), [{ ...permit, leaveType: 'external_site' }], [headquarters]).status, 'external_approved');
});

test('off-site approved remote work reaches payroll as a worked day with full hours, overtime and no vacation', () => {
  const original = Object.freeze(clock());
  const worked = applyApprovedPermissions(original, [permit]);
  assert.equal(worked.status, 'remote_approved');
  assert.equal(worked.regularHours, 8);
  assert.equal(worked.netWorkedHours, 8);
  assert.equal(worked.breakDurationMinutes, 0);
  assert.equal(payroll([worked], [permit]), 'عمل عن بُعد — حضور مسجل');
  assert.equal(isApprovedVacationOnDate(permit, date), false);
  assert.equal(original.status, 'outside_review');
  const overtime = applyApprovedPermissions(clock('outside_review', 1080), [permit]);
  assert.equal(overtime.overtimeHours, 1);
  assert.equal(overtime.netWorkedHours, 9);
});

test('approval after a punch relabels legacy inside/late records without changing hours or lateness', () => {
  for (const status of ['present_inside', 'late'] as const) {
    const raw = { ...clock(status), lateMinutes: 35 };
    const worked = applyApprovedPermissions(raw, [permit]);
    assert.equal(worked.status, 'remote_approved');
    assert.equal(worked.netWorkedHours, raw.netWorkedHours);
    assert.equal(worked.lateMinutes, 35);
  }
});

test('an approved remote permit never fabricates punches and unrelated/unapproved permits never excuse off-site attendance', () => {
  assert.equal(payroll([], [permit]), 'تصريح عمل معتمد — الحضور غير مسجل ويحتاج مراجعة');
  const raw = clock();
  for (const status of ['pending_approval', 'partially_approved', 'rejected', 'cancelled'] as const) {
    assert.equal(applyApprovedPermissions(raw, [{ ...permit, status }]).status, 'outside_review');
  }
  assert.equal(applyApprovedPermissions(raw, [{ ...permit, employeeId: 'another' }]).status, 'outside_review');
  assert.equal(applyApprovedPermissions(raw, [{ ...permit, startDate: '2026-12-24', endDate: '2026-12-24' }]).status, 'outside_review');
  assert.equal(applyApprovedPermissions({ ...raw, status: 'absent', reviewStatus: 'rejected' }, [permit]).status, 'absent');
});
