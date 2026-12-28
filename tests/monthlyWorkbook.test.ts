import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { INITIAL_USERS } from '../src/data/seedData';
import { buildEmployeeMonth, type EmployeeMonthInput } from '../src/utils/employeeMonth';
import { buildEmployeeWorkbook } from '../src/utils/monthlyWorkbook';

const employee = { ...INITIAL_USERS.find(u => u.employeeCode === 'GEO-008')!, joiningDate: '2024-01-01' };
const firstDay = '2026-12-01';
// ExcelJS reads [h]:mm cells as dates relative to the Excel serial epoch.
const minutes = (value: unknown) => {
  assert.ok(value instanceof Date);
  return (value.getTime() - Date.UTC(1899, 11, 30)) / 60000;
};
const data: EmployeeMonthInput = {
  employee, users: [employee], month: '2026-12', today: '2026-12-07', isRtl: true,
  geofenceZones: [], workSchedules: [], holidays: [], duplicateAttendanceDays: new Set(),
  attendanceRecords: Array.from({ length: 4 }, (_, i) => ({
    id: 'day' + i, employeeId: employee.id, date: '2026-12-0' + (i + 1), checkInTime: '10:00:00', checkOutTime: '17:05:00',
    status: i ? 'present_inside' : 'remote_approved', source: 'manual', totalDurationMinutes: 425, breakDurationMinutes: 0,
    netWorkedHours: 8.08, requiredDailyHours: 8, regularHours: 8, overtimeHours: .08,
    lateMinutes: 0, earlyLeaveMinutes: 0, approvedPermissionMinutes: 60, employeeNote: '=1+1',
  })),
  tasks: [{
    id: 'shared', creatorId: 'sys_admin', assigneeIds: [employee.id, 'other'], priority: 'high', status: 'completed',
    title: 'Shared', projectName: 'Site map', description: 'Notes', departmentId: 'gis', estimatedHours: 6, actualHours: 32,
    startDate: firstDay, dueDate: '2026-12-02', completedAt: '2026-12-01T23:10:00Z', deadlineTime: '17:00',
    progressPercent: 100, subtasks: [], attachments: [], comments: [],
    activityLogs: [
      { id: 'mine', userId: employee.id, timestamp: firstDay, action: 'Logged 2.5 working hours' },
      { id: 'else', userId: 'other', timestamp: firstDay, action: 'Logged 8 working hours' },
    ],
  }],
  leaveRequests: [{
    id: 'r', employeeId: employee.id, leaveType: 'late_arrival', startDate: firstDay, endDate: firstDay, createdAt: firstDay,
    reason: 'Follow-up', unit: 'hours', durationUnits: 1, status: 'approved', approvalSteps: [],
  }],
};

for (const isRtl of [true, false]) test('monthly Excel preserves filters, typed time, dates and formulas ' + (isRtl ? 'AR' : 'EN'), async () => {
  const report = buildEmployeeMonth({ ...data, isRtl });
  const original = buildEmployeeWorkbook(report);
  const saved = new ExcelJS.Workbook();
  await saved.xlsx.load(await original.xlsx.writeBuffer());
  assert.equal(saved.worksheets.length, 5);
  const [summary, shifts, tasks, requests, details] = saved.worksheets;
  for (const sheet of saved.worksheets) {
    assert.equal(!!sheet.views[0].rightToLeft, isRtl);
    assert.equal(sheet.views[0].state, 'frozen');
    assert.equal(sheet.pageSetup.fitToWidth, 1);
    if (sheet !== summary) assert.ok(sheet.autoFilter);
  }
  assert.equal(summary.getCell('A7').result, 4);
  assert.equal(summary.getCell('C7').result, 1);
  assert.equal(summary.getCell('G12').result, report.summary.review);
  assert.equal(summary.getCell('E10').numFmt, '[h]:mm');
  assert.equal(summary.getCell('E10').formula, "SUM('" + shifts.name + "'!I4:I34)");
  assert.equal(minutes(summary.getCell('E10').result), 32 * 60 + 20);
  assert.equal(minutes(summary.getCell('G10').result), 4 * 60);
  assert.equal(summary.getCell('E15').result, 1);
  assert.equal(minutes(summary.getCell('G15').result), 150);
  assert.equal(shifts.rowCount, 34);
  assert.equal(shifts.getCell('A4').type, ExcelJS.ValueType.Date);
  assert.equal(shifts.getCell('E4').numFmt, 'hh:mm:ss');
  assert.equal(minutes(shifts.getCell('N4').value), 8 * 60);
  assert.equal(minutes(shifts.getCell('O4').value), 0);
  assert.equal(shifts.getCell('I8').value, null);
  assert.equal(tasks.getCell('H4').value, 1);
  assert.equal(tasks.getCell('H4').numFmt, '0%');
  assert.equal(minutes(tasks.getCell('I4').value), 150);
  assert.equal(tasks.getCell('L4').value, isRtl ? 'إدارة المنصة' : 'Platform management');
  assert.equal((tasks.getCell('G4').value as Date).toISOString().slice(0, 10), '2026-12-02');
  assert.equal(requests.getCell('I4').value, 'Follow-up');
  assert.equal(details.getCell('C4').type, ExcelJS.ValueType.String);
  assert.equal(details.getCell('C4').value, '=1+1');
  assert.equal(details.getCell('D4').value, 'Shared');
  assert.equal(minutes(details.getCell('E4').value), 150);
  assert.equal(details.getCell('E5').value, null);
});

test('empty months and attendance-exempt users have no invented hours or completion rates', () => {
  const employee = INITIAL_USERS.find(u => u.employeeCode === 'GEO-001')!;
  const report = buildEmployeeMonth({ ...data, employee, tasks: [], isRtl: false });
  const [summary, shifts, tasks, requests] = buildEmployeeWorkbook(report).worksheets;
  assert.equal(summary.getCell('A7').value, '—');
  assert.equal(summary.getCell('E10').value, '—');
  assert.equal(summary.getCell('E15').value, '—');
  assert.equal(shifts.getCell('E4').value, null);
  assert.equal(tasks.getCell('A4').value, 'No records in this period');
  assert.equal(requests.getCell('A4').value, 'No records in this period');
});
