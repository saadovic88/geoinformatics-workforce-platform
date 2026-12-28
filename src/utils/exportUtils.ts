import { attendanceWorksiteLabel } from './attendanceWorksite';
import { departmentNames } from './departments';
import { User, AttendanceRecord, LeaveRequest, LeaveBalance, Task, MonthlyKPIRecord, GeofenceZone } from '../types';

import type { Table as WordTable } from 'docx';

type ExportCell = string | number | boolean | null | undefined;

const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

// Only fetch the office libraries when a file is requested. If a cached
// tab is offline, retain all on-screen data and let the user retry.
async function loadExporter<T>(load: () => Promise<T>): Promise<T | null> {
  try { return await load(); }
  catch {
    window.alert(document.documentElement.lang === 'ar'
      ? 'تعذّر تحميل أداة التصدير. راجع الاتصال وحاول مرة أخرى.'
      : 'Could not load the export tools. Check your connection and try again.');
    return null;
  }
}

/** A real .xlsx export with readable headings, widths, filters and Arabic-safe text. */
export async function exportToExcel(filename: string, headers: string[], rows: ExportCell[][], sheetName = 'Report', summary?: ExportCell[][]) {
  const XLSX = await loadExporter(() => import('xlsx'));
  if (!XLSX) return;
  const workbook = XLSX.utils.book_new();
  if (summary) {
    const overview = XLSX.utils.aoa_to_sheet(summary);
    overview['!cols'] = [{ wch: 28 }, { wch: 45 }];
    overview['!views'] = [{ rightToLeft: true }];
    XLSX.utils.book_append_sheet(workbook, overview, 'ملخص الشهر');
  }
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  sheet['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { c: 0, r: 0 }, e: { c: Math.max(0, headers.length - 1), r: rows.length } }) };
  sheet['!cols'] = headers.map((header, index) => ({
    wch: Math.min(42, Math.max(13, header.length + 3, ...rows.slice(0, 250).map((row) => String(row[index] ?? '').length + 2))),
  }));
  sheet['!views'] = [{ rightToLeft: true, state: 'frozen', ySplit: 1 }];
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName.slice(0, 31));
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx', compression: true });
  downloadBlob(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${filename}.xlsx`);
}

const cleanFilePart = (value: string) => value.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '') || 'employee';
/** Downloads a complete employee file as an editable Word document. */
export async function exportIndividualEmployeeDossierWord(
  user: User,
  attendance: AttendanceRecord[],
  leaves: LeaveRequest[],
  balances: LeaveBalance[],
  tasks: Task[],
  kpi?: MonthlyKPIRecord | MonthlyKPIRecord[],
  zones?: GeofenceZone[],
) {
  const word = await loadExporter(() => import('docx'));
  if (!word) return;
  const { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } = word;
  const detailCell = (value: ExportCell) => new TableCell({ children: [new Paragraph({ children: [new TextRun(String(value ?? '—'))] })] });
  const detailTable = (headers: string[], rows: ExportCell[][]) => new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ children: headers.map((header) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: header, bold: true })] })] })) }),
      ...(rows.length ? rows : [headers.map((_, index) => index === 0 ? 'لا توجد بيانات' : '—')]).map((row) => new TableRow({ children: row.map(detailCell) })),
    ],
  });
  const evaluations = (Array.isArray(kpi) ? kpi : kpi ? [kpi] : []).slice().sort((a, b) => b.year - a.year || b.month - a.month);
  const section = (title: string, content: WordTable) => [
    new Paragraph({ spacing: { before: 260, after: 120 }, children: [new TextRun({ text: title, bold: true, size: 26, color: '163A70' })] }),
    content,
  ];
  const document = new Document({
    sections: [{
      properties: { page: { margin: { top: 720, bottom: 720, left: 720, right: 720 } } },
      children: [
        new Paragraph({ alignment: 'center', spacing: { after: 120 }, children: [new TextRun({ text: 'GEOINFORMATICS | Employee Detail Report', bold: true, size: 30, color: '163A70' })] }),
        new Paragraph({ alignment: 'center', spacing: { after: 280 }, children: [new TextRun({ text: `${user.nameEn} — ${user.employeeCode}`, bold: true, size: 24 })] }),
        ...section('Employee profile | بيانات الموظف', detailTable(['Field', 'Details'], [
          ['الاسم', `${user.nameAr} / ${user.nameEn}`], ['الكود الوظيفي', user.employeeCode], ['المسمى الوظيفي', `${user.jobTitleAr} / ${user.jobTitleEn}`],
          ['القسم', departmentNames(user, true)], ['البريد الإلكتروني', user.email], ['الهاتف', user.phone], ['تاريخ الالتحاق', user.joiningDate], ['الحالة', user.status],
        ])),
        ...section('Leave balances | أرصدة الإجازات', detailTable(['Type', 'Entitled', 'Used', 'Pending', 'Remaining'], balances.map((balance) => [balance.leaveType, balance.entitlement, balance.used, balance.pending, balance.remaining]))),
        ...section('Leave requests | طلبات الإجازات', detailTable(['Type', 'From', 'To', 'Duration', 'Status', 'Reason'], leaves.map((leave) => [leave.leaveType, leave.startDate, leave.endDate, `${leave.durationUnits} ${leave.unit}`, leave.status, leave.reason]))),
        ...section('Tasks | المهام', detailTable(['Project', 'Task', 'Start', 'Due', 'Status', 'Progress', 'Hours'], tasks.map((task) => [task.projectName, task.title, task.startDate, task.dueDate, task.status, `${task.progressPercent}%`, `${task.actualHours} / ${task.estimatedHours}`]))),
        ...section('Attendance | الحضور والانصراف', detailTable(['Date', 'In', 'Out', 'Hours', 'Overtime', 'Late min', 'Status', 'Employee note', ...(zones ? ['Attendance location | موقع الحضور'] : [])], attendance.map((record) => [record.date, record.checkInTime, record.checkOutTime || '—', record.netWorkedHours, record.overtimeHours, record.lateMinutes, record.status, record.employeeNote || '—', ...(zones ? [attendanceWorksiteLabel(record, zones)] : [])]))),
        ...section('KPI evaluations | تقييمات الأداء', detailTable(['Period', 'Attendance', 'Work', 'Behavior', 'Development', 'Total', 'Reviewer'], evaluations.map((item) => [`${item.month}/${item.year}`, item.attendanceScore.scoreOutOfWeight, item.workScore.scoreOutOfWeight, item.behaviorScore.scoreOutOfWeight, item.selfDevScore.scoreOutOfWeight, `${item.totalScore}%`, item.reviewedBy || '—']))),
      ],
    }],
  });
  downloadBlob(await Packer.toBlob(document), `Employee_Detail_${user.employeeCode}_${cleanFilePart(user.nameEn)}.docx`);
}

/**
 * Exports tabular data to CSV with UTF-8 BOM to properly display Arabic characters in Excel
 */
export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const processCell = (cell: string | number) => {
    const stringified = String(cell ?? '').replace(/"/g, '""');
    return `"${stringified}"`;
  };

  const csvContent =
    '\uFEFF' + // UTF-8 BOM for Excel Arabic support
    [
      headers.map(processCell).join(','),
      ...rows.map((row) => row.map(processCell).join(',')),
    ].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports full data object as formatted JSON file
 */
export function exportToJSON(filename: string, data: any) {
  const jsonContent = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports comprehensive, multi-section 360° individual employee career dossier to CSV
 */
export function exportIndividualEmployeeDossierCSV(
  user: User,
  attendance: AttendanceRecord[],
  leaves: LeaveRequest[],
  balances: LeaveBalance[],
  tasks: Task[],
  kpi?: MonthlyKPIRecord
) {
  const safeStr = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines: string[] = [];

  // SECTION 1: Personal & Employment Details
  lines.push('\uFEFF=== GEOINFORMATICS WORKFORCE DOSSIER ===');
  lines.push(`Employee Name (AR),${safeStr(user.nameAr)}`);
  lines.push(`Employee Name (EN),${safeStr(user.nameEn)}`);
  lines.push(`Employee Code,${safeStr(user.employeeCode)}`);
  lines.push(`Job Title,${safeStr(user.jobTitleEn)} (${safeStr(user.jobTitleAr)})`);
  lines.push(`Department,${safeStr(departmentNames(user, false))}`);
  lines.push(`Role,${safeStr(user.roleId)}`);
  lines.push(`Email Address,${safeStr(user.email)}`);
  lines.push(`Phone Number,${safeStr(user.phone)}`);
  lines.push(`Joining Date,${safeStr(user.joiningDate)}`);
  lines.push(`Status,${safeStr(user.status)}`);
  lines.push('');

  // SECTION 2: Leave Balances
  lines.push('=== LEAVE BALANCES (أرصدة الإجازات) ===');
  lines.push('Leave Type,Entitlement,Used Days,Pending Requests,Remaining Days,Unit');
  balances.forEach((b) => {
    lines.push(`${safeStr(b.leaveType)},${b.entitlement},${b.used},${b.pending},${b.remaining},${b.unit}`);
  });
  lines.push('');

  // SECTION 3: Recent Leave Requests
  lines.push('=== LEAVE & WFH REQUESTS (طلبات الإجازات والعمل عن بعد) ===');
  lines.push('ID,Type,Start Date,End Date,Units,Reason,Omar Status,Ghada Status,Final Status');
  leaves.forEach((l) => {
    const omarStatus = l.approvalSteps[0]?.status ?? 'n/a';
    const ghadaStatus = l.approvalSteps[1]?.status ?? 'n/a';
    lines.push(
      `${safeStr(l.id)},${safeStr(l.leaveType)},${safeStr(l.startDate)},${safeStr(l.endDate)},${l.durationUnits} ${safeStr(l.unit)},${safeStr(l.reason)},${safeStr(omarStatus)},${safeStr(ghadaStatus)},${safeStr(l.status)}`
    );
  });
  lines.push('');

  // SECTION 4: Assigned Spatial Projects & Tasks
  lines.push('=== ASSIGNED GIS & REMOTE SENSING TASKS (المهام ومشاريع GIS) ===');
  lines.push('Task ID,Project Name,Title,Priority,Status,Due Date,Progress (%),Est Hours,Logged Hours,Quality Score');
  tasks.forEach((t) => {
    lines.push(
      `${safeStr(t.id)},${safeStr(t.projectName)},${safeStr(t.title)},${safeStr(t.priority)},${safeStr(t.status)},${safeStr(t.dueDate)},${t.progressPercent}%,${t.estimatedHours},${t.actualHours},${t.reviewScore ?? 'N/A'}`
    );
  });
  lines.push('');

  // SECTION 5: Attendance Summary & Logs
  lines.push('=== ATTENDANCE RECORDS (سجلات الحضور والانصراف) ===');
  lines.push('Date,Check In,Check Out,Status,Notes,Net Hours,Required Hours,Overtime Hours');
  attendance.forEach((a) => {
    lines.push(
      `${safeStr(a.date)},${safeStr(a.checkInTime)},${safeStr(a.checkOutTime || '--')},${safeStr(a.status)},${safeStr(a.statusNotes || 'Standard')},${a.netWorkedHours},${a.requiredDailyHours},${a.overtimeHours}`
    );
  });
  lines.push('');

  // SECTION 6: KPI Performance Evaluation
  if (kpi) {
    lines.push('=== KPI PERFORMANCE EVALUATION (تقييم الأداء الشامل) ===');
    lines.push(`Month,${kpi.month}/${kpi.year}`);
    lines.push(`Total KPI Score,${kpi.totalScore}%`);
    lines.push(`Attendance & Punctuality (Weight 20%),Score: ${kpi.attendanceScore.scoreOutOfWeight} / 20`);
    lines.push(`Work Output & Deliverables (Weight 40%),Score: ${kpi.workScore.scoreOutOfWeight} / 40`);
    lines.push(`Professional Behavior & Teamwork (Weight 20%),Score: ${kpi.behaviorScore.scoreOutOfWeight} / 20`);
    lines.push(`Self-Development & Skill Growth (Weight 20%),Score: ${kpi.selfDevScore.scoreOutOfWeight} / 20`);
    lines.push(`Manager Review Notes,${safeStr(kpi.workScore.managerNotes || 'Exceeds standard spatial production targets.')}`);
  }

  const csvContent = lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `Dossier_${user.employeeCode}_${user.nameEn.replace(/\s+/g, '_')}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Triggers clean browser print dialog with styled printable sheet
 */
export function triggerPrintReport() {
  window.print();
}
