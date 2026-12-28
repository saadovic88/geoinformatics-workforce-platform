import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { User, MonthlyKPIRecord, AttendanceRecord, Task } from '../types';
import { hasPersonalKpi } from './accountNavigation';
import { DEPARTMENT_IDS, departmentName, departmentNames, employeeDepartments, memberOf } from './departments';
import { meanScore, publishedMonthlyScores } from './kpiSummary';
import { isTaskArchived, toCompanyCalendarDate } from './taskWorkflow';

type MonthlyScore = ReturnType<typeof publishedMonthlyScores>[number];

export function kpiDepartments(users: User[]) {
  const active = new Set(eligibleStaff(users, 'all').flatMap(employeeDepartments));
  return DEPARTMENT_IDS.filter(id => active.has(id)).map(id => ({
    id, nameEn: departmentName(id, false), nameAr: departmentName(id, true),
  }));
}

export type QuarterType = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export interface QuarterlyEmployeeKPI {
  employee: User;
  quarter: QuarterType;
  year: number;
  months: number[];
  monthlyScores: (MonthlyScore & { score: number })[];
  attendanceAvg: number;
  workAvg: number;
  behaviorAvg: number;
  selfDevAvg: number;
  quarterlyScore: number;
  ratingBand: string;
  ratingBandAr: string;
  notes: string;
}

export interface QuarterlySummaryStats {
  quarter: QuarterType;
  year: number;
  totalEmployees: number;
  eligibleEmployees: number;
  averageScore: number | undefined;
  highestScore: number | undefined;
  lowestScore: number | undefined;
  topPerformer: string;
  outstandingCount: number;
  exceedsCount: number;
  meetsCount: number;
  needsImprovementCount: number;
}

export const QUARTER_MONTHS: Record<QuarterType, number[]> = {
  Q1: [1, 2, 3],
  Q2: [4, 5, 6],
  Q3: [7, 8, 9],
  Q4: [10, 11, 12],
};

const QUARTER_NAMES: Record<QuarterType, { en: string; ar: string }> = {
  Q1: { en: 'Quarter 1 (Jan - Mar)', ar: 'الربع الأول (يناير - مارس)' },
  Q2: { en: 'Quarter 2 (Apr - Jun)', ar: 'الربع الثاني (أبريل - يونيو)' },
  Q3: { en: 'Quarter 3 (Jul - Sep)', ar: 'الربع الثالث (يوليو - سبتمبر)' },
  Q4: { en: 'Quarter 4 (Oct - Dec)', ar: 'الربع الرابع (أكتوبر - ديسمبر)' },
};

export function getRatingBand(score: number): { en: string; ar: string } {
  if (score >= 95) return { en: 'Outstanding', ar: 'أداء استثنائي' };
  if (score >= 90) return { en: 'Exceeds Expectations', ar: 'يفوق التوقعات' };
  if (score >= 80) return { en: 'Meets Expectations', ar: 'يلبي التوقعات' };
  return { en: 'Needs Improvement', ar: 'يحتاج إلى تحسين' };
}

function eligibleStaff(users: User[], department: string) {
  return users.filter(user => user.status === 'active' && hasPersonalKpi(user) && memberOf(user, department));
}

function reviewNotes(scores: MonthlyScore[]) {
  return scores.flatMap(score => score.reviews.flatMap(review => [
    review.attendanceScore, review.workScore, review.behaviorScore, review.selfDevScore,
  ].map(pillar => pillar.managerNotes?.trim()).filter(Boolean))).join(' | ');
}

/** Only three published months constitute a comparable quarterly result. */
export function calculateQuarterlyPerformance(
  users: User[],
  kpiRecords: MonthlyKPIRecord[],
  quarter: QuarterType,
  year: number,
  departmentFilter = 'all'
): { items: QuarterlyEmployeeKPI[]; stats: QuarterlySummaryStats } {
  const months = QUARTER_MONTHS[quarter];
  const filteredUsers = eligibleStaff(users, departmentFilter);
  const scores = publishedMonthlyScores(kpiRecords.filter(r => r.year === year && months.includes(r.month)));
  const items: QuarterlyEmployeeKPI[] = [];
  for (const employee of filteredUsers) {
    const monthlyScores = scores.filter(score => score.employeeId === employee.id)
      .sort((a, b) => a.month - b.month)
      .map(score => ({ ...score, score: score.totalScore }));
    if (monthlyScores.length !== months.length) continue;
    const average = (key: 'attendance' | 'work' | 'behavior' | 'selfDev' | 'totalScore') =>
      meanScore(monthlyScores.map(score => score[key]))!;
    const quarterlyScore = average('totalScore');
    const band = getRatingBand(quarterlyScore);
    items.push({
      employee, quarter, year, months, monthlyScores,
      attendanceAvg: average('attendance'),
      workAvg: average('work'),
      behaviorAvg: average('behavior'),
      selfDevAvg: average('selfDev'),
      quarterlyScore,
      ratingBand: band.en,
      ratingBandAr: band.ar,
      notes: reviewNotes(monthlyScores),
    });
  }

  // Sort descending by quarterly score
  items.sort((a, b) => b.quarterlyScore - a.quarterlyScore);

  // Compute summary stats
  const totalEmployees = items.length;
  const avgScore = meanScore(items.map(item => item.quarterlyScore));
  const highestScore = items[0]?.quarterlyScore;
  const lowestScore = items[items.length - 1]?.quarterlyScore;
  const topPerformer = items[0]?.employee.nameEn ?? '';

  const outstandingCount = items.filter((i) => i.quarterlyScore >= 95).length;
  const exceedsCount = items.filter((i) => i.quarterlyScore >= 90 && i.quarterlyScore < 95).length;
  const meetsCount = items.filter((i) => i.quarterlyScore >= 80 && i.quarterlyScore < 90).length;
  const needsImprovementCount = items.filter((i) => i.quarterlyScore < 80).length;

  const stats: QuarterlySummaryStats = {
    quarter,
    year,
    totalEmployees,
    eligibleEmployees: filteredUsers.length,
    averageScore: avgScore,
    highestScore,
    lowestScore,
    topPerformer,
    outstandingCount,
    exceedsCount,
    meetsCount,
    needsImprovementCount,
  };

  return { items, stats };
}

function safeStr(value: unknown) {
  const text = String(value ?? '');
  const escaped = /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
  return `"${escaped.replace(/"/g, '""')}"`;
}

/**
 * Exports Quarterly Performance Review to CSV (with UTF-8 BOM for Excel support)
 */
export function exportQuarterlyCSV(
  data: { items: QuarterlyEmployeeKPI[]; stats: QuarterlySummaryStats },
  isRtl: boolean = false
) {
  const { items, stats } = data;
  if (!items.length) return;
  const qName = QUARTER_NAMES[stats.quarter];
  const lines: string[] = [];

  // Header Banner
  lines.push('\uFEFF=== GEOINFORMATICS - QUARTERLY TEAM PERFORMANCE REVIEW ===');
  lines.push(`Review Period,${safeStr(isRtl ? `${qName.ar} لسنة ${stats.year}` : `${qName.en} ${stats.year}`)}`);
  lines.push(`Total Staff Evaluated,${stats.totalEmployees}`);
  lines.push(`Team Average Score,${stats.averageScore}%`);
  lines.push(`Highest Score,${stats.highestScore}%`);
  lines.push(`Top Performer,${safeStr(stats.topPerformer)}`);
  lines.push(`Outstanding Performers (>=95%),${stats.outstandingCount}`);
  lines.push(`Exceeds Expectations (90-94%),${stats.exceedsCount}`);
  lines.push(`Meets Expectations (80-89%),${stats.meetsCount}`);
  lines.push(`Needs Improvement (<80%),${stats.needsImprovementCount}`);
  lines.push(`Export Date,${new Date().toISOString().split('T')[0]}`);
  lines.push('');

  // Table Headers
  lines.push(
    'Rank,Employee Code,Name (EN),Name (AR),Department,Job Title,' +
    `Month 1 Score,Month 2 Score,Month 3 Score,` +
    'Attendance (20%),Work Delivery (40%),Behavior (20%),Self-Dev (20%),' +
    'Quarterly Average Score (%),Rating Band,Manager Feedback Notes'
  );

  // Table Rows
  items.forEach((item, index) => {
    const m1 = item.monthlyScores[0]?.score ?? '--';
    const m2 = item.monthlyScores[1]?.score ?? '--';
    const m3 = item.monthlyScores[2]?.score ?? '--';

    lines.push(
      [
        index + 1,
        safeStr(item.employee.employeeCode),
        safeStr(item.employee.nameEn),
        safeStr(item.employee.nameAr),
        safeStr(departmentNames(item.employee, isRtl)),
        safeStr(isRtl ? item.employee.jobTitleAr : item.employee.jobTitleEn),
        m1,
        m2,
        m3,
        `${item.attendanceAvg} / 20`,
        `${item.workAvg} / 40`,
        `${item.behaviorAvg} / 20`,
        `${item.selfDevAvg} / 20`,
        `${item.quarterlyScore}%`,
        safeStr(isRtl ? item.ratingBandAr : item.ratingBand),
        safeStr(item.notes),
      ].join(',')
    );
  });

  const csvContent = lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `Geoinformatics_Quarterly_Performance_${stats.quarter}_${stats.year}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface RawPerformanceExportOptions {
  quarter: QuarterType | 'ALL';
  year: number;
  departmentFilter?: string;
  users: User[];
  kpiRecords: MonthlyKPIRecord[];
  attendanceRecords?: AttendanceRecord[];
  tasks?: Task[];
  format?: 'matrix' | 'time_series';
  isRtl?: boolean;
}

// Rank within the requested team. Company-wide exports use the primary team
// so each employee has a single result and a clearly identified comparison group.
function rankingDepartment(user: User, filter = 'all') {
  return filter === 'all' ? employeeDepartments(user)[0] : filter;
}

/** The preview and the file use the same rows, including for a full-year export. */
export function quarterlyExportRows(options: RawPerformanceExportOptions) {
  const { quarter, year, users, kpiRecords, departmentFilter = 'all' } = options;
  const quarters = quarter === 'ALL' ? Object.keys(QUARTER_MONTHS) as QuarterType[] : [quarter];
  const rows: Array<{
    employee: User; quarter: QuarterType; scores: MonthlyScore[]; total: number;
    summary?: QuarterlyEmployeeKPI; rank?: number; departmentRank?: number;
  }> = [];
  if (options.format === 'time_series') {
    const staff = eligibleStaff(users, departmentFilter);
    const monthly = publishedMonthlyScores(kpiRecords.filter(r => r.year === year));
    for (const q of quarters) {
      for (const employee of staff) {
        const scores = monthly.filter(score => score.employeeId === employee.id && QUARTER_MONTHS[q].includes(score.month));
        for (const score of scores.sort((a, b) => a.month - b.month)) {
          rows.push({ employee, quarter: q, scores: [score], total: score.totalScore });
        }
      }
    }
  } else {
    for (const q of quarters) {
      const { items } = calculateQuarterlyPerformance(users, kpiRecords, q, year, departmentFilter);
      items.forEach((item, index) => {
        const department = rankingDepartment(item.employee, departmentFilter);
        const departmentRank = items.slice(0, index).filter(other => memberOf(other.employee, department)).length + 1;
        rows.push({ employee: item.employee, quarter: q, scores: item.monthlyScores, total: item.quarterlyScore,
          rank: index + 1, departmentRank, summary: item });
      });
    }
  }
  return rows;
}

export function rawQuarterlyCSV(options: RawPerformanceExportOptions) {
  const { year, attendanceRecords = [], tasks = [], format = 'matrix' } = options;
  const lines: string[] = [];
  const monthNames = [
    '',
    'January', 'February', 'March',
    'April', 'May', 'June',
    'July', 'August', 'September',
    'October', 'November', 'December',
  ];

  if (format === 'time_series') {
    // LONG FORMAT (1 row per employee per month)
    lines.push(
      [
        'Employee_Code',
        'Employee_Name_EN',
        'Employee_Name_AR',
        'Department_ID',
        'Department_Name',
        'Job_Title_EN',
        'Job_Title_AR',
        'Role_ID',
        'Year',
        'Quarter',
        'Month_Number',
        'Month_Name',
        'Monthly_Total_KPI_Score',
        'Attendance_Score_OutOf_20',
        'Work_Performance_Score_OutOf_40',
        'Behavior_Score_OutOf_20',
        'Self_Dev_Score_OutOf_20',
        'Rating_Band_EN',
        'Rating_Band_AR',
        'Tasks_Assigned',
        'Tasks_Completed',
        'Assigned_Tasks_Completion_Rate_Pct',
        'Avg_Task_Review_Score',
        'Net_Hours_Logged',
        'Overtime_Hours_Logged',
        'Manager_Notes',
        'All_Departments',
      ].join(',')
    );

  } else {
    // WIDE MATRIX FORMAT (1 row per employee, all 3 months of quarter + aggregates + drivers)
    lines.push(
      [
        'Employee_Code',
        'Employee_Name_EN',
        'Employee_Name_AR',
        'Department_ID',
        'Department_Name',
        'Job_Title_EN',
        'Job_Title_AR',
        'Role_ID',
        'Quarter',
        'Year',
        'Quarter_Months',
        'M1_Month_Name',
        'M1_Total_Score',
        'M1_Attendance_20',
        'M1_Work_Output_40',
        'M1_Behavior_20',
        'M1_Self_Dev_20',
        'M2_Month_Name',
        'M2_Total_Score',
        'M2_Attendance_20',
        'M2_Work_Output_40',
        'M2_Behavior_20',
        'M2_Self_Dev_20',
        'M3_Month_Name',
        'M3_Total_Score',
        'M3_Attendance_20',
        'M3_Work_Output_40',
        'M3_Behavior_20',
        'M3_Self_Dev_20',
        'Quarterly_Attendance_Avg_20',
        'Quarterly_Work_Output_Avg_40',
        'Quarterly_Behavior_Avg_20',
        'Quarterly_Self_Dev_Avg_20',
        'Quarterly_Composite_Score_Pct',
        'Performance_Rating_Band_EN',
        'Performance_Rating_Band_AR',
        'Rank_In_Selection',
        'Department_Rank',
        'Total_Assigned_Tasks',
        'Completed_Tasks',
        'Assigned_Tasks_Completion_Rate_Pct',
        'Avg_Task_Review_Score',
        'Punctuality_Compliance_Rate_Pct',
        'Total_Net_Hours_Logged',
        'Total_Overtime_Hours_Logged',
        'Manager_Appraisal_Feedback',
        'Export_Timestamp',
        'All_Departments',
      ].join(',')
    );

  }

  for (const row of quarterlyExportRows(options)) {
    const { employee: user, scores, summary } = row;
    const band = getRatingBand(row.total);
    const inPeriod = (date: string | null) => scores.some(score =>
      date?.slice(0, 7) === `${year}-${String(score.month).padStart(2, '0')}`);
    // Starts and deliveries can fall in different months. Only the cohort of
    // tasks started in this period belongs in the completion rate denominator.
    const employeeTasks = tasks.filter(t => t.assigneeIds.includes(user.id) && !isTaskArchived(t));
    const assigned = employeeTasks.filter(t => inPeriod(toCompanyCalendarDate(t.startDate)));
    const completed = employeeTasks.filter(t => t.status === 'completed'
      && inPeriod(toCompanyCalendarDate(t.completedAt || t.lastStatusChangedAt || '')));
    const taskScores = completed.flatMap(t => typeof t.reviewScore === 'number' && Number.isFinite(t.reviewScore) ? [t.reviewScore] : []);
    const days = attendanceRecords.filter(a => a.employeeId === user.id && a.checkInTime && inPeriod(a.date)
      && a.status !== 'absent' && a.status !== 'on_leave');
    const hours = (field: 'netWorkedHours' | 'overtimeHours') =>
      days.reduce((sum, day) => sum + (day[field] || 0), 0).toFixed(2);
    const percent = (n: number, d: number) => d ? (100 * n / d).toFixed(1) : '';
    const department = rankingDepartment(user, options.departmentFilter);
    const columns = [
      user.employeeCode, user.nameEn, user.nameAr, department,
      departmentName(department, !!options.isRtl), user.jobTitleEn, user.jobTitleAr, user.roleId,
      ...(summary ? [row.quarter, year, scores.map(s => monthNames[s.month]).join(', ')]
        : [year, row.quarter, scores[0].month]),
      ...scores.flatMap(s => [monthNames[s.month], s.totalScore, s.attendance, s.work, s.behavior, s.selfDev]),
      ...(summary ? [summary.attendanceAvg, summary.workAvg, summary.behaviorAvg, summary.selfDevAvg, row.total] : []),
      band.en, band.ar,
      ...(summary ? [row.rank, row.departmentRank] : []),
      assigned.length, completed.length, percent(assigned.filter(t => t.status === 'completed').length, assigned.length), meanScore(taskScores),
      ...(summary ? [percent(days.filter(day => day.lateMinutes === 0).length, days.length)] : []),
      hours('netWorkedHours'), hours('overtimeHours'), reviewNotes(scores),
      ...(summary ? [new Date().toISOString()] : []),
      departmentNames(user, !!options.isRtl),
    ];
    lines.push(columns.map(value => typeof value === 'number' ? value : safeStr(value)).join(','));
  }
  return lines.length > 1 ? '\uFEFF' + lines.join('\r\n') : '';
}

export function exportRawQuarterlyPerformanceCSV(options: RawPerformanceExportOptions) {
  const { quarter, year, format = 'matrix' } = options;
  const csvContent = rawQuarterlyCSV(options);
  if (!csvContent) return;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  const formatSuffix = format === 'time_series' ? 'TimeSeries' : 'Matrix';
  link.setAttribute(
    'download',
    `Geoinformatics_Raw_Performance_Quarterly_Review_${quarter}_${year}_${formatSuffix}.csv`
  );
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generates and downloads a high-quality PDF Report for Executive Quarterly Review
 */
export function exportQuarterlyPDF(
  data: { items: QuarterlyEmployeeKPI[]; stats: QuarterlySummaryStats },
  reviewerName: string = 'Management',
  isRtl: boolean = false
) {
  const { items, stats } = data;
  if (!items.length) return;
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();

  // Top Accent Banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 26, 'F');

  // Brand Header
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('GEOINFORMATICS - WORKFORCE PERFORMANCE MANAGEMENT', 14, 11);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(147, 197, 253); // blue-300
  doc.text(
    `Official Quarterly Review Report - ${stats.quarter} ${stats.year} | Executive & Managerial Summary`,
    14,
    18
  );

  // Date and Badge on Right
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  const dateStr = `Generated: ${new Date().toLocaleDateString('en-GB')} | Exported by: ${reviewerName}`;
  doc.text(dateStr, pageWidth - 14, 15, { align: 'right' });

  // Summary Metrics Cards (4 Stat Boxes)
  const cardY = 31;
  const cardHeight = 16;
  const cardWidth = (pageWidth - 28 - 9) / 4;

  const statBoxes = [
    { label: 'Total Evaluated Staff', val: `${stats.totalEmployees} Employees`, col: [239, 246, 255] },
    { label: 'Quarter Average Score', val: `${stats.averageScore}%`, col: [240, 253, 244] },
    { label: 'Top Performer', val: stats.topPerformer, col: [254, 243, 199] },
    { label: 'Outstanding (>=95%)', val: `${stats.outstandingCount} Team Members`, col: [250, 245, 255] },
  ];

  statBoxes.forEach((box, i) => {
    const x = 14 + i * (cardWidth + 3);
    doc.setFillColor(box.col[0], box.col[1], box.col[2]);
    doc.roundedRect(x, cardY, cardWidth, cardHeight, 2, 2, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, cardY, cardWidth, cardHeight, 2, 2, 'D');

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(box.label, x + 4, cardY + 6);

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(box.val, x + 4, cardY + 12);
  });

  // Table of Team Performance
  const tableData = items.map((item, index) => [
    `#${index + 1}`,
    item.employee.employeeCode,
    item.employee.nameEn,
    departmentNames(item.employee, false),
    item.employee.jobTitleEn,
    `${item.attendanceAvg}/20`,
    `${item.workAvg}/40`,
    `${item.behaviorAvg}/20`,
    `${item.selfDevAvg}/20`,
    `${item.quarterlyScore}%`,
    item.ratingBand,
  ]);

  autoTable(doc, {
    startY: 51,
    head: [
      [
        'Rank',
        'Code',
        'Employee Name',
        'Dept',
        'Job Title',
        'Attendance (20%)',
        'Work Output (40%)',
        'Behavior (20%)',
        'Self-Dev (20%)',
        'Quarterly Score',
        'Rating Band',
      ],
    ],
    body: tableData,
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      font: 'helvetica',
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 18, fontStyle: 'bold', textColor: [29, 78, 216] },
      2: { cellWidth: 40, fontStyle: 'bold' },
      3: { cellWidth: 24, fontStyle: 'bold' },
      4: { cellWidth: 39 },
      5: { cellWidth: 20, halign: 'center' },
      6: { cellWidth: 20, halign: 'center' },
      7: { cellWidth: 20, halign: 'center' },
      8: { cellWidth: 20, halign: 'center' },
      9: { cellWidth: 24, halign: 'center', fontStyle: 'bold', textColor: [15, 23, 42] },
      10: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
    didDrawCell: (data) => {
      // Highlight score column
      if (data.section === 'body' && data.column.index === 9) {
        const text = String(data.cell.raw);
        const score = parseFloat(text);
        if (score >= 95) {
          doc.setTextColor(5, 150, 105); // emerald-600
        }
      }
    },
  });

  // Save the PDF
  doc.save(`Geoinformatics_Quarterly_Performance_${stats.quarter}_${stats.year}.pdf`);
}
