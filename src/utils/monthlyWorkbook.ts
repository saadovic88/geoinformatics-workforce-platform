import ExcelJS from 'exceljs';
import type { EmployeeMonth, EmployeeMonthDay } from './employeeMonth';
import { departmentNames } from './departments';
import { isTaskArchived, toCompanyCalendarDate } from './taskWorkflow';

type Field = string | number | boolean | null | undefined;
type Column = [title: string, width: number, format?: string];
const navy = 'FF102E49', blue = 'FF2E6186', teal = 'FF08796B', white = 'FFFFFFFF';
const pale = 'FFE9F2F8', paper = 'FFF6F9FC', ink = 'FF173953', grey = 'FF506878';
const warning = 'FF934405', amber = 'FFFFF2DC', mint = 'FFE1F6EF';
const duration = '[h]:mm', dateFormat = 'yyyy-mm-dd', timeFormat = 'hh:mm:ss';
const elapsed = (minutes: number | null) => minutes == null ? null : minutes / 1440;

function style(cell: ExcelJS.Cell, bg: string, fg: string, size = 11, bold = false) {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
  cell.font = { name: 'Arial', size, bold, color: { argb: fg } };
  cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
}

function band(sheet: ExcelJS.Worksheet, row: number, start: number, end: number,
  text: ExcelJS.CellValue, bg: string, fg: string, height: number, size = 11, bold = true) {
  if (end > start) sheet.mergeCells(row, start, row, end);
  const cell = sheet.getCell(row, start);
  cell.value = text;
  style(cell, bg, fg, size, bold);
  sheet.getRow(row).height = height;
  return cell;
}

function page(book: ExcelJS.Workbook, name: string, rtl: boolean, color: string, frozenRows: number, frozenColumns = 0) {
  const sheet = book.addWorksheet(name, {
    properties: { tabColor: { argb: color } },
    views: [{ state: 'frozen', xSplit: frozenColumns, ySplit: frozenRows, rightToLeft: rtl, showGridLines: false }],
    pageSetup: {
      paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      horizontalCentered: true, printTitlesRow: '1:' + frozenRows,
      margins: { left: .3, right: .3, top: .45, bottom: .5, header: .2, footer: .2 },
    },
    headerFooter: { oddFooter: '&LGeoinformatics&C&A&R&P / &N' },
  });
  return sheet;
}

// Store dates and clocks as Excel values. Never interpret employee-entered text as a formula.
function put(cell: ExcelJS.Cell, value: Field, format?: string) {
  if (format === '@' && typeof value === 'string') {
    cell.value = value || null;
  } else if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))) {
    cell.value = new Date(value + 'T00:00:00Z');
    cell.numFmt = dateFormat;
  } else if (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) {
    const [hh, mm, ss = 0] = value.split(':').map(Number);
    cell.value = (hh * 3600 + mm * 60 + ss) / 86400;
    cell.numFmt = timeFormat;
  } else {
    cell.value = (typeof value === 'number' && !Number.isFinite(value)) || value === '' ? null : value ?? null;
    if (format) cell.numFmt = format;
  }
}

function table(sheet: ExcelJS.Worksheet, columns: Column[], rows: Field[][], caption: string, subtitle: string, rtl: boolean) {
  const count = columns.length;
  band(sheet, 1, 1, count, caption, navy, white, 34, 15);
  band(sheet, 2, 1, count, subtitle, pale, ink, 30, 11, false);
  columns.forEach(([label, width], i) => {
    sheet.getColumn(i + 1).width = width;
    const cell = sheet.getCell(3, i + 1);
    cell.value = label;
    style(cell, blue, white, 10, true);
  });
  sheet.getRow(3).height = 40;
  rows.forEach((row, index) => {
    const line = sheet.getRow(index + 4);
    let lines = 1;
    columns.forEach(([, width, format], i) => {
      const cell = line.getCell(i + 1);
      style(cell, index % 2 ? paper : white, i ? ink : blue, 10, !i);
      const value = row[i];
      put(cell, value, format);
      if (typeof value === 'string' && !cell.numFmt) {
        lines = Math.max(lines, value.split('\n').reduce((n, part) => n + Math.max(1, Math.ceil(part.length / (width * .8))), 0));
        if (width >= 25) cell.alignment = { ...cell.alignment, horizontal: rtl ? 'right' : 'left', indent: 1 };
      }
    });
    line.height = Math.min(400, 12 + lines * 16);
  });
  if (rows.length) {
    sheet.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + rows.length, column: count } };
  } else {
    band(sheet, 4, 1, count, rtl ? 'لا توجد سجلات في هذه الفترة' : 'No records in this period', paper, grey, 38);
  }
  sheet.pageSetup.printArea = 'A1:' + sheet.getCell(Math.max(4, rows.length + 3), count).address;
}

async function save(book: ExcelJS.Workbook, filename: string) {
  const bytes = await book.xlsx.writeBuffer();
  const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const link = document.createElement('a');
  link.download = filename.replace(/[\\/:*?"<>|]/g, '_') + '.xlsx';
  link.href = URL.createObjectURL(blob);
  document.body.appendChild(link);
  try { link.click(); } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
}

export async function downloadTable(filename: string, headers: string[], rows: Field[][], name: string, formats?: (string | undefined)[]) {
  const book = new ExcelJS.Workbook();
  const rtl = headers.some(h => /[\u0600-\u06ff]/.test(h));
  const sheet = page(book, name.slice(0, 31), rtl, blue, 3, 1);
  const columns: Column[] = headers.map((header, i) => [header,
    Math.min(40, Math.max(15, header.length + 4, ...rows.slice(0, 250).map(r => String(r[i] ?? '').length + 4))), formats?.[i]]);
  table(sheet, columns, rows, 'GEOINFORMATICS    /    ' + name, (rtl ? 'عدد السجلات  ' : 'Records  ') + rows.length, rtl);
  await save(book, filename);
}

export async function downloadEmployeeMonth(report: EmployeeMonth) {
  await save(buildEmployeeWorkbook(report), 'Geoinformatics_' + report.employee.employeeCode + '_' + report.month);
}

export function buildEmployeeWorkbook(report: EmployeeMonth) {
  const { employee, isRtl: rtl, days, tasks, requests, summary: totals, exempt } = report;
  const tr = (ar: string, en: string) => rtl ? ar : en;
  const book = new ExcelJS.Workbook();
  book.creator = 'Geoinformatics';
  book.calcProperties.fullCalcOnLoad = true;
  const overview = page(book, tr('ملخص الشهر', 'Summary'), rtl, navy, 3);
  const shifts = page(book, tr('الحضور والانصراف', 'Attendance'), rtl, teal, 3, 1);
  const assignments = page(book, tr('المهام', 'Tasks'), rtl, blue, 3, 1);
  const approvals = page(book, tr('الطلبات', 'Requests'), rtl, 'FF665893', 3, 1);
  const notes = page(book, tr('تفاصيل الأيام', 'Daily notes'), rtl, 'FFAC682B', 3, 1);
  const name = tr(employee.nameAr, employee.nameEn) || employee.nameEn || employee.nameAr;
  const identity = [name, employee.employeeCode, report.month].join('    ·    ');
  const title = (sheet: ExcelJS.Worksheet) => sheet.name + '     /     ' + identity;

  const labels: Record<EmployeeMonthDay['kind'], string> = {
    present: tr('حضور', 'Present'), absent: tr('غياب مؤكد', 'Absent'), leave: tr('إجازة', 'Leave'),
    missing: tr('بلا تسجيل', 'Missing'), pending: tr('لم يبدأ', 'Pending'), off: tr('عطلة', 'Off'),
    exempt: tr('معفى', 'Exempt'), before_joining: tr('قبل الالتحاق', 'Before joining'), future: tr('يوم قادم', 'Upcoming'),
  };
  const weekday = new Intl.DateTimeFormat(rtl ? 'ar-EG' : 'en-GB', { weekday: 'long', timeZone: 'UTC' });
  const remote = tr('عن بُعد أو ميداني', 'Remote or field');
  const workingMode = (day: EmployeeMonthDay) => day.kind === 'present' &&
    (day.record?.status === 'remote_approved' || day.record?.status === 'external_approved') ? remote : labels[day.kind];
  table(shifts, [
    [tr('التاريخ', 'Date'), 15], [tr('اليوم', 'Day'), 14], [tr('التصنيف', 'Category'), 19], [tr('حالة التسجيل', 'Punch status'), 27],
    [tr('حضور', 'Check-in'), 13], [tr('انصراف', 'Check-out'), 13],
    [tr('أساسي', 'Regular'), 12, duration], [tr('إضافي', 'Overtime'), 12, duration],
    [tr('الصافي', 'Net'), 12, duration], [tr('تأخير', 'Late'), 12, duration],
    [tr('خروج مبكر', 'Early exit'), 12, duration], [tr('إذن محتسب', 'Credited permit'), 13, duration],
    [tr('للمراجعة', 'Review'), 26], [tr('الدوام المطلوب', 'Required shift'), 14, duration],
    [tr('استراحة مسجّلة', 'Recorded break'), 14, duration],
  ], days.map(d => [
    d.date, weekday.format(new Date(d.date)), workingMode(d), d.status, d.record?.checkInTime, d.record?.checkOutTime,
    elapsed(d.regularMinutes), elapsed(d.overtimeMinutes), elapsed(d.workMinutes), elapsed(d.lateMinutes),
    elapsed(d.earlyMinutes), elapsed(d.permissionMinutes), d.review,
    d.record && ['present', 'absent', 'leave'].includes(d.kind) ? d.record.requiredDailyHours / 24 : null,
    d.workMinutes != null ? elapsed(d.record?.breakDurationMinutes ?? null) : null,
  ]), title(shifts), tr('المدد بالساعات والدقائق. الصافي يشمل الإضافي والإذن المحتسب. الخانة الفارغة تعني أن القيمة غير متاحة أو لا تنطبق.',
    'Durations in hours and minutes. Net includes overtime and credited permissions. Blanks indicate unavailable or inapplicable values.'), rtl);
  days.forEach((d, index) => {
    const row = shifts.getRow(index + 4);
    if (d.review) style(row.getCell(13), amber, warning, 10, true);
    if (d.kind === 'present') style(row.getCell(3), mint, teal, 10, true);
    if (d.kind === 'absent') style(row.getCell(3), 'FFFCE7E8', 'FF922834', 10, true);
    if (d.workMinutes != null) style(row.getCell(9), pale, navy, 11, true);
  });

  const archived = tr('مؤرشفة', 'Archived'), included = tr('ضمن الإجمالي', 'Included');
  const yes = tr('نعم', 'Yes'), no = tr('لا', 'No');
  const active = tasks.filter(row => !isTaskArchived(row.task));
  const completed = active.find(row => row.task.status === 'completed')?.status;
  table(assignments, [
    [tr('المهمة', 'Task'), 31, '@'], [tr('المشروع', 'Project'), 24, '@'], [tr('الحالة الحالية', 'Current status'), 19],
    [tr('الأولوية', 'Priority'), 13], [tr('البداية', 'Start'), 15], [tr('الاستحقاق', 'Due'), 15],
    [tr('الإنجاز الفعلي', 'Completed on'), 15], [tr('التقدم', 'Progress'), 12, '0%'],
    [tr('وقت الموظف في الشهر', 'Personal time this month'), 17, duration], [tr('متأخرة', 'Overdue'), 12],
    [tr('الحساب', 'Scope'), 17], [tr('أنشأها', 'Assigned by'), 23], [tr('المكلفون', 'Assignees'), 30],
    [tr('تقدير المهمة بالكامل', 'Full estimate'), 15, duration], [tr('التقييم', 'Score'), 12, '0%'],
    [tr('التفاصيل والملاحظات', 'Details and notes'), 39, '@'],
  ], tasks.map(({task: t, status, priority, completedDate, loggedHours, creator, assignees, overdue}) => [
    t.title, t.projectName, status, priority, toCompanyCalendarDate(t.startDate), toCompanyCalendarDate(t.dueDate), completedDate,
    Number.isFinite(t.progressPercent) ? t.progressPercent / 100 : null, loggedHours == null ? null : loggedHours / 24,
    isTaskArchived(t) ? null : overdue ? yes : no, isTaskArchived(t) ? archived : included,
    creator, assignees, t.estimatedHours > 0 ? t.estimatedHours / 24 : null, t.reviewScore == null ? null : t.reviewScore / 100,
    [t.description, t.notes, t.managerReviewNotes].filter(Boolean).join('\n'),
  ]), title(assignments), tr('المهام المتداخلة مع الشهر أو التي شهدت نشاطًا فيه. وقت الموظف من تسجيلاته فقط. المهام المؤرشفة خارج الإجماليات.',
    'Tasks scheduled or updated in the month. Time is from personal logs only. Totals exclude archived tasks.'), rtl);
  // ISO A3 landscape for the wider task register (OOXML paperSize 8).
  assignments.pageSetup.paperSize = 8 as ExcelJS.PaperSize;
  tasks.forEach((row, i) => {
    if (row.overdue) style(assignments.getCell(i + 4, 10), amber, warning, 10, true);
    if (row.task.status === 'completed' && !isTaskArchived(row.task)) {
      style(assignments.getCell(i + 4, 3), mint, teal, 10, true);
    }
  });

  table(approvals, [
    [tr('الطلب', 'Request'), 26], [tr('الحالة', 'Decision'), 18], [tr('من تاريخ', 'Start date'), 15], [tr('إلى تاريخ', 'End date'), 15],
    [tr('من الساعة', 'From'), 13], [tr('إلى الساعة', 'To'), 13], [tr('المدة', 'Duration'), 11], [tr('الوحدة', 'Unit'), 13],
    [tr('السبب والملاحظات', 'Reason and notes'), 34, '@'], [tr('سجل الاعتماد', 'Approval history'), 45, '@'],
  ], requests.map(({ request: r, type, status, approvals }) => [
    type, status, r.startDate, r.endDate, r.startTime, r.endTime, r.durationUnits, r.unit === 'hours' ? tr('ساعة', 'Hours') : tr('يوم', 'Days'),
    [r.reason, r.notes].filter(Boolean).join('\n'), approvals,
  ]), title(approvals), tr('المدة تخص كامل الطلب حتى لو امتد لأكثر من شهر.',
    'Durations cover the entire request, including dates outside this month.'), rtl);

  const decisions = { pending: tr('قيد المراجعة', 'Pending'), approved: tr('معتمد', 'Approved'), rejected: tr('مرفوض', 'Rejected') };
  const dailyActivity = new Map<string, { titles: string[]; hours: number }>();
  for (const { task, dailyLogs } of active) {
    for (const { date, hours } of dailyLogs) {
      const item = dailyActivity.get(date) ?? { titles: [] as string[], hours: 0 };
      item.titles.push(task.title);
      item.hours += hours;
      dailyActivity.set(date, item);
    }
  }
  table(notes, [
    [tr('التاريخ', 'Date'), 15], [tr('الموقع', 'Location'), 28], [tr('ملاحظة الموظف', 'Employee note'), 34, '@'],
    [tr('المهام المسجّل عليها وقت', 'Tasks with time logs'), 32, '@'], [tr('وقت المهام', 'Time logged'), 14, duration],
    [tr('طلبات اليوم', 'Requests'), 33], [tr('حالة المراجعة', 'Review status'), 16], [tr('ملاحظات المسؤول', 'Reviewer notes'), 28],
    [tr('تفاصيل التسجيل', 'Punch notes'), 29], [tr('للمراجعة', 'Check'), 26],
  ], days.map(d => [d.date, d.location, d.record?.employeeNote, dailyActivity.get(d.date)?.titles.join('\n'),
    dailyActivity.has(d.date) ? dailyActivity.get(d.date)!.hours / 24 : null, d.requests, d.record?.reviewStatus && decisions[d.record.reviewStatus],
    d.record?.reviewNotes, d.record?.statusNotes, d.review]), title(notes), report.scheduleName, rtl);

  // Cached values keep the first view accurate in readers that do not recalculate formulas.
  const span = (sheet: ExcelJS.Worksheet, column: string, n: number) =>
    "'" + sheet.name + "'!" + column + '4:' + column + (n + 3);
  const range = (col: string) => span(shifts, col, days.length);
  const taskRange = (col: string) => span(assignments, col, tasks.length);
  const criterion = (label: string) => '"' + label.replaceAll('"', '""') + '"';
  const count = (label: string) => 'COUNTIF(' + range('C') + ',' + criterion(label) + ')';
  const formula = (formula: string, result: number) => ({ formula, result });
  const total = (col: string, min: number) => formula('SUM(' + range(col) + ')', min / 1440);
  const matches = (col: string, value: string) => 'COUNTIFS(' + taskRange('K') + ',' + criterion(included) + ',' + taskRange(col) + ',' + criterion(value) + ')';
  overview.pageSetup.orientation = 'portrait';
  overview.columns = Array.from({ length: 8 }, () => ({ width: 13 }));
  band(overview, 1, 1, 6, 'GEOINFORMATICS    /    ' + tr('كشف الموظف الشهري', 'Employee statement'), navy, white, 34, 14);
  band(overview, 1, 7, 8, report.month, teal, white, 34, 15);
  band(overview, 2, 1, 6, name, pale, navy, 32, 15);
  band(overview, 2, 7, 8, employee.employeeCode, pale, blue, 32, 12);
  band(overview, 3, 1, 8, [tr(employee.jobTitleAr, employee.jobTitleEn), departmentNames(employee, rtl)].filter(Boolean).join('   ·   '), paper, ink, 36, 11, false);
  band(overview, 4, 1, 5, report.scheduleName, paper, grey, 26, 10, false);
  band(overview, 4, 6, 8, tr('تاريخ الإصدار   ', 'Issued   ') + report.today, paper, grey, 26, 10, false);
  const section = (row: number, text: string) => band(overview, row, 1, 8, text, blue, white, 24);
  function metric(row: number, index: number, caption: string, value: ExcelJS.CellValue, format?: string, alert = false) {
    const start = 1 + index * 2;
    band(overview, row, start, start + 1, caption, alert ? amber : paper, alert ? warning : grey, 28, 10);
    const cell = band(overview, row + 1, start, start + 1, value ?? '—', alert ? amber : paper, alert ? warning : navy, 30, 15);
    if (format) cell.numFmt = format;
  }
  section(5, tr('الحضور والإجازات  ·  أيام', 'Attendance and leave  ·  days'));
  metric(6, 0, tr('أيام الحضور', 'Days present'), exempt ? null : formula(count(labels.present) + '+' + count(remote), totals.present));
  metric(6, 1, tr('منها عن بُعد أو ميداني', 'Of which remote or field'), exempt ? null : formula(count(remote), totals.remote));
  metric(6, 2, tr('إجازة معتمدة', 'Approved leave'), exempt ? null : formula(count(labels.leave), totals.leave));
  metric(6, 3, tr('غياب مؤكد', 'Confirmed absence'), exempt ? null : formula(count(labels.absent), totals.absent));
  section(8, tr('ساعات الدوام  ·  ساعة ودقيقة', 'Working time  ·  hours and minutes'));
  metric(9, 0, tr('ساعات أساسية', 'Regular'), exempt ? null : total('G', totals.regularMinutes), duration);
  metric(9, 1, tr('ساعات إضافية', 'Overtime'), exempt ? null : total('H', totals.overtimeMinutes), duration);
  metric(9, 2, tr('صافي ساعات العمل', 'Net work time'), exempt ? null : total('I', totals.workMinutes), duration);
  metric(9, 3, tr('منها إذن محتسب', 'Credited permissions'), exempt ? null : total('L', totals.permissionMinutes), duration);
  metric(11, 0, tr('تأخير', 'Late arrivals'), exempt ? null : total('J', totals.lateMinutes), duration);
  metric(11, 1, tr('خروج مبكر', 'Early departures'), exempt ? null : total('K', totals.earlyMinutes), duration);
  metric(11, 2, tr('أيام بلا تسجيل', 'Days without punches'), exempt ? null : formula(count(labels.missing), totals.missing));
  metric(11, 3, tr('أيام للمراجعة', 'Days to check'), formula('COUNTA(' + range('M') + ')', totals.review), undefined, !!totals.review);
  section(13, tr('مهام الشهر  ·  الحالة عند إصدار الكشف', 'Monthly tasks  ·  status at issue date'));
  metric(14, 0, tr('المهام غير المؤرشفة', 'Non-archived tasks'), tasks.length ? formula('COUNTIF(' + taskRange('K') + ',' + criterion(included) + ')', active.length) : 0);
  metric(14, 1, tr('مهام مكتملة', 'Completed tasks'), completed ? formula(matches('C', completed), totals.completed) : 0);
  metric(14, 2, tr('نسبة الإنجاز', 'Completion rate'), active.length ? formula('IF(A15>0,C15/A15,0)', totals.completed / active.length) : null, '0.0%');
  metric(14, 3, tr('وقت المهام المسجّل', 'Personal time logged'), totals.loggedHours == null ? null :
    formula('SUMIF(' + taskRange('K') + ',' + criterion(included) + ',' + taskRange('I') + ')', totals.loggedHours / 24), duration);
  band(overview, 16, 1, 8, tr('وقت المهام منفصل عن ساعات الحضور. تُحتسب ساعات العمل من السجلات المغلقة فقط.',
    'Personal task time is separate from attendance. Only closed shifts contribute to work hours.'), pale, ink, 29, 10, false);
  section(17, tr('متابعة التقفيل', 'Checks before payroll'));
  const flags = days.filter(d => d.review);
  if (!flags.length) band(overview, 18, 1, 8, tr('لا توجد أيام معلقة للمراجعة', 'No flagged days'), mint, teal, 28);
  flags.forEach((d, i) => {
    const bg = i % 2 ? paper : white;
    const date = band(overview, 18 + i, 1, 2, null, bg, blue, 29);
    put(date, d.date);
    band(overview, 18 + i, 3, 8, d.review, bg, warning, 29, 10, false);
  });
  overview.pageSetup.printArea = 'A1:H' + (17 + Math.max(1, flags.length));
  return book;
}
