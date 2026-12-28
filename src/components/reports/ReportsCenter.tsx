import { departmentNames, departmentName, taskDepartment } from '../../utils/departments';
import { latestPublished } from '../../utils/kpiSummary';
import { hasPersonalKpi, tracksPersonalAttendance } from '../../utils/accountNavigation';
import { workCalendar } from '../../utils/workCalendar';
import { attendanceDayKey } from '../../utils/attendanceDays';
import { attendanceReportRows, type AttendanceReport } from '../../utils/attendanceReportRows';
import { displayedAttendanceStatus, isAttendanceLocationUnknown } from '../../utils/geoUtils';
import { useCompanyDate } from '../../hooks/useCompanyDate';
import { isSystemAccount } from '../../utils/employeeEligibility';
import { attendanceWorksiteLabel } from '../../utils/attendanceWorksite';
import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  FileSpreadsheet,
  Download,
  Printer,
  Search,
  Filter,
  Calendar,
  Clock,
  CheckCircle,
  AlertTriangle,
  Users,
  Award,
  Database,
  User,
  Shield,
  Layers,
  FolderArchive,
  ArrowDownToLine,
  Building,
} from 'lucide-react';
import { UserAvatar } from '../common/UserAvatar';
import { classifyAttendanceDay } from '../../utils/attendanceReportDay';
import {
  exportToExcel,
  exportToJSON,
  exportIndividualEmployeeDossierWord,
  triggerPrintReport,
} from '../../utils/exportUtils';

interface ReportsCenterProps {
  initialReport?: 'daily_attendance' | 'audit';
}

export const ReportsCenter: React.FC<ReportsCenterProps> = ({ initialReport = 'daily_attendance' }) => {
  const { users: accounts, currentUser, isFullAccessUser } = useAuth();
  const users = accounts.filter(user => !isSystemAccount(user));
  const todayStr = useCompanyDate();
  const { attendanceRecords, duplicateAttendanceDays, leaveRequests, leaveBalances, tasks, kpiRecords, auditLogs, workSchedules, holidays, geofenceZones, dataReady } = useData();
  const { t, isRtl } = useLanguage();
  const canAccessCompanyReports = isFullAccessUser;

  // Export Mode: 'all_data' (تنزيل المعلومات كلها) vs 'per_person' (تنزيل لكل شخص)
  const [downloadScope, setDownloadScope] = useState<'all_data' | 'per_person'>('all_data');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(users[0]?.id || 'emp_badawy');
  const [payrollMonth, setPayrollMonth] = useState(() => todayStr.slice(0, 7));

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
  const visibleAttendance = attendanceType ? attendanceReportRows(attendanceRecords, geofenceZones, attendanceType, period) : [];
  const duplicateLabel = isRtl ? 'أكثر من تسجيل في نفس اليوم، احتُسب سجل واحد' : 'Multiple entries for this day, counted once';

  const scores = latestPublished(kpiRecords);
  const evaluatedUsers = users.filter(hasPersonalKpi);

  const selectedUser = users.find((u) => u.id === selectedEmployeeId) || users[0];
  const selectedUserAttendance = attendanceRecords.filter((r) => r.employeeId === selectedUser?.id);
  const selectedUserLeaves = leaveRequests.filter((l) => l.employeeId === selectedUser?.id);
  const selectedUserBalances = leaveBalances.filter((b) => b.employeeId === selectedUser?.id);
  const selectedUserTasks = tasks.filter((t) => t.assigneeIds.includes(selectedUser?.id));
  const selectedUserKpi = selectedUser && hasPersonalKpi(selectedUser) ? scores.get(selectedUser.id) : undefined;

  const downloadMonthlyAttendance = () => {
    if (!selectedUser || !/^\d{4}-\d{2}$/.test(payrollMonth)) return;
    const [year, month] = payrollMonth.split('-').map(Number);
    if (month < 1 || month > 12) return;
    const calendar = workCalendar(workSchedules, holidays);
    const schedule = calendar.scheduleFor(selectedUser);
    const today = todayStr;
    const rows = Array.from({ length: new Date(Date.UTC(year, month, 0)).getUTCDate() }, (_, index) => {
      const date = `${payrollMonth}-${String(index + 1).padStart(2, '0')}`;
      const records = selectedUserAttendance.filter((record) => record.date === date);
      const requests = selectedUserLeaves.filter((request) => request.startDate <= date && request.endDate >= date);
      const holiday = calendar.holidayOn(date);
      const workday = calendar.isWorkday(selectedUser, date);
      const exempt = !tracksPersonalAttendance(selectedUser);
      const category = duplicateAttendanceDays.has(attendanceDayKey(selectedUser.id, date)) ? 'سجلات متعددة — احتُسب سجل واحد للمراجعة' :
        classifyAttendanceDay({ date, today, joiningDate: selectedUser.joiningDate, exempt,
        records, requests, holidayName: holiday?.nameAr || holiday?.nameEn, scheduleKnown: true, workday });
      return (records.length ? records : [undefined]).map((record) => [date, selectedUser.employeeCode, selectedUser.nameAr, category, record?.checkInTime ?? '', record?.checkOutTime ?? '', record?.status ?? '', record?.netWorkedHours ?? '', record?.regularHours ?? '', record?.requiredDailyHours ?? '', record?.overtimeHours ?? '', record?.lateMinutes ?? '', record?.earlyLeaveMinutes ?? '', record?.approvedPermissionMinutes ?? 0, record?.breakDurationMinutes ?? '', record?.statusNotes ?? '', record?.employeeNote ?? '', requests.map((request) => `${request.leaveType}: ${request.status} (${request.durationUnits} ${request.unit})`).join(' | '), requests.flatMap((request) => request.approvalSteps.map((step) => `${users.find((user) => user.id === step.approverId)?.nameEn || step.approverName}: ${step.status}`)).join(' | '), record?.reviewStatus ?? '', ...(isFullAccessUser ? [record ? attendanceWorksiteLabel(record, geofenceZones) : ''] : [])]);
    }).flat();
    const monthlyRecords = selectedUserAttendance.filter((record) => record.date.startsWith(`${payrollMonth}-`));
    const summary = [
      ['تقرير الحضور الشهري', payrollMonth],
      ['الدوام', schedule?.nameAr || schedule?.nameEn || 'الدوام الافتراضي من الأحد للخميس'],
      ['الموظف', selectedUser.nameAr], ['الكود', selectedUser.employeeCode], ['المسمى الوظيفي', selectedUser.jobTitleAr],
      ['أيام لها سجل حضور', new Set(monthlyRecords.map((record) => record.date)).size],
      ['أيام بتسجيلات متعددة للمراجعة', monthlyRecords.filter(r => duplicateAttendanceDays.has(attendanceDayKey(r.employeeId, r.date))).length],
      ['أيام العمل عن بُعد المسجلة', new Set(monthlyRecords.filter((record) => record.status === 'remote_approved').map((record) => record.date)).size],
      ['صافي ساعات العمل', Number(monthlyRecords.reduce((sum, record) => sum + (record.netWorkedHours || 0), 0).toFixed(2))],
      ['ساعات إضافية', Number(monthlyRecords.reduce((sum, record) => sum + (record.overtimeHours || 0), 0).toFixed(2))],
      ['دقائق التأخير', monthlyRecords.reduce((sum, record) => sum + (record.lateMinutes || 0), 0)],
      ['دقائق الأذونات المحتسبة', monthlyRecords.reduce((sum, record) => sum + (record.approvedPermissionMinutes || 0), 0)],
      ['أيام بلا سجل تحتاج مراجعة', rows.filter((row) => row[3] === 'لا يوجد سجل — مراجعة الغياب').length],
      ['تنبيه', 'راجع السجلات الناقصة والأذونات قبل اعتماد تقفيل الرواتب.'],
    ];
    exportToExcel(`Attendance_${selectedUser.employeeCode}_${payrollMonth}`, ['التاريخ', 'الكود', 'الموظف', 'حالة اليوم', 'الحضور', 'الانصراف', 'حالة الحضور', 'الساعات المحتسبة', 'ساعات الدوام المحتسبة', 'الساعات المطلوبة', 'الإضافي', 'دقائق التأخير', 'دقائق الانصراف المبكر', 'دقائق الأذونات المحتسبة', 'الاستراحة بالدقائق', 'ملاحظات النظام', 'ملاحظة الموظف', 'الطلبات والأذونات', 'الموافقات', 'حالة المراجعة', ...(isFullAccessUser ? ['موقع الحضور'] : [])], rows, 'تفاصيل الأيام', summary);
  };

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

  const exportAttendance = (records = attendanceRecords, label = 'All_Attendance_Records_' + todayStr) => {
    const headers = ['Date', 'Code', 'Employee', 'Department', 'Check In', 'Check Out', 'Geofence Notes', 'Net Hours', 'Required', 'Overtime', 'Status', 'Late minutes', 'Early departure (min)', 'Credited permission (min)', 'Late permission status', 'Permission hours', 'Approvals', 'Employee daily note', 'Review', ...(isFullAccessUser ? ['Attendance location'] : [])];
    const rows = records.map((r) => {
      const u = users.find((emp) => emp.id === r.employeeId);
      const permits = leaveRequests.filter((request) => request.employeeId === r.employeeId && request.leaveType === 'late_arrival' && request.startDate <= r.date && request.endDate >= r.date);
      return [
        r.date,
        u?.employeeCode || '',
        u?.nameEn || '',
        u ? departmentNames(u, isRtl) : '',
        r.checkInTime,
        r.checkOutTime || '--',
        r.statusNotes || r.source,
        r.netWorkedHours,
        r.requiredDailyHours,
        r.overtimeHours,
        isAttendanceLocationUnknown(r) ? 'location_unavailable' : displayedAttendanceStatus(r, geofenceZones),
        r.lateMinutes ?? 0,
        r.earlyLeaveMinutes ?? 0,
        r.approvedPermissionMinutes ?? 0,
        permits.map((request) => request.status).join(' | ') || '—',
        permits.map((request) => `${request.durationUnits} ${request.unit}`).join(' | ') || '—',
        permits.flatMap((request) => request.approvalSteps.map((step) => `${users.find((user) => user.id === step.approverId)?.nameEn || step.approverName || step.approverId}: ${step.status}`)).join(' | ') || '—',
        r.employeeNote || '',
        duplicateAttendanceDays.has(attendanceDayKey(r.employeeId, r.date)) ? duplicateLabel : '',
        ...(isFullAccessUser ? [attendanceWorksiteLabel(r, geofenceZones, false)] : []),
      ];
    });
    exportToExcel('Geoinformatics_' + label, headers, rows, 'Attendance');
  };

  const handleExportAllLeavesCSV = () => {
    const headers = ['Request ID', 'Employee Code', 'Employee Name', 'Leave Type', 'Start Date', 'End Date', 'Duration', 'Approval route', 'Final Status'];
    const rows = leaveRequests.map((l) => {
      const u = users.find((emp) => emp.id === l.employeeId);
      return [
        l.id,
        u?.employeeCode || '',
        u?.nameEn || '',
        l.leaveType,
        l.startDate,
        l.endDate,
        `${l.durationUnits} ${l.unit}`,
        l.approvalSteps.map((step) => `${users.find((user) => user.id === step.approverId)?.nameEn || step.approverName || step.approverId}: ${step.status}`).join(' | ') || '—',
        l.status,
      ];
    });
    exportToExcel(`Geoinformatics_All_Leaves_${todayStr}`, headers, rows, 'Leave requests');
  };

  const handleExportAllTasksCSV = () => {
    const headers = ['Task ID', 'Project Name', 'Task Title', 'Department', 'Priority', 'Status', 'Due Date', 'Progress (%)', 'Estimated Hours', 'Actual Hours'];
    const rows = tasks.map((t) => [
      t.id,
      t.projectName,
      t.title,
      departmentName(taskDepartment(t, users), isRtl),
      t.priority,
      t.status,
      t.dueDate,
      `${t.progressPercent}%`,
      t.estimatedHours,
      t.actualHours,
    ]);
    exportToExcel(`Geoinformatics_All_Tasks_${todayStr}`, headers, rows, 'Tasks');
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

  // Export Individual Person Complete Dossier
  const handleExportSelectedEmployeeDossier = () => {
    if (!selectedUser) return;
    void exportIndividualEmployeeDossierWord(
      selectedUser,
      selectedUserAttendance,
      selectedUserLeaves,
      selectedUserBalances,
      selectedUserTasks,
      kpiRecords.filter(record => record.employeeId === selectedUser.id && record.status === 'published'),
      isFullAccessUser ? geofenceZones : undefined
    );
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
              {activeReport === 'audit' ? (isRtl ? 'سجل العمليات' : 'Activity records') : (isRtl ? 'التقارير وملفات الموظفين' : 'Reports and employee records')}
            </h1>
          </div>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {isRtl
              ? 'اختر التقرير المطلوب، راجع بياناته، ثم نزّله بالتنسيق المناسب.'
              : 'Choose a report, review the records, and export the file you need.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
        </div>
      </div>

      {/* CORE DOWNLOAD CENTER PANEL: تنزيل المعلومات كلها أو لكل شخص */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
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
              onClick={() => setDownloadScope('per_person')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition ${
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
                      {attendanceRecords.length} logs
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
                      {leaveRequests.length} requests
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

        {/* VIEW 2: تنزيل لكل شخص (Individual Employee 360° Dossier) */}
        {downloadScope === 'per_person' && (
          <div className="space-y-4">
            {/* Person Selector */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200">
              <label className="text-xs font-bold text-slate-700 whitespace-nowrap flex items-center gap-1.5">
                <User className="w-4 h-4 text-blue-600" />
                {isRtl ? 'اختر الموظف المطلوب:' : 'Select Employee:'}
              </label>
              <select
                value={selectedEmployeeId}
                onChange={(e) => setSelectedEmployeeId(e.target.value)}
                className="flex-1 py-1.5 px-3 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-800 focus:outline-hidden"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.employeeCode} - {isRtl ? u.nameAr : u.nameEn} ({isRtl ? u.jobTitleAr : u.jobTitleEn} - {departmentNames(u, isRtl)})
                  </option>
                ))}
              </select>
            </div>

            {/* Selected Person 360° Overview Card */}
            {selectedUser && (
              <div className="p-5 rounded-2xl border border-blue-200 bg-blue-50/30 space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <UserAvatar
                      src={selectedUser.avatarUrl}
                      name={isRtl ? selectedUser.nameAr : selectedUser.nameEn}
                      size="xl"
                      rounded="2xl"
                      className="border-2 border-white shadow-sm"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-slate-900 text-base">
                          {isRtl ? selectedUser.nameAr : selectedUser.nameEn}
                        </h3>
                        <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-mono font-bold text-xs">
                          {selectedUser.employeeCode}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {isRtl ? selectedUser.jobTitleAr : selectedUser.jobTitleEn} •{' '}
                        <span className="font-semibold text-blue-700">{departmentNames(selectedUser, isRtl)}</span>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {selectedUser.email} • {selectedUser.phone}
                      </p>
                    </div>
                  </div>

                  {/* Individual Download Buttons */}
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <label className="text-xs font-semibold text-slate-700">{isRtl ? 'شهر التقفيل' : 'Payroll month'} <input type="month" value={payrollMonth} onChange={(event) => setPayrollMonth(event.target.value)} className="rounded-lg border border-slate-300 bg-white p-2 text-slate-900" /></label>
                    <button type="button" onClick={downloadMonthlyAttendance} disabled={!payrollMonth} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{isRtl ? 'تنزيل الحضور الشهري Excel' : 'Download monthly attendance Excel'}</button>
                    <button
                      onClick={handleExportSelectedEmployeeDossier}
                      className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition flex items-center justify-center gap-2"
                    >
                      <Download className="w-4 h-4" />
                      <span>{isRtl ? 'تنزيل ملف الموظف Word' : 'Download Employee Word File'}</span>
                    </button>
                    <button
                      onClick={triggerPrintReport}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs border border-slate-300 transition flex items-center justify-center gap-1.5"
                      title={isRtl ? 'طباعة وحفظ كـ PDF' : 'Print / Save PDF'}
                    >
                      <Printer className="w-4 h-4" />
                      <span className="hidden sm:inline">{isRtl ? 'طباعة PDF' : 'Print PDF'}</span>
                    </button>
                  </div>
                </div>

                {/* 4 Summary Metric Badges for Selected Person */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-blue-100">
                  <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs">
                    <span className="text-[10px] text-slate-400 font-medium block">
                      {isRtl ? 'ساعات العمل المسجلة' : 'Attendance Hours'}
                    </span>
                    <span className="text-lg font-black text-slate-900">
                      {selectedUserAttendance.reduce((acc, r) => acc + r.netWorkedHours, 0).toFixed(1)}h
                    </span>
                    <span className="text-[10px] text-emerald-600 block font-semibold">
                      {selectedUserAttendance.length} punch days
                    </span>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs">
                    <span className="text-[10px] text-slate-400 font-medium block">
                      {isRtl ? 'رصيد الإجازة السنوية' : 'Annual leave balance'}
                    </span>
                    <span className="text-lg font-black text-purple-700">
                      {selectedUserBalances.find(b => b.leaveType === 'annual')?.remaining ?? '—'} {isRtl ? 'يوم' : 'days'}
                    </span>
                    <span className="text-[10px] text-slate-500 block">
                      {selectedUserLeaves.length} requested
                    </span>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs">
                    <span className="text-[10px] text-slate-400 font-medium block">
                      {isRtl ? 'المهام ومشاريع GIS' : 'Assigned Spatial Tasks'}
                    </span>
                    <span className="text-lg font-black text-blue-700">{selectedUserTasks.length}</span>
                    <span className="text-[10px] text-slate-500 block">
                      {selectedUserTasks.filter((t) => t.status === 'completed').length} completed
                    </span>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs">
                    <span className="text-[10px] text-slate-400 font-medium block">
                      {isRtl ? 'أحدث تقييم منشور' : 'Latest KPI Score'}
                    </span>
                    <span className="text-lg font-black text-amber-600">
                      {selectedUserKpi ? `${selectedUserKpi.totalScore}%` : '—'}
                    </span>
                    <span className="text-[10px] text-blue-600 font-bold block">{selectedUserKpi ? (isRtl ? 'تقييم منشور' : 'Published review') : (isRtl ? 'لا يوجد تقييم منشور' : 'No published review')}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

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
                  <th className="p-3 text-start">{t('netHours')}</th>
                  <th className="p-3 text-start">{isRtl ? 'إضافي (س)' : 'Overtime (h)'}</th>
                  <th className="p-3 text-start">{isRtl ? 'تأخير (د)' : 'Late (min)'}</th>
                  <th className="p-3 text-start">{isRtl ? 'انصراف مبكر (د)' : 'Early out (min)'}</th>
                  <th className="p-3 text-start">{t('status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {visibleAttendance.map((r) => {
                  const emp = users.find((u) => u.id === r.employeeId);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono">{r.date}</td>
                      <td className="p-3 font-mono font-bold text-blue-700">{emp?.employeeCode}</td>
                      <td className="p-3 font-bold text-slate-900">{isRtl ? emp?.nameAr : emp?.nameEn}</td>
                      {isFullAccessUser && <td className="p-3">{attendanceWorksiteLabel(r, geofenceZones, isRtl)}</td>}
                      <td className="p-3 font-mono text-emerald-700">{r.checkInTime}</td>
                      <td className="p-3 font-mono text-slate-500">{r.checkOutTime || '--'}</td>
                      <td className="p-3 font-mono font-bold">{r.netWorkedHours}h</td>
                      <td className="p-3 tabular-nums">{r.overtimeHours ?? '—'}</td>
                      <td className="p-3 tabular-nums">{r.lateMinutes ?? '—'}</td>
                      <td className="p-3 tabular-nums">{r.earlyLeaveMinutes ?? '—'}</td>
                      <td className="p-3">
                        <span className="font-semibold">
                          {isAttendanceLocationUnknown(r) ? (isRtl ? 'الموقع غير متاح' : 'Location unavailable') : t(displayedAttendanceStatus(r, geofenceZones))}
                        </span>
                        {duplicateAttendanceDays.has(attendanceDayKey(r.employeeId, r.date)) &&
                          <p className="mt-1 text-xs text-amber-700">{duplicateLabel}</p>}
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
                  <th className="p-3 text-start">Project Name</th>
                  <th className="p-3 text-start">Task Title</th>
                  <th className="p-3 text-start">Department</th>
                  <th className="p-3 text-start">Progress</th>
                  <th className="p-3 text-start">Status</th>
                  <th className="p-3 text-start">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {tasks.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="p-3 font-bold text-slate-900">{t.projectName}</td>
                    <td className="p-3 text-slate-800">{t.title}</td>
                    <td className="p-3 font-medium text-slate-600">{departmentName(taskDepartment(t, users), isRtl)}</td>
                    <td className="p-3 font-bold text-blue-700">{t.progressPercent}%</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700">
                        {t.status}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-slate-500">{t.dueDate}</td>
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
    </div>
  );
};
