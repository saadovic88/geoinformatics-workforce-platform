import { departmentNames, departmentName, taskDepartment } from '../../utils/departments';
import { latestPublished } from '../../utils/kpiSummary';
import { hasPersonalKpi } from '../../utils/accountNavigation';
import { attendanceDayKey } from '../../utils/attendanceDays';
import { attendanceReportRows, type AttendanceReport } from '../../utils/attendanceReportRows';
import { formatOvertime } from '../../utils/executiveSummary';
import { useCompanyDate } from '../../hooks/useCompanyDate';
import { isSystemAccount, staffActorName } from '../../utils/employeeEligibility';
import { buildEmployeeMonth, type EmployeeMonthDay } from '../../utils/employeeMonth';
import { isCompanyDate } from '../../utils/companyDate';
import { isTaskArchived, isTaskOverdue, TASK_STAGE_META, toCompanyCalendarDate } from '../../utils/taskWorkflow';
import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  Download,
  Printer,
  Clock,
  Users,
  Award,
  Database,
  User,
  Shield,
  Layers,
  FolderArchive,
  ArrowDownToLine,
} from 'lucide-react';
import { EmployeeMonthPreview } from './EmployeeMonthPreview';
import {
  exportToExcel,
  exportToJSON,
  exportIndividualEmployeeDossierWord,
  triggerPrintReport,
} from '../../utils/exportUtils';

interface ReportsCenterProps {
  initialReport?: 'daily_attendance' | 'audit';
  assistantDockRef?: React.Ref<HTMLDivElement>;
}

export const ReportsCenter: React.FC<ReportsCenterProps> = ({ initialReport = 'daily_attendance', assistantDockRef }) => {
  const { users: accounts, isFullAccessUser } = useAuth();
  const users = React.useMemo(() => accounts.filter(user => !isSystemAccount(user)), [accounts]);
  const todayStr = useCompanyDate();
  const { attendanceRecords, duplicateAttendanceDays, leaveRequests, leaveBalances, tasks, kpiRecords, auditLogs, workSchedules, holidays, geofenceZones, dataReady } = useData();
  const { t, isRtl } = useLanguage();
  const canAccessCompanyReports = isFullAccessUser;
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const byId = React.useMemo(() => new Map(accounts.map(user => [user.id, user])), [accounts]);
  const isStaffId = React.useCallback((id: string) => !isSystemAccount(byId.get(id) ?? { id }), [byId]);
  const staffAttendance = React.useMemo(() => attendanceRecords.filter(r => isStaffId(r.employeeId)), [attendanceRecords, isStaffId]);
  const staffRequests = React.useMemo(() => leaveRequests.filter(r => isStaffId(r.employeeId)), [leaveRequests, isStaffId]);
  const actorName = (id?: string, fallback = '') => {
    if (!id) return '';
    const person = byId.get(id);
    const label = person ? tr(person.nameAr, person.nameEn) || person.nameEn || person.nameAr : fallback;
    return staffActorName(isStaffId(id) ? id : 'sys_admin', label && label !== id ? label : '—', isRtl);
  };

  // Export Mode: 'all_data' (تنزيل المعلومات كلها) vs 'per_person' (تنزيل لكل شخص)
  const [downloadScope, setDownloadScope] = useState<'all_data' | 'per_person'>('all_data');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(users[0]?.id);
  const [payrollMonth, setPayrollMonth] = useState(() => todayStr.slice(0, 7));
  const employeeFileTab = React.useRef<HTMLButtonElement>(null);
  const openEmployeeMonth = (id: string, month: string) => {
    setSelectedEmployeeId(id);
    setPayrollMonth(month);
    setDownloadScope('per_person');
    requestAnimationFrame(() => {
      employeeFileTab.current?.focus({ preventScroll: true });
      employeeFileTab.current?.scrollIntoView({ block: 'start' });
    });
  };

  const [activeReport, setActiveReport] = useState<
    | 'daily_attendance'
    | 'timesheet'
    | 'overtime'
    | 'late_early'
    | 'geofence_exceptions'
    | 'leaves'
    | 'tasks'
    | 'kpi'
    | 'audit'
  >(initialReport);

  const [reportDay, setReportDay] = useState<string>();
  const [reportMonth, setReportMonth] = useState<string>();
  const dayReport = activeReport === 'daily_attendance';
  const period = dayReport ? reportDay ?? todayStr : reportMonth ?? todayStr.slice(0, 7);
  const attendanceType: AttendanceReport | undefined = activeReport === 'daily_attendance' || activeReport === 'timesheet' ||
    activeReport === 'overtime' || activeReport === 'late_early' || activeReport === 'geofence_exceptions' ? activeReport : undefined;
  const visibleAttendance = React.useMemo(() => canAccessCompanyReports && dataReady && downloadScope === 'all_data' && attendanceType
    ? attendanceReportRows(staffAttendance, geofenceZones, attendanceType, period) : [],
  [canAccessCompanyReports, dataReady, downloadScope, attendanceType, staffAttendance, geofenceZones, period]);

  const scores = latestPublished(kpiRecords);
  const evaluatedUsers = users.filter(hasPersonalKpi);

  const selectedUser = users.find(user => user.id === selectedEmployeeId) ?? users[0];

  // Download All Company Data as single JSON archive
  const handleExportAllCompanyArchiveJSON = () => {
    const archiveData = {
      exportTimestamp: new Date().toISOString(),
      companyName: 'Geoinformatics (GIS & Earth Observation Solutions)',
      totalEmployees: users.length,
      employees: users,
      attendanceRecords,
      leaveBalances,
      leaveRequests,
      spatialTasks: tasks,
      kpiEvaluations: kpiRecords,
      securityAuditLogs: auditLogs,
    };
    exportToJSON(`Geoinformatics_Complete_Company_Archive_${todayStr}`, archiveData);
  };

  // Bulk Exports for individual modules
  const handleExportAllEmployeesCSV = () => {
    const headers = ['Code', 'Name EN', 'Name AR', 'Job Title', 'Department', 'Email', 'Phone', 'Joining Date', 'Status'];
    const rows = users.map((u) => [
      u.employeeCode,
      u.nameEn,
      u.nameAr,
      u.jobTitleEn,
      departmentNames(u, isRtl),
      u.email,
      u.phone,
      u.joiningDate,
      u.status,
    ]);
    exportToExcel(`Geoinformatics_All_Employees_Master_${todayStr}`, headers, rows, 'Employees');
  };

  const decisions = {
    pending: tr('قيد المراجعة', 'Pending'), pending_approval: tr('بانتظار الموافقة', 'Pending approval'),
    partially_approved: tr('موافقة جزئية', 'Partially approved'), approved: tr('معتمد', 'Approved'),
    rejected: tr('مرفوض', 'Rejected'), cancelled: tr('ملغي', 'Cancelled'),
  };
  const calendarDate = (timestamp?: string) => timestamp ? toCompanyCalendarDate(timestamp) : null;
  const duration = (minutes?: number | null) => minutes != null && Number.isFinite(minutes) && minutes >= 0 ? Math.round(minutes) / 1440 : null;
  const approvals = (request: typeof leaveRequests[number]) => (request.approvalSteps ?? []).map(step =>
    [actorName(step.approverId, step.approverName), decisions[step.status], calendarDate(step.actionDate), step.notes]
      .filter(Boolean).join(' · ')).join('\n');

  const attendanceDetails = React.useCallback((records: typeof staffAttendance) => {
    // Use the same eligibility, request and punch rules as the individual statement.
    // Group only the requested records and keep the original report order in the sheet.
    const batches = new Map<string, typeof records>();
    for (const record of records) {
      const key = attendanceDayKey(record.employeeId, record.date.slice(0, 7));
      const batch = batches.get(key);
      if (batch) batch.push(record);
      else batches.set(key, [record]);
    }
    const days = new Map<string, { day: EmployeeMonthDay; decisions: string }>();
    for (const batch of batches.values()) {
      const employee = byId.get(batch[0].employeeId);
      const month = batch[0].date.slice(0, 7);
      if (!employee || !isCompanyDate(month + '-01')) continue;
      const report = buildEmployeeMonth({
        employee, month, today: todayStr, users: accounts, attendanceRecords: batch, duplicateAttendanceDays,
        leaveRequests: staffRequests, tasks: [], geofenceZones, workSchedules, holidays, isRtl,
      });
      for (const day of report.days) {
        if (!day.record) continue;
        const decisions = report.requests.filter(({ request: r }) => r.startDate <= day.date && (r.endDate || r.startDate) >= day.date)
          .map(row => [row.type, row.approvals].filter(Boolean).join(' · ')).join('\n');
        days.set(day.record.id, { day, decisions });
      }
    }
    return days;
  }, [accounts, byId, duplicateAttendanceDays, geofenceZones, holidays, isRtl, staffRequests, todayStr, workSchedules]);
  const visibleDays = React.useMemo(() => attendanceDetails(visibleAttendance), [attendanceDetails, visibleAttendance]);
  const unmatched = tr('تعذر مطابقة السجل', 'Unmatched record');
  const hours = (minutes?: number | null) => minutes == null ? '—' : <bdi dir="ltr">{formatOvertime(minutes)}</bdi>;

  const exportAttendance = (records = staffAttendance, label = 'All_Attendance_Records_' + todayStr) => {
    const headers = [
      tr('التاريخ', 'Date'), tr('الكود', 'Code'), tr('الموظف', 'Employee'), tr('القسم', 'Department'),
      tr('حالة اليوم', 'Day status'), tr('الحضور', 'Check-in'), tr('الانصراف', 'Check-out'),
      tr('صافي العمل', 'Net work'), tr('الوقت الأساسي', 'Regular time'), tr('المطلوب', 'Required time'),
      tr('الإضافي', 'Overtime'), tr('التأخير بالدقائق', 'Late (min)'), tr('الانصراف المبكر بالدقائق', 'Early departure (min)'),
      tr('الإذن المحتسب بالدقائق', 'Credited permission (min)'), tr('الطلبات والمدة والحالة', 'Requests, duration and status'),
      tr('قرارات الاعتماد', 'Approvals'), tr('ملاحظة الموظف', 'Employee daily note'), tr('تنبيهات المراجعة', 'Review flags'),
      tr('قرار المراجعة', 'Review decision'), tr('المراجع', 'Reviewer'), tr('ملاحظات المراجع', 'Review notes'),
      tr('مصدر التسجيل', 'Source'), tr('ملاحظات النطاق', 'Geofence notes'),
      ...(isFullAccessUser ? [tr('موقع الحضور', 'Attendance location')] : []),
    ];
    const sources = {
      auto_login: tr('دخول تلقائي', 'Automatic login'), manual: tr('يدوي', 'Manual'),
      mobile: tr('الهاتف', 'Mobile'), system_close: tr('إغلاق آلي', 'System close'),
    };
    const days = records === visibleAttendance ? visibleDays : attendanceDetails(records);
    const rows = records.map(r => {
      const user = byId.get(r.employeeId);
      const item = days.get(r.id);
      const day = item?.day;
      return [
        r.date, user?.employeeCode, actorName(r.employeeId), user && departmentNames(user, isRtl),
        day?.status || unmatched, r.checkInTime, r.checkOutTime,
        duration(day?.workMinutes), duration(day?.regularMinutes),
        day && !['future', 'before_joining', 'exempt'].includes(day.kind) ? duration(r.requiredDailyHours * 60) : null,
        duration(day?.overtimeMinutes), day?.lateMinutes, day?.earlyMinutes, day?.permissionMinutes,
        day?.requests, item?.decisions, r.employeeNote, day?.review ?? unmatched,
        r.reviewStatus && decisions[r.reviewStatus], actorName(r.reviewedBy), r.reviewNotes, sources[r.source], r.statusNotes,
        ...(isFullAccessUser ? [day?.location] : []),
      ];
    });
    exportToExcel('Geoinformatics_' + label, headers, rows, tr('الحضور', 'Attendance'),
      headers.map((_, index) => index >= 7 && index <= 10 ? '[h]:mm' : undefined));
  };

  const handleExportAllLeavesCSV = () => {
    const headers = [
      tr('رقم الطلب', 'Request ID'), tr('الكود', 'Code'), tr('الموظف', 'Employee'), tr('القسم', 'Department'),
      tr('نوع الطلب', 'Request type'), tr('تاريخ التقديم', 'Submitted'), tr('من تاريخ', 'Start date'), tr('إلى تاريخ', 'End date'),
      tr('من الساعة', 'Start time'), tr('إلى الساعة', 'End time'), tr('المدة', 'Duration'), tr('الوحدة', 'Unit'),
      tr('حالة الطلب', 'Final status'), tr('قرارات الاعتماد', 'Approvals'), tr('سبب الطلب', 'Reason'),
      tr('ملاحظات', 'Notes'), tr('زميل التغطية', 'Covering colleague'), tr('تسليم المهام', 'Handover'),
    ];
    const rows = staffRequests.map(r => {
      const user = byId.get(r.employeeId);
      return [
        r.id, user?.employeeCode, actorName(r.employeeId), user && departmentNames(user, isRtl),
        r.leaveType === 'unpaid' ? tr('إجازة بدون أجر', 'Unpaid leave') : t(`leave_${r.leaveType}`),
        calendarDate(r.createdAt), r.startDate, r.endDate, r.startTime, r.endTime, r.durationUnits,
        r.unit === 'hours' ? t('hoursUnit') : t('daysUnit'), decisions[r.status], approvals(r), r.reason,
        r.notes, r.proxyEmployeeId && isStaffId(r.proxyEmployeeId) ? actorName(r.proxyEmployeeId) : '', r.handoverNotes,
      ];
    });
    exportToExcel(`Geoinformatics_All_Leaves_${todayStr}`, headers, rows, tr('الطلبات', 'Leave requests'));
  };

  const taskAssignees = (task: typeof tasks[number]) =>
    [...new Set(task.assigneeIds ?? [])].filter(isStaffId).map(id => actorName(id)).join('\n');
  const taskStatus = (task: typeof tasks[number]) =>
    TASK_STAGE_META[isTaskArchived(task) ? 'cancelled' : task.status]?.[isRtl ? 'ar' : 'en'] || '—';

  const handleExportAllTasksCSV = () => {
    const headers = [
      tr('رقم المهمة', 'Task ID'), tr('المشروع', 'Project'), tr('المهمة', 'Task'), tr('القسم', 'Department'),
      tr('أنشأها', 'Created by'), tr('المكلفون', 'Assignees'), tr('الأولوية', 'Priority'), tr('الحالة', 'Status'),
      tr('الإنجاز', 'Progress'), tr('الوقت المقدر', 'Estimated time'), tr('إجمالي وقت الفريق المسجل', 'Team time logged · all dates'),
      tr('تاريخ البدء', 'Start date'), tr('تاريخ الاستحقاق', 'Due date'), tr('وقت الاستحقاق', 'Due time'),
      tr('تاريخ الإنجاز الفعلي', 'Completed on'), tr('آخر تغيير للحالة', 'Last status change'), tr('الأرشفة', 'Archived on'),
      tr('متأخرة', 'Overdue'), tr('خطوات مكتملة', 'Completed steps'), tr('إجمالي الخطوات', 'Total steps'),
      tr('الوصف', 'Description'), tr('ملاحظات', 'Notes'), tr('التقييم من 100', 'Review score out of 100'),
      tr('ملاحظات المدير', 'Manager review'), tr('عدد المرفقات', 'Attachments'), tr('عدد التعليقات', 'Comments'),
    ];
    const rows = tasks.map(task => {
      const archived = isTaskArchived(task);
      const completed = task.status === 'completed' || archived ? calendarDate(task.completedAt) ||
        task.stageHistory?.filter(entry => entry.to === 'completed').map(entry => calendarDate(entry.timestamp)).filter(Boolean).sort().at(-1) : null;
      return [
        task.id, task.projectName, task.title, departmentName(taskDepartment(task, users), isRtl),
        actorName(task.creatorId), taskAssignees(task), t(`priority_${task.priority}`), taskStatus(task),
        Number.isFinite(task.progressPercent) ? task.progressPercent / 100 : null,
        duration(task.estimatedHours * 60), duration(task.actualHours * 60),
        calendarDate(task.startDate), calendarDate(task.dueDate), task.deadlineTime, completed,
        calendarDate(task.lastStatusChangedAt), calendarDate(task.archivedAt),
        archived || !task.dueDate ? null : isTaskOverdue(task) ? tr('نعم', 'Yes') : tr('لا', 'No'),
        task.subtasks?.filter(step => step.isCompleted).length, task.subtasks?.length,
        task.description, task.notes, task.reviewScore, task.managerReviewNotes, task.attachments?.length, task.comments?.length,
      ];
    });
    exportToExcel(`Geoinformatics_All_Tasks_${todayStr}`, headers, rows, tr('المهام', 'Tasks'),
      headers.map((_, index) => index === 8 ? '0.0%' : index === 9 || index === 10 ? '[h]:mm' : undefined));
  };

  const handleExportAllKPICSV = () => {
    const headers = [
      'Code',
      'Name',
      'Department',
      'Attendance (20%)',
      'Work Deliverables (40%)',
      'Behavior & Ethics (20%)',
      'Self-Development (20%)',
      'Total Score (%)',
      'Evaluation Month',
    ];
    const rows = evaluatedUsers.map((u) => {
      const k = scores.get(u.id);
      return [
        u.employeeCode,
        u.nameEn,
        departmentNames(u, isRtl),
        k?.attendance ?? '—',
        k?.work ?? '—',
        k?.behavior ?? '—',
        k?.selfDev ?? '—',
        k?.totalScore ?? '',
        k ? [k.month, k.year].join('/') : '',
      ];
    });
    exportToExcel(`Geoinformatics_All_KPI_Evaluations_${todayStr}`, headers, rows, 'KPI');
  };

  const handleExportAllAuditLogsCSV = () => {
    const headers = ['Timestamp', 'User', 'Action', 'Module', 'Details'];
    const rows = auditLogs.map((a) => [a.timestamp, a.userName, a.action, a.module, a.details]);
    exportToExcel(`Geoinformatics_All_Security_Audit_Logs_${todayStr}`, headers, rows, 'Audit log');
  };


  const handleExportCurrentTable = () => {
    if (attendanceType) exportAttendance(visibleAttendance, attendanceType + '_' + period);
    else if (activeReport === 'leaves') {
      const rows = users.map(user => [user.employeeCode, isRtl ? user.nameAr : user.nameEn,
        ...['annual', 'casual', 'sick'].map(type => leaveBalances.find(b => b.employeeId === user.id && b.leaveType === type)?.remaining ?? '')]);
      exportToExcel('Leave_Balances_' + todayStr, ['Code','Employee','Annual','Casual','Sick'], rows, 'Balances');
    }
    else if (activeReport === 'tasks') handleExportAllTasksCSV();
    else if (activeReport === 'kpi') handleExportAllKPICSV();
    else if (activeReport === 'audit') handleExportAllAuditLogsCSV();
  };

  const reportTypes = [
    { id: 'daily_attendance', label: isRtl ? 'تقرير الحضور اليومي' : 'Daily Attendance Report' },
    { id: 'timesheet', label: isRtl ? 'سجل الساعات الشهري (Timesheet)' : 'Monthly Timesheets' },
    { id: 'overtime', label: isRtl ? 'تقرير العمل الإضافي (Overtime)' : 'Overtime Report' },
    { id: 'late_early', label: isRtl ? 'التأخير والانصراف المبكر' : 'Late & Early Leave' },
    { id: 'geofence_exceptions', label: isRtl ? 'استثناءات النطاق الجغرافي' : 'Geofence Exceptions' },
    { id: 'leaves', label: isRtl ? 'تقرير أرصدة الإجازات' : 'Leave Balances & Usage' },
    { id: 'tasks', label: isRtl ? 'تقرير إنجاز المهام والمشاريع' : 'Tasks & Deliverables' },
    { id: 'kpi', label: isRtl ? 'تقرير تقييم الأداء الشامل KPI' : 'Master KPI Performance' },
    { id: 'audit', label: isRtl ? 'سجل العمليات والرقابة' : 'Security & Audit Logs' },
  ];

  if (!canAccessCompanyReports) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <Shield className="mx-auto h-10 w-10 text-blue-600" />
        <h1 className="mt-4 text-lg font-bold text-slate-900">{isRtl ? 'تقارير الشركة محمية' : 'Company reports are protected'}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          {isRtl ? 'يمكنك الاطلاع على بياناتك الشخصية من صفحات الحضور والمهام وتقييم الأداء فقط.' : 'Use Attendance, Tasks, and KPI pages for your own private records.'}
        </p>
      </div>
    );
  }

  if (!dataReady) return <p role="status">{isRtl ? 'بانتظار تحميل بيانات التقارير' : 'Waiting for report data'}</p>;

  return (
    <div className="space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-slate-700 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {downloadScope === 'all_data' && activeReport === 'audit' ? (isRtl ? 'سجل العمليات' : 'Activity records') : (isRtl ? 'التقارير وملفات الموظفين' : 'Reports and employee records')}
            </h1>
            {downloadScope === 'per_person' && assistantDockRef && <div ref={assistantDockRef} className="no-print executive-assistant-dock ms-auto" />}
          </div>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {isRtl
              ? 'اختر التقرير المطلوب، راجع بياناته، ثم نزّله بالتنسيق المناسب.'
              : 'Choose a report, review the records, and export the file you need.'}
          </p>
        </div>

        {downloadScope === 'all_data' && <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={triggerPrintReport}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold border border-slate-300 transition flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('exportPdf')}</span>
          </button>
          <button
            onClick={handleExportCurrentTable}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-xs transition flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isRtl ? 'تنزيل الجدول Excel' : 'Download Excel'}</span>
          </button>
        </div>}
      </div>

      {/* CORE DOWNLOAD CENTER PANEL: تنزيل المعلومات كلها أو لكل شخص */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900 sm:p-6 space-y-5">
        <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">
                {isRtl ? 'تجهيز الملفات' : 'Prepare your export'}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {isRtl
                ? 'اختر بين تنزيل حزمة بيانات الشركة بالكامل أو تحديد موظف معين لتنزيل ملفه الشامل.'
                : 'Select between bulk company-wide data exports or downloading an individual employee dossier.'}
            </p>
          </div>

          {/* Toggle Switch: All Data vs Per Person */}
          <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 dark:bg-slate-800">
            <button
              onClick={() => setDownloadScope('all_data')}
              aria-pressed={downloadScope === 'all_data'}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition ${
                downloadScope === 'all_data'
                  ? 'bg-blue-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderArchive className="w-3.5 h-3.5" />
              <span>{isRtl ? 'سجلات الشركة' : 'Company records'}</span>
            </button>
            <button
              ref={employeeFileTab}
              onClick={() => setDownloadScope('per_person')}
              aria-pressed={downloadScope === 'per_person'}
              className={`flex scroll-mt-24 items-center gap-2 px-3 py-1.5 rounded-lg transition ${
                downloadScope === 'per_person'
                  ? 'bg-blue-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>{isRtl ? 'ملف موظف' : 'Employee file'}</span>
            </button>
          </div>
        </div>

        {/* VIEW 1: تنزيل المعلومات كلها (All Data Export) */}
        {downloadScope === 'all_data' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {/* Option 1: All Employees Master */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-700 flex flex-col justify-between space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-2">
                      <Users className="w-4 h-4 text-blue-600" />
                      {isRtl ? 'سجل الموظفين بالكامل' : 'All Employees Master Roster'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-bold dark:bg-blue-950 dark:text-blue-200">
                      {users.length} members
                    </span>
                  </div>
                  <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">
                    {isRtl
                      ? 'البيانات الشخصية، الأكواد، الأقسام، الرتب الوظيفية، وبيانات الاتصال.'
                      : 'Complete roster with job titles, departments, emails, phones, and join dates.'}
                  </p>
                </div>
                <button
                  onClick={handleExportAllEmployeesCSV}
                  className="w-full py-2 rounded-lg bg-white border border-slate-200 hover:border-blue-400 text-blue-700 hover:bg-blue-50 font-semibold text-xs transition flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'تنزيل سجل الموظفين Excel' : 'Download Employees Excel'}</span>
                </button>
              </div>

              {/* Option 2: All Attendance & Timesheets */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-700 flex flex-col justify-between space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-2">
                      <Clock className="w-4 h-4 text-emerald-600" />
                      {isRtl ? 'الحضور والانصراف والإضافي' : 'All Attendance & Overtime'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold dark:bg-emerald-950 dark:text-emerald-200">
                      {staffAttendance.length} {tr('سجل', 'logs')}
                    </span>
                  </div>
                  <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">
                    {isRtl
                      ? 'ساعات الحضور والانصراف، الساعات الصافية، والإضافي، والسياج الجغرافي.'
                      : 'Punch logs, required vs worked hours, overtime, and geofence locations.'}
                  </p>
                </div>
                <button
                  onClick={() => exportAttendance()}
                  className="w-full py-2 rounded-lg bg-white border border-slate-200 hover:border-emerald-400 text-emerald-700 hover:bg-emerald-50 font-semibold text-xs transition flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'تنزيل سجلات الحضور Excel' : 'Download Attendance Excel'}</span>
                </button>
              </div>

              {/* Option 3: All Leaves & Dual Approval */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-700 flex flex-col justify-between space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-2">
                      <Shield className="w-4 h-4 text-purple-600" />
                      {isRtl ? 'الإجازات والاعتماد الثنائي' : 'All Leaves & Dual Approvals'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 font-bold dark:bg-purple-950 dark:text-purple-200">
                      {staffRequests.length} {tr('طلب', 'requests')}
                    </span>
                  </div>
                  <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">
                    {isRtl
                      ? 'أرصدة الإجازات، طلبات الإذن والعمل عن بعد، وسجل الموافقات.'
                      : 'Balances, WFH requests, and dual approval sign-offs with final status.'}
                  </p>
                </div>
                <button
                  onClick={handleExportAllLeavesCSV}
                  className="w-full py-2 rounded-lg bg-white border border-slate-200 hover:border-purple-400 text-purple-700 hover:bg-purple-50 font-semibold text-xs transition flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'تنزيل سجل الإجازات Excel' : 'Download Leaves Excel'}</span>
                </button>
              </div>

              {/* Option 4: Spatial Tasks & GIS Projects */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-700 flex flex-col justify-between space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-2">
                      <Layers className="w-4 h-4 text-blue-600" />
                      {isRtl ? 'مهام ومشاريع GIS والاستشعار' : 'All GIS & Spatial Tasks'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-bold dark:bg-blue-950 dark:text-blue-200">
                      {tasks.length} tasks
                    </span>
                  </div>
                  <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">
                    {isRtl
                      ? 'حالة المهام، نسب الإنجاز، الساعات المقدرة والمسجلة، وتقييمات الجودة.'
                      : 'Task titles, spatial projects, progress %, actual hours, and review scores.'}
                  </p>
                </div>
                <button
                  onClick={handleExportAllTasksCSV}
                  className="w-full py-2 rounded-lg bg-white border border-slate-200 hover:border-blue-400 text-blue-700 hover:bg-blue-50 font-semibold text-xs transition flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'تنزيل سجل المهام Excel' : 'Download Tasks Excel'}</span>
                </button>
              </div>

              {/* Option 5: Master KPI Performance */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-700 flex flex-col justify-between space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-2">
                      <Award className="w-4 h-4 text-amber-500" />
                      {isRtl ? 'تقييمات الأداء الشاملة KPI' : 'Master KPI Evaluations'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold dark:bg-amber-950 dark:text-amber-200">
                      4 Pillars
                    </span>
                  </div>
                  <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">
                    {isRtl
                      ? 'درجات الحضور (20%)، الإنجاز (40%)، السلوك (20%)، والتطوير الذاتي (20%).'
                      : 'Scores across all 4 evaluation pillars with overall performance grades.'}
                  </p>
                </div>
                <button
                  onClick={handleExportAllKPICSV}
                  className="w-full py-2 rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-amber-700 hover:bg-amber-50 font-semibold text-xs transition flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'تنزيل تقييمات KPI Excel' : 'Download KPI Excel'}</span>
                </button>
              </div>

              {/* Option 6: Security Audit Logs */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-700 flex flex-col justify-between space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-2">
                      <Shield className="w-4 h-4 text-rose-600" />
                      {isRtl ? 'سجل العمليات والرقابة Audit' : 'Security & Audit Logs'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-bold dark:bg-rose-950 dark:text-rose-200">
                      {auditLogs.length} events
                    </span>
                  </div>
                  <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">
                    {isRtl
                      ? 'سجل التعديلات والاعتمادات وحركات تسجيل الدخول وتغييرات البيانات.'
                      : 'Timestamped administrative actions, approvals, and security events.'}
                  </p>
                </div>
                <button
                  onClick={handleExportAllAuditLogsCSV}
                  className="w-full py-2 rounded-lg bg-white border border-slate-200 hover:border-rose-400 text-rose-700 hover:bg-rose-50 font-semibold text-xs transition flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'تنزيل سجل الرقابة Excel' : 'Download Audit Excel'}</span>
                </button>
              </div>
            </div>

            {/* MASTER ONE-CLICK COMPLETE BACKUP BUNDLE (JSON) */}
            <div className="rounded-xl border border-slate-700 bg-slate-900 p-5 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ArrowDownToLine className="w-5 h-5 text-blue-400" />
                  <h3 className="font-bold text-sm">
                    {isRtl ? 'تنزيل الحزمة الشاملة لكافة بيانات الشركة (Full JSON Archive)' : 'Full Company Data Archive (Complete JSON)'}
                  </h3>
                </div>
                <p className="text-xs text-slate-300">
                  {isRtl
                    ? 'تنزيل ملف واحد متكامل يحتوي على كافة الموظفين، الحضور، الإجازات، مهام GIS، ونتائج التقييمات.'
                    : 'Download a single structured JSON archive containing every table and record across the platform.'}
                </p>
              </div>
              <button
                onClick={handleExportAllCompanyArchiveJSON}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md transition flex items-center gap-2 shrink-0"
              >
                <FolderArchive className="w-4 h-4" />
                <span>{isRtl ? 'تنزيل الحزمة الشاملة الآن' : 'Download Complete Archive'}</span>
              </button>
            </div>
          </div>
        )}

        {downloadScope === 'per_person' && (
          <EmployeeMonthPreview users={users} employee={selectedUser} month={payrollMonth} today={todayStr}
            onEmployee={setSelectedEmployeeId} onMonth={setPayrollMonth}
            latestKpi={selectedUser && hasPersonalKpi(selectedUser) ? scores.get(selectedUser.id)?.totalScore : undefined} />
        )}
      </div>

      {downloadScope === 'all_data' && <>
      {/* Reports Selector Tabs for Display Table */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {reportTypes.map((rep) => (
          <button
            key={rep.id}
            onClick={() => setActiveReport(rep.id as any)}
            className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
              activeReport === rep.id
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            {rep.label}
          </button>
        ))}
      </div>

      {/* Report Data Preview Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-3 items-center justify-between">
          <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider">
            {reportTypes.find((r) => r.id === activeReport)?.label}
          </h3>
          {attendanceType && <label className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
            {dayReport ? (isRtl ? 'اليوم' : 'Day') : (isRtl ? 'الشهر' : 'Month')}
            <input type={dayReport ? 'date' : 'month'} value={period} className="rounded-lg border border-slate-300 bg-white p-2"
              onChange={e => (dayReport ? setReportDay : setReportMonth)(e.target.value || undefined)} />
            <bdi>{visibleAttendance.length} {isRtl ? 'سجل' : 'records'}</bdi>
          </label>}
        </div>

        <div className="overflow-x-auto">
          {attendanceType && !visibleAttendance.length && <p role="status" className="p-6 text-center text-sm text-slate-600">
            {isRtl ? 'لا توجد سجلات في الفترة المحددة.' : 'No matching records for this period.'}
          </p>}
          {attendanceType && visibleAttendance.length > 0 && (
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                <tr>
                  <th className="p-3 text-start">{t('date')}</th>
                  <th className="p-3 text-start">{isRtl ? 'الكود' : 'Code'}</th>
                  <th className="p-3 text-start">{isRtl ? 'الموظف' : 'Employee'}</th>
                  {isFullAccessUser && <th className="p-3 text-start">{isRtl ? 'موقع الحضور' : 'Attendance location'}</th>}
                  <th className="p-3 text-start">{t('checkedInAt')}</th>
                  <th className="p-3 text-start">{t('checkedOutAt')}</th>
                  <th className="p-3 text-start">{tr('صافي العمل', 'Net work')}</th>
                  <th className="p-3 text-start">{tr('الإضافي', 'Overtime')}</th>
                  <th className="p-3 text-start">{tr('التأخير', 'Late')}</th>
                  <th className="p-3 text-start">{tr('الانصراف المبكر', 'Early departure')}</th>
                  <th className="p-3 text-start">{tr('الإذن المحتسب', 'Credited permission')}</th>
                  <th className="p-3 text-start">{t('status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {visibleAttendance.map((r) => {
                  const emp = byId.get(r.employeeId);
                  const day = visibleDays.get(r.id)?.day;
                  const name = actorName(r.employeeId);
                  const month = r.date.slice(0, 7);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono whitespace-nowrap"><bdi>{r.date}</bdi></td>
                      <td className="p-3 font-mono font-bold text-blue-700">{emp?.employeeCode}</td>
                      <td className="p-3 font-bold text-slate-900">
                        {emp && day && month <= todayStr.slice(0, 7) ? <>
                          <button type="button" onClick={() => openEmployeeMonth(emp.id, month)}
                            className="min-h-10 cursor-pointer text-start text-blue-700 underline decoration-blue-300 underline-offset-4 hover:decoration-current dark:text-blue-300"
                            aria-label={tr('عرض كشف الشهر', 'Open monthly statement') + ' · ' + name + ' · ' + month}>
                            <bdi>{name}</bdi>
                          </button>
                          <bdi className="hidden print:inline">{name}</bdi>
                        </> : <bdi>{name}</bdi>}
                      </td>
                      {isFullAccessUser && <td className="p-3">{day?.location || '—'}</td>}
                      <td className="p-3 font-mono"><bdi>{r.checkInTime || '—'}</bdi></td>
                      <td className="p-3 font-mono text-slate-500"><bdi>{r.checkOutTime || '—'}</bdi></td>
                      <td className="p-3 font-mono font-bold">{hours(day?.workMinutes)}</td>
                      <td className="p-3 tabular-nums">{hours(day?.overtimeMinutes)}</td>
                      <td className="p-3 tabular-nums">{hours(day?.lateMinutes)}</td>
                      <td className="p-3 tabular-nums">{hours(day?.earlyMinutes)}</td>
                      <td className="p-3 tabular-nums">{hours(day?.permissionMinutes)}</td>
                      <td className="min-w-40 p-3">
                        <span className="font-semibold">{day?.status || unmatched}</span>
                        {day?.review && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">{day.review}</p>}
                        {day?.requests && <p className="mt-1 whitespace-pre-line text-slate-600 dark:text-slate-300">{day.requests}</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {activeReport === 'leaves' && (
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                <tr>
                  <th className="p-3 text-start">{isRtl ? 'الكود' : 'Code'}</th>
                  <th className="p-3 text-start">{isRtl ? 'الموظف' : 'Employee'}</th>
                  <th className="p-3 text-start">{isRtl ? 'متبقي الاعتيادي' : 'Annual Remaining'}</th>
                  <th className="p-3 text-start">{isRtl ? 'متبقي العارضة' : 'Casual Remaining'}</th>
                  <th className="p-3 text-start">{isRtl ? 'متبقي المرضي' : 'Sick Remaining'}</th>
                  <th className="p-3 text-start">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {users.map((u) => {
                  const bAnnual = leaveBalances.find((b) => b.employeeId === u.id && b.leaveType === 'annual')?.remaining ?? '—';
                  const bCasual = leaveBalances.find((b) => b.employeeId === u.id && b.leaveType === 'casual')?.remaining ?? '—';
                  const bSick = leaveBalances.find((b) => b.employeeId === u.id && b.leaveType === 'sick')?.remaining ?? '—';
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono font-bold text-blue-700">{u.employeeCode}</td>
                      <td className="p-3 font-bold text-slate-900">{isRtl ? u.nameAr : u.nameEn}</td>
                      <td className="p-3 font-mono">{bAnnual} {isRtl ? 'يوم' : 'days'}</td>
                      <td className="p-3 font-mono">{bCasual} {isRtl ? 'يوم' : 'days'}</td>
                      <td className="p-3 font-mono">{bSick} {isRtl ? 'يوم' : 'days'}</td>
                      <td className="p-3">
                        <button
                          onClick={() => {
                            const empAtt = attendanceRecords.filter((r) => r.employeeId === u.id);
                            const empLeaves = leaveRequests.filter((l) => l.employeeId === u.id);
                            const empBalances = leaveBalances.filter((b) => b.employeeId === u.id);
                            const empTasks = tasks.filter((t) => t.assigneeIds.includes(u.id));
                            const empKpi = kpiRecords.filter(k => k.employeeId === u.id && k.status === 'published');
                            void exportIndividualEmployeeDossierWord(u, empAtt, empLeaves, empBalances, empTasks, empKpi, isFullAccessUser ? geofenceZones : undefined);
                          }}
                          className="text-blue-600 font-semibold hover:underline flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'تنزيل ملف Word' : 'Download Word'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {activeReport === 'kpi' && (
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                <tr>
                  <th className="p-3 text-start">Code</th>
                  <th className="p-3 text-start">Employee</th>
                  <th className="p-3 text-start">Attendance (20%)</th>
                  <th className="p-3 text-start">Work (40%)</th>
                  <th className="p-3 text-start">Behavior (20%)</th>
                  <th className="p-3 text-start">Self-Dev (20%)</th>
                  <th className="p-3 text-start">Total (100%)</th>
                  <th className="p-3 text-start">{isRtl ? 'آخر تقييم' : 'Latest period'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {evaluatedUsers.map((u) => {
                  const k = scores.get(u.id);
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono font-bold text-blue-700">{u.employeeCode}</td>
                      <td className="p-3 font-bold text-slate-900">{isRtl ? u.nameAr : u.nameEn}</td>
                      <td className="p-3 font-mono">{k?.attendance ?? '—'}</td>
                      <td className="p-3 font-mono">{k?.work ?? '—'}</td>
                      <td className="p-3 font-mono">{k?.behavior ?? '—'}</td>
                      <td className="p-3 font-mono">{k?.selfDev ?? '—'}</td>
                      <td className="p-3 font-mono font-black text-blue-900">{k ? k.totalScore + '%' : '—'}</td>
                      <td className="p-3"><bdi>{k ? [k.month, k.year].join('/') : '—'}</bdi></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {activeReport === 'tasks' && (
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                <tr>
                  <th className="p-3 text-start">{tr('المشروع', 'Project')}</th>
                  <th className="p-3 text-start">{tr('المهمة', 'Task')}</th>
                  <th className="p-3 text-start">{tr('القسم', 'Department')}</th>
                  <th className="p-3 text-start">{tr('المكلفون', 'Assignees')}</th>
                  <th className="p-3 text-start">{tr('الإنجاز', 'Progress')}</th>
                  <th className="p-3 text-start">{tr('الحالة', 'Status')}</th>
                  <th className="p-3 text-start">{tr('تاريخ الاستحقاق', 'Due date')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {tasks.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="p-3 font-bold text-slate-900">{t.projectName}</td>
                    <td className="p-3 text-slate-800">{t.title}</td>
                    <td className="p-3 font-medium text-slate-600">{departmentName(taskDepartment(t, users), isRtl)}</td>
                    <td className="p-3 whitespace-pre-line">{taskAssignees(t) || '—'}</td>
                    <td className="p-3 font-bold text-blue-700"><bdi dir="ltr">{Number.isFinite(t.progressPercent) ? t.progressPercent + '%' : '—'}</bdi></td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700">
                        {taskStatus(t)}
                      </span>
                    </td>
                    <td className="p-3 font-mono whitespace-nowrap text-slate-500"><bdi>{calendarDate(t.dueDate) || '—'}</bdi></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeReport === 'audit' && (
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                <tr>
                  <th className="p-3 text-start">Timestamp</th>
                  <th className="p-3 text-start">User</th>
                  <th className="p-3 text-start">Module</th>
                  <th className="p-3 text-start">Action</th>
                  <th className="p-3 text-start">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {auditLogs.slice(0, 15).map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="p-3 font-mono text-slate-500">{a.timestamp}</td>
                    <td className="p-3 font-bold text-slate-900">{a.userName}</td>
                    <td className="p-3 font-mono uppercase text-blue-700">{a.module}</td>
                    <td className="p-3 font-semibold text-slate-800">{a.action}</td>
                    <td className="p-3 text-slate-500 max-w-xs truncate">{a.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      </>}
    </div>
  );
};
