import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { AttendanceRecord } from '../../types';
import {
  Clock,
  MapPin,
  CheckCircle,
  AlertTriangle,
  Filter,
  Search,
  Download,
  ShieldCheck,
  ShieldAlert,
  UserCheck,
  Check,
  X,
} from 'lucide-react';
import { LeafletMap } from '../common/LeafletMap';
import { exportToCSV, exportToExcel } from '../../utils/exportUtils';
import { UserAvatar } from '../common/UserAvatar';
import { displayedAttendanceStatus, isAttendanceLocationUnknown } from '../../utils/geoUtils';
import { companyDate } from '../../utils/companyDate';
import { attendancePosition, attendanceNewestFirst } from '../../utils/attendanceMap';
import { attendanceWorksite, attendanceWorksiteLabel, matchesAttendanceWorksiteFilter } from '../../utils/attendanceWorksite';
import { dailyOvertime, formatOvertime, matchesDashboardEmployee, matchesDashboardMetric, type AttendanceMetric, type DashboardTarget } from '../../utils/executiveSummary';

const formatCaptureTime = (value: string | undefined, isRtl: boolean) => {
  if (!value || !Number.isFinite(Date.parse(value))) return isRtl ? 'الوقت غير متاح' : 'Time unavailable';
  return new Date(value).toLocaleString(isRtl ? 'ar-EG' : 'en-GB', { timeZone: 'Africa/Cairo' });
};

interface AttendanceDashboardProps {
  scope?: 'my' | 'team';
  initialRecordId?: string;
  initialDashboardFilter?: Extract<DashboardTarget, { page: 'attendance_team' }>;
}

export const AttendanceDashboard: React.FC<AttendanceDashboardProps> = ({ scope = 'my', initialRecordId, initialDashboardFilter }) => {
  const { users, currentUser, isFullAccessUser } = useAuth();
  const {
    attendanceRecords,
    geofenceZones,
    todayAttendance,
    checkIn,
    checkOut,
    resolveAttendanceException,
    leaveRequests,
  } = useData();
  const { t, isRtl } = useLanguage();

  const initialFilter = scope === 'team' && isFullAccessUser && !initialRecordId ? initialDashboardFilter : undefined;
  const [dashboardMetric, setDashboardMetric] = useState<AttendanceMetric | undefined>(initialFilter?.metric);
  const [searchEmployee, setSearchEmployee] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [employeeFilter, setEmployeeFilter] = useState('all');
  const [worksiteFilter, setWorksiteFilter] = useState('all');
  const [focusedRecordId, setFocusedRecordId] = useState(initialRecordId);
  const openedNotificationRecord = useRef<string | undefined>(undefined);
  const [selectedDay, setSelectedDay] = useState(() => initialFilter?.date ?? companyDate());
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedException, setSelectedException] = useState<AttendanceRecord | null>(null);
  const [exceptionNotes, setExceptionNotes] = useState('');
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const mapCardRef = useRef<HTMLDivElement>(null);

  // Geofence validation runs for every attendance record.  Exact distance and
  // map telemetry are deliberately limited to the three named company leaders.
  const isExecutive = isFullAccessUser;
  const isManager = isExecutive;
  const canViewLocationTelemetry = isFullAccessUser;
  const canFilterWorksite = scope === 'team' && canViewLocationTelemetry;
  const worksiteOptions = useMemo(() => geofenceZones.filter(zone => zone.isActive)
    .slice().sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary)), [geofenceZones]);
  const allowedEmployeeIds = useMemo(() => new Set(
    isExecutive
      ? users.map((user) => user.id)
      : isManager
        ? users.filter((user) => user.id === currentUser.id || user.managerId === currentUser.id || user.departmentId === currentUser.departmentId).map((user) => user.id)
        : [currentUser.id]
  ), [users, isExecutive, isManager, currentUser.id, currentUser.departmentId]);
  const visibleRecords = useMemo(() => attendanceRecords.filter((record) =>
    scope === 'my' ? record.employeeId === currentUser.id : allowedEmployeeIds.has(record.employeeId)
  ), [attendanceRecords, scope, currentUser.id, allowedEmployeeIds]);
  const recordDistance = (record: AttendanceRecord) => {
    const distance = attendanceWorksite(record, geofenceZones).distanceMeters;
    return distance == null ? undefined : Math.round(distance);
  };
  const locationSource = (record: AttendanceRecord, rtl = isRtl) => {
    const worksite = attendanceWorksite(record, geofenceZones);
    if (!worksite.source) return rtl ? 'الموقع غير متاح' : 'Location unavailable';
    const source = worksite.source === 'later_verification' ? (rtl ? 'تحقق لاحق' : 'Later verification') : (rtl ? 'عند تسجيل الحضور' : 'At check-in');
    const time = worksite.capturedAt ? formatCaptureTime(worksite.capturedAt, rtl) : worksite.source === 'check_in' ? record.checkInTime : (rtl ? 'الوقت غير متاح' : 'Time unavailable');
    return `${source} · ${time}`;
  };
  const statusLabel = (record: AttendanceRecord) => {
    if (!canViewLocationTelemetry) return isRtl ? 'مسجل' : 'Recorded';
    if (isAttendanceLocationUnknown(record)) return isRtl ? 'الموقع غير متاح - يتطلب مراجعة' : 'Location unavailable - review required';
    const status = displayedAttendanceStatus(record, geofenceZones);
    return status === 'present_inside'
      ? `${isRtl ? 'حاضر' : 'Present'} — ${attendanceWorksiteLabel(record, geofenceZones, isRtl)}`
      : t(status as any);
  };
  const filteredRecords = useMemo(() => visibleRecords.filter((rec) => {
    const emp = users.find((u) => u.id === rec.employeeId);
    if (dashboardMetric && (!matchesDashboardEmployee(emp, dashboardMetric) || !matchesDashboardMetric(rec, geofenceZones, dashboardMetric))) return false;
    const matchesSearch =
      !searchEmployee ||
      emp?.nameEn.toLowerCase().includes(searchEmployee.toLowerCase()) ||
      emp?.nameAr.includes(searchEmployee) ||
      emp?.employeeCode.toLowerCase().includes(searchEmployee.toLowerCase());
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'location_unknown' ? isAttendanceLocationUnknown(rec) : !isAttendanceLocationUnknown(rec) && displayedAttendanceStatus(rec, geofenceZones) === statusFilter);
    const matchesWorksite = !canFilterWorksite || matchesAttendanceWorksiteFilter(rec, geofenceZones, worksiteFilter);
    return (!focusedRecordId || rec.id === focusedRecordId) && matchesSearch && matchesStatus && matchesWorksite && (employeeFilter === 'all' || rec.employeeId === employeeFilter) && (!selectedDay || rec.date === selectedDay) && (!fromDate || rec.date >= fromDate) && (!toDate || rec.date <= toDate);
  }).sort(attendanceNewestFirst), [visibleRecords, users, searchEmployee, statusFilter, employeeFilter, selectedDay, fromDate, toDate, geofenceZones, canFilterWorksite, worksiteFilter, focusedRecordId, dashboardMetric]);
  const metricLabels: Record<AttendanceMetric, string> = {
    inside: isRtl ? 'داخل مواقع العمل' : 'At approved worksites',
    remote: isRtl ? 'عمل عن بُعد أو ميداني' : 'Remote or field work',
    outside: isRtl ? 'خارج النطاق' : 'Outside worksites',
    unknown: isRtl ? 'الموقع غير متاح' : 'Location unavailable',
    overtime: isRtl ? 'ساعات إضافية' : 'Overtime',
  };
  const points = useMemo(() => !canViewLocationTelemetry || dashboardMetric === 'overtime' ? [] : filteredRecords.filter((record) =>
    attendancePosition(record)
  ).map((record) => {
    const employee = users.find((user) => user.id === record.employeeId);
    const distance = recordDistance(record);
    const position = attendancePosition(record)!;
    return { id: record.id, latitude: position.latitude, longitude: position.longitude, label: employee ? (isRtl ? employee.nameAr : employee.nameEn) : record.employeeId, detail: `${record.date} · ${attendanceWorksiteLabel(record, geofenceZones, isRtl)} · ${locationSource(record)} · ${distance == null ? (isRtl ? 'المسافة غير متاحة' : 'Distance unavailable') : `${distance} m`}` };
  }), [filteredRecords, canViewLocationTelemetry, users, isRtl, geofenceZones, dashboardMetric]);
  const selectedRecord = filteredRecords.find(record => record.id === selectedRecordId);
  const selectPoint = useCallback((id: string) => { setSelectedRecordId(id); setFocusRequest(value => value + 1); }, []);
  const locateRecord = (id: string) => {
    selectPoint(id);
    mapCardRef.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  useEffect(() => { if (selectedRecordId && !filteredRecords.some(record => record.id === selectedRecordId)) setSelectedRecordId(null); }, [filteredRecords, selectedRecordId]);
  useEffect(() => {
    if (!initialRecordId || openedNotificationRecord.current === initialRecordId) return;
    const record = visibleRecords.find(item => item.id === initialRecordId);
    if (!record) return;
    openedNotificationRecord.current = initialRecordId;
    setDashboardMetric(undefined);
    setFocusedRecordId(record.id);
    setSelectedDay(record.date);
    setFromDate(''); setToDate(''); setEmployeeFilter('all'); setWorksiteFilter('all'); setStatusFilter('all'); setSearchEmployee('');
    setSelectedRecordId(record.id);
    setFocusRequest(value => value + 1);
  }, [initialRecordId, visibleRecords]);
  const chooseDay = (day: string) => { setSelectedDay(day); setFromDate(''); setToDate(''); };
  const previousDay = new Date(`${companyDate()}T12:00:00Z`);
  previousDay.setUTCDate(previousDay.getUTCDate() - 1);
  const yesterday = previousDay.toISOString().slice(0, 10);

  const handleExportAttendance = () => {
    const headers = [
      'Date',
      'Employee Code',
      'Employee Name',
      ...(canViewLocationTelemetry ? ['Attendance location'] : []),
      'Check In',
      'Check Out',
      'Net Hours',
      'Overtime',
      'Late (Mins)',
      'Status',
      ...(canViewLocationTelemetry ? ['Distance (Meters)', 'Distance reference site', 'Location Time / Source'] : []),
    ];
    const rows = filteredRecords.map((r) => {
      const emp = users.find((u) => u.id === r.employeeId);
      const worksite = attendanceWorksite(r, geofenceZones);
      const referenceSite = worksite.zone || worksite.nearestZone;
      return [
        r.date,
        emp?.employeeCode || '',
        isRtl ? emp?.nameAr || '' : emp?.nameEn || '',
        ...(canViewLocationTelemetry ? [attendanceWorksiteLabel(r, geofenceZones, isRtl)] : []),
        r.checkInTime,
        r.checkOutTime || '--',
        r.netWorkedHours,
        r.overtimeHours,
        r.lateMinutes,
        statusLabel(r),
        ...(canViewLocationTelemetry ? [recordDistance(r) ?? '', referenceSite ? (isRtl ? referenceSite.nameAr || referenceSite.nameEn : referenceSite.nameEn || referenceSite.nameAr) : '', locationSource(r, false)] : []),
      ];
    });
    exportToCSV(`Geoinformatics_Attendance_${new Date().toISOString().split('T')[0]}`, headers, rows);
  };

  const handleConfirmException = (decision: 'approved' | 'rejected') => {
    if (!selectedException) return;
    resolveAttendanceException(selectedException.id, decision, exceptionNotes);
    setSelectedException(null);
    setExceptionNotes('');
  };

  const canReview = isFullAccessUser;

  if (dashboardMetric === 'overtime' && canFilterWorksite) {
    const { rows, totalMinutes } = dailyOvertime(users, filteredRecords, selectedDay);
    const tr = (ar: string, en: string) => isRtl ? ar : en;
    const title = tr('الساعات الإضافية', 'Daily overtime');
    const download = () => exportToExcel(`Overtime_${selectedDay}`,
      [tr('التاريخ', 'Date'), tr('الكود', 'Code'), tr('الموظف', 'Employee'), tr('ساعات ودقائق', 'Hours and minutes'), tr('إجمالي الدقائق', 'Total minutes')],
      rows.map(({ employee, minutes }) => [selectedDay, employee.employeeCode, tr(employee.nameAr, employee.nameEn), formatOvertime(minutes), minutes]),
      title);
    return (
      <div className="space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <button type="button" className="mb-1 text-sm font-semibold text-blue-700 dark:text-blue-300 hover:underline" onClick={() => { setDashboardMetric(undefined); setSearchEmployee(''); }}>
              {tr('عرض حضور الفريق', 'View team attendance')}
            </button>
            <h1 className="text-2xl font-bold">{title}</h1>
          </div>
          <button type="button" disabled={!rows.length} onClick={download} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
            <Download size={16} />{tr('تنزيل Excel', 'Export Excel')}
          </button>
        </header>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2 p-4">
            <input type="date" aria-label={tr('تاريخ الإضافي', 'Overtime date')} value={selectedDay} onChange={e => chooseDay(e.target.value || companyDate())}
              className="min-h-11 rounded-lg border border-slate-200 bg-slate-50 px-2 text-sm dark:border-slate-600 dark:bg-slate-800" />
            {[[companyDate(), tr('اليوم', 'Today')], [yesterday, tr('أمس', 'Yesterday')]].map(([date, label]) =>
              <button type="button" key={date} aria-pressed={selectedDay === date} onClick={() => chooseDay(date)}
                className="min-h-11 rounded-lg border border-slate-200 px-3 text-sm font-semibold aria-pressed:border-blue-600 aria-pressed:bg-blue-600 aria-pressed:text-white dark:border-slate-600">{label}</button>)}
            <input type="search" aria-label={tr('بحث بالاسم أو الكود', 'Search by name or code')} placeholder={tr('بحث بالاسم أو الكود', 'Search by name or code')}
              className="ms-auto min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm sm:w-64 dark:border-slate-600 dark:bg-slate-800"
              value={searchEmployee} onChange={e => setSearchEmployee(e.target.value)} />
          </div>
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-4 dark:bg-slate-800">
            <div>
              <h2 className="font-bold">{searchEmployee ? tr('إجمالي نتائج البحث', 'Filtered total') : tr('إجمالي الفريق', 'Team total')}</h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300"><bdi>{selectedDay}</bdi> · {tr('عدد الموظفين', 'Employees')} {rows.length}</p>
            </div>
            <div className="text-end">
              <bdi dir="ltr" className="text-2xl font-bold tabular-nums text-blue-800 dark:text-blue-200">{formatOvertime(totalMinutes)}</bdi>
              <p className="text-xs text-slate-600 dark:text-slate-300">{tr('ساعات ودقائق', 'Hours and minutes')}</p>
            </div>
          </div>
          {rows.length === 0 && <p className="px-4 py-10 text-center text-sm text-slate-600 dark:text-slate-300">
            {searchEmployee ? tr('لا توجد نتائج مطابقة في هذا اليوم.', 'No matches for this day.') : tr('لم تُسجّل ساعات إضافية في هذا اليوم.', 'No overtime recorded for this day.')}
          </p>}
          <ul className="divide-y divide-slate-100 dark:divide-slate-700">
            {rows.map(({employee, minutes, records}) => {
              const name = tr(employee.nameAr, employee.nameEn);
              return <li key={employee.id} className="flex items-center gap-3 px-4 py-3">
                <UserAvatar size="sm" src={employee.avatarUrl} name={name} rounded="full" alt="" />
                <div className="min-w-0 flex-1">
                  <bdi className="block break-words text-sm font-semibold">{name}</bdi>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <bdi>{employee.employeeCode}</bdi>
                    {records.map(record => <span key={record.id}>{tr('الانصراف', 'Check-out')} <bdi>{record.checkOutTime || '—'}</bdi></span>)}
                  </div>
                </div>
                <bdi dir="ltr" className="text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{formatOvertime(minutes)}</bdi>
              </li>;
            })}
          </ul>
        </section>
      </div>
    );
  }

  if (focusedRecordId && !visibleRecords.some(record => record.id === focusedRecordId)) {
    return <p role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">{isRtl ? 'تسجيل الحضور المطلوب غير متاح حاليًا لحسابك.' : 'This attendance record is currently unavailable to your account.'}</p>;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col items-stretch justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-700 md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Clock className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{scope === 'team' ? (isRtl ? 'حضور الفريق' : 'Team attendance') : (isRtl ? 'حضوري وانصرافي' : 'My attendance')}</h1>
            <span className="border-s border-slate-300 ps-3 text-xs font-semibold tabular-nums text-slate-500 dark:border-slate-600 dark:text-slate-400">
              {filteredRecords.length} {isRtl ? 'سجلاً' : 'Records'}
            </span>
          </div>
          {dashboardMetric ? (
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm font-semibold text-blue-800 dark:text-blue-200">
              <button
                type="button"
                onClick={() => setDashboardMetric(undefined)}
                aria-label={isRtl ? `إزالة فلتر ${metricLabels[dashboardMetric]}` : `Remove filter for ${metricLabels[dashboardMetric]}`}
                className="flex min-h-10 items-center gap-2 rounded-lg bg-blue-50 px-3 hover:bg-blue-100 dark:bg-blue-950 dark:hover:bg-blue-900"
              >
                <Filter aria-hidden="true" className="h-4 w-4" />
                {metricLabels[dashboardMetric]}
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
              <span className="tabular-nums text-slate-600 dark:text-slate-300">
                {selectedDay ? <bdi>{selectedDay}</bdi> : fromDate || toDate ? (
                  <>{fromDate && <>{isRtl ? 'من' : 'From'} <bdi>{fromDate}</bdi></>} {toDate && <>{isRtl ? 'إلى' : 'To'} <bdi>{toDate}</bdi></>}</>
                ) : (isRtl ? 'كل التواريخ' : 'All dates')}
              </span>
            </div>
          ) : <p className="text-xs text-slate-500">
            {canViewLocationTelemetry
              ? (isRtl
                ? 'متابعة الحضور والانصراف والنطاق الجغرافي وساعات العمل الإضافي.'
                : 'Attendance, geofence verification, and overtime tracking.')
              : (isRtl
                ? 'سجل الحضور والانصراف وساعات العمل الخاصة بك.'
                : 'Your attendance, clock-in/out, and working-hours record.')}
          </p>}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleExportAttendance}
            title={isRtl ? 'تنزيل النتائج المطابقة للفلاتر الحالية' : 'Download results matching the current filters'}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold border border-slate-300 transition flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('exportCsv')}</span>
          </button>
        </div>
      </div>

      {/* Geofence Map Overview Card */}
      {canViewLocationTelemetry && <div ref={mapCardRef} className="scroll-mt-24 bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-emerald-600" />
            <h2 className="font-bold text-slate-800 text-sm">
              {isRtl ? 'خريطة النطاقات الجغرافية ومواقع تسجيل الحضور' : 'Geofence Zones & Attendance Telemetry'}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
            {geofenceZones.filter(zone => zone.isActive).map(zone => <span key={zone.id} className="flex items-center gap-1.5 text-emerald-700 font-semibold"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />{isRtl ? zone.nameAr : zone.nameEn} ({zone.radiusMeters}m)</span>)}
          </div>
        </div>

        <LeafletMap
          zones={geofenceZones}
          attendancePoints={points}
          focusPointId={selectedRecordId}
          focusRequest={focusRequest}
          onAttendancePointSelect={selectPoint}
          height="280px"
        />
        {selectedRecord && <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm dark:border-blue-800 dark:bg-blue-950/40">
          <div><p className="font-bold text-slate-900 dark:text-white">{(() => { const employee = users.find(user => user.id === selectedRecord.employeeId); return employee ? (isRtl ? employee.nameAr : employee.nameEn) : selectedRecord.employeeId; })()}</p><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{selectedRecord.date} · {selectedRecord.checkInTime} · {attendancePosition(selectedRecord) ? (isRtl ? 'موقع مرتبط بهذا التسجيل، وليس تتبعًا مباشرًا.' : 'Location for this attendance record, not live tracking.') : (isRtl ? 'لا توجد إحداثيات محفوظة لهذا التسجيل.' : 'No coordinates are saved for this attendance record.')}</p></div>
          <button type="button" onClick={() => setSelectedRecordId(null)} aria-label={isRtl ? 'إلغاء تحديد الموقع' : 'Clear map selection'} className="rounded-lg p-2 text-slate-600 hover:bg-blue-100 dark:text-slate-200"><X className="h-4 w-4" /></button>
        </div>}
        {scope === 'team' && <p className="text-xs text-slate-500">{isRtl ? `مواقع السجلات المطابقة للفلاتر: ${points.length}. كل نقطة مرتبطة بتاريخ السجل ووقت تحديد الموقع.` : `Locations matching your filters: ${points.length}. Each point includes its record date and capture time.`}</p>}
      </div>}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className={`w-4 h-4 text-slate-400 absolute top-2.5 ${isRtl ? 'right-3' : 'left-3'}`} />
          <input
            type="text"
            placeholder={isRtl ? 'بحث باسم الموظف أو الكود...' : 'Search employee name or code...'}
            value={searchEmployee}
            onChange={(e) => setSearchEmployee(e.target.value)}
            className={`w-full py-1.5 ${
              isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'
            } rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium focus:outline-hidden`}
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto">
          {(canViewLocationTelemetry ? ['all', 'present_inside', 'remote_approved', 'external_approved', 'outside_review', 'location_unknown', 'late'] : ['all', 'present_inside', 'remote_approved', 'external_approved', 'late']).map((st) => (
            <button
              key={st}
              onClick={() => { setDashboardMetric(undefined); setStatusFilter(st); }}
              aria-pressed={!dashboardMetric && statusFilter === st}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                !dashboardMetric && statusFilter === st
                  ? 'bg-blue-600 text-white font-bold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {st === 'all' ? t('all') : st === 'location_unknown' ? (isRtl ? 'الموقع غير متاح' : 'Location unavailable') : t(st as any)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end gap-2"><label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">{isRtl ? 'يوم محدد' : 'Specific day'}<input type="date" value={selectedDay} onChange={(e) => chooseDay(e.target.value)} className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm" /></label><button type="button" onClick={() => chooseDay(companyDate())} aria-pressed={selectedDay === companyDate()} className={`min-h-10 rounded-lg border px-3 text-xs font-semibold transition-colors ${selectedDay === companyDate() ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800'}`}>{isRtl ? 'اليوم' : 'Today'}</button><button type="button" onClick={() => chooseDay(yesterday)} aria-pressed={selectedDay === yesterday} className={`min-h-10 rounded-lg border px-3 text-xs font-semibold transition-colors ${selectedDay === yesterday ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800'}`}>{isRtl ? 'أمس' : 'Yesterday'}</button></div>
        {scope === 'team' && <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-semibold text-slate-700">{isRtl ? 'الموظف' : 'Employee'}<select value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm"><option value="all">{isRtl ? 'كل الموظفين' : 'All employees'}</option>{users.filter((user) => allowedEmployeeIds.has(user.id)).map((user) => <option key={user.id} value={user.id}>{isRtl ? user.nameAr : user.nameEn} — {user.employeeCode}</option>)}</select></label>}
        {canFilterWorksite && <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
          {isRtl ? 'موقع الحضور' : 'Attendance location'}
          <select value={worksiteFilter} onChange={event => setWorksiteFilter(event.target.value)} className="min-h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100">
            <option value="all">{isRtl ? 'كل المواقع' : 'All locations'}</option>
            {worksiteOptions.map(zone => <option key={zone.id} value={`site:${zone.id}`}>{isRtl ? zone.nameAr || zone.nameEn : zone.nameEn || zone.nameAr}</option>)}
            <option value="outside">{isRtl ? 'خارج المواقع المسجلة' : 'Outside registered sites'}</option>
            <option value="unknown">{isRtl ? 'الموقع غير متاح' : 'Location unavailable'}</option>
          </select>
        </label>}
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">{isRtl ? 'من تاريخ' : 'From'}<input type="date" value={fromDate} max={toDate || undefined} onChange={(e) => { setSelectedDay(''); setFromDate(e.target.value); }} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm" /></label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">{isRtl ? 'إلى تاريخ' : 'To'}<input type="date" value={toDate} min={fromDate || undefined} onChange={(e) => { setSelectedDay(''); setToDate(e.target.value); }} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm" /></label>
        <button type="button" onClick={() => { setDashboardMetric(undefined); setFocusedRecordId(undefined); setEmployeeFilter('all'); setWorksiteFilter('all'); setSelectedDay(''); setFromDate(''); setToDate(''); setSearchEmployee(''); setStatusFilter('all'); }} className="rounded-lg px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50">{isRtl ? 'مسح الفلاتر' : 'Clear filters'}</button>
      </div>

      {/* Attendance Records Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
              <tr>
                <th className="p-3 text-start">{t('date')}</th>
                <th className="p-3 text-start">{isRtl ? 'الموظف' : 'Employee'}</th>
                {canViewLocationTelemetry && <th className="p-3 text-start">{isRtl ? 'موقع الحضور' : 'Attendance location'}</th>}
                <th className="p-3 text-start">{t('checkedInAt')}</th>
                <th className="p-3 text-start">{t('checkedOutAt')}</th>
                <th className="p-3 text-start">{t('netHours')}</th>
                <th className="p-3 text-start">{t('overtimeHours')}</th>
                <th className="p-3 text-start">{t('lateMinutes')}</th>
                {canViewLocationTelemetry && <th className="p-3 text-start">{t('geofenceStatus')}</th>}
                <th className="p-3 text-start">{t('status')}</th>
                <th className="p-3 text-start">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={canViewLocationTelemetry ? 11 : 9} className="p-8 text-center text-slate-400">
                    {isRtl ? 'لا توجد سجلات حضور تطابق معايير البحث الحالية.' : 'No attendance records match your filter criteria.'}
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const emp = users.find((u) => u.id === rec.employeeId);
                  const displayStatus = displayedAttendanceStatus(rec, geofenceZones);
                  const worksite = attendanceWorksite(rec, geofenceZones);
                  const distance = recordDistance(rec);
                  const relatedRequests = leaveRequests.filter(request => request.employeeId === rec.employeeId && request.startDate <= rec.date && request.endDate >= rec.date && request.status !== 'cancelled');
                  return (
                    <tr key={rec.id} className={`transition ${selectedRecordId === rec.id ? 'bg-blue-50 dark:bg-blue-950/50' : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/60'}`}>
                      <td className="p-3 font-semibold text-slate-900 whitespace-nowrap">{rec.date}</td>
                      <td className="p-3">
                        <button type="button" disabled={!canViewLocationTelemetry} onClick={() => locateRecord(rec.id)} aria-label={isRtl ? 'عرض موقع تسجيل ' + (emp?.nameAr || rec.employeeId) + ' بتاريخ ' + rec.date : 'Show attendance location for ' + (emp?.nameEn || rec.employeeId) + ' on ' + rec.date} aria-pressed={selectedRecordId === rec.id} className="flex items-center gap-2 rounded-lg p-1 text-start enabled:hover:bg-blue-50 enabled:focus-visible:outline enabled:focus-visible:outline-2 enabled:focus-visible:outline-blue-600 disabled:cursor-default dark:enabled:hover:bg-blue-950">
                          <UserAvatar
                            src={emp?.avatarUrl}
                            name={emp ? (isRtl ? emp.nameAr : emp.nameEn) : ''}
                            size="sm"
                            rounded="full"
                          />
                          <div className="truncate">
                            <span className="font-bold text-slate-900 block truncate">
                              {emp ? (isRtl ? emp.nameAr : emp.nameEn) : rec.employeeId}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono block">
                              {emp?.employeeCode}
                            </span>
                          </div>
                          {canViewLocationTelemetry && <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-600" />}
                        </button>
                      </td>
                      {canViewLocationTelemetry && <td className="min-w-44 max-w-64 p-3">
                        <p className={`font-semibold leading-5 ${worksite.state === 'matched' ? 'text-slate-800 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'}`}>{attendanceWorksiteLabel(rec, geofenceZones, isRtl)}</p>
                        {worksite.source && <p className="mt-1 text-[10px] leading-4 text-slate-500 dark:text-slate-400">{locationSource(rec)}</p>}
                      </td>}
                      <td className="p-3 font-mono">{rec.checkInTime}</td>
                      <td className="p-3 font-mono">{rec.checkOutTime || '--:--'}</td>
                      <td className="p-3 font-bold text-blue-700">{rec.netWorkedHours}h</td>
                      <td className="p-3 font-bold text-emerald-700">
                        {rec.overtimeHours > 0 ? `+${rec.overtimeHours}h` : '0h'}
                      </td>
                      <td className="p-3">
                        {rec.lateMinutes > 0 ? (
                          <span className="text-amber-600 font-bold">{rec.lateMinutes}m</span>
                        ) : (
                          <span className="text-slate-400">0m</span>
                        )}
                        {relatedRequests.filter(request => request.leaveType === 'late_arrival' || request.leaveType === 'early_leave' || request.leaveType === 'short_hourly' || request.leaveType === 'wfh' || request.leaveType === 'external_site').map(request => <p key={request.id} className={`mt-1 max-w-48 whitespace-normal text-[10px] leading-5 ${request.status === 'approved' ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'}`}>{request.leaveType === 'late_arrival' ? (isRtl ? 'إذن تأخير' : 'Late permission') : request.leaveType === 'early_leave' ? (isRtl ? 'إذن انصراف' : 'Early departure') : request.leaveType === 'wfh' ? (isRtl ? 'عمل عن بُعد' : 'Remote work') : request.leaveType === 'external_site' ? (isRtl ? 'عمل ميداني' : 'Field work') : (isRtl ? 'إذن ساعي' : 'Hourly permission')} · {request.durationUnits} {request.unit === 'days' ? (isRtl ? 'يوم' : 'days') : (isRtl ? 'ساعة' : 'h')} · {request.status === 'approved' ? (isRtl ? 'معتمد' : 'Approved') : request.status === 'rejected' ? (isRtl ? 'مرفوض' : 'Rejected') : (isRtl ? 'بانتظار الاعتماد' : 'Awaiting approval')}</p>)}
                      </td>
                      {canViewLocationTelemetry && <td className="p-3">
                        {distance != null ? <div className="space-y-1">
                          <span className={`font-semibold tabular-nums ${worksite.state === 'matched' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>{distance}m</span>
                          <p className="max-w-44 text-[10px] leading-4 text-slate-500 dark:text-slate-400">{worksite.state === 'matched' ? (isRtl ? 'داخل نطاق الموقع' : 'Inside site boundary') : (isRtl ? 'من أقرب موقع مسجل' : 'From nearest registered site')}</p>
                          {worksite.state === 'outside' && worksite.nearestZone && <p className="max-w-44 text-[10px] leading-4 text-slate-500 dark:text-slate-400">{isRtl ? worksite.nearestZone.nameAr || worksite.nearestZone.nameEn : worksite.nearestZone.nameEn || worksite.nearestZone.nameAr}</p>}
                        </div> : <span className="text-[10px] text-slate-500">{isRtl ? 'المسافة غير متاحة' : 'Distance unavailable'}</span>}
                      </td>}
                      <td className="p-3">
                        <span
                          className={`attendance-status attendance-status--${displayStatus} inline-block max-w-64 whitespace-normal px-2.5 py-1 rounded-full text-xs font-bold ${
                            displayStatus === 'present_inside'
                              ? 'bg-emerald-100 text-emerald-800'
                              : displayStatus === 'remote_approved'
                              ? 'bg-blue-100 text-blue-800'
                              : displayStatus === 'external_approved'
                              ? 'bg-indigo-100 text-indigo-800'
                              : displayStatus === 'outside_review'
                              ? 'bg-amber-100 text-amber-800'
                              : displayStatus === 'late'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {statusLabel(rec)}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {displayStatus === 'outside_review' && canReview && (
                          <button
                            onClick={() => setSelectedException(rec)}
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px] shadow-xs"
                          >
                            {isRtl ? 'مراجعة الاستثناء' : 'Review Exception'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Exception Review Modal for HR/Admins */}
      {selectedException && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in">
          <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-2xl max-w-md w-full max-h-[calc(100dvh-1.5rem)] overflow-y-auto p-4 sm:p-6 border border-slate-200 space-y-4 text-xs text-slate-800">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <h3 className="font-bold text-slate-900 text-sm">
                  {isAttendanceLocationUnknown(selectedException) ? (isRtl ? 'مراجعة تسجيل بدون موقع' : 'Review attendance without location') : (isRtl ? 'مراجعة استثناء حضور خارج النطاق' : 'Review Outside-Zone Exception')}
                </h3>
              </div>
              <button onClick={() => setSelectedException(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-slate-600 leading-relaxed">
              {recordDistance(selectedException) == null
                ? (isRtl ? 'الموقع أو المسافة غير متاحين لهذا التسجيل. راجع التفاصيل قبل اتخاذ القرار.' : 'The location or distance is unavailable for this record. Review the details before deciding.')
                : (() => {
                    const site = attendanceWorksite(selectedException, geofenceZones);
                    const reference = site.zone || site.nearestZone;
                    const name = reference ? (isRtl ? reference.nameAr || reference.nameEn : reference.nameEn || reference.nameAr) : '';
                    return isRtl ? `المسافة من ${site.zone ? 'الموقع' : 'أقرب موقع مسجل'} (${name}): ${recordDistance(selectedException)} متر. ${locationSource(selectedException)}. راجع التسجيل قبل اتخاذ القرار.` : `Distance from ${site.zone ? 'site' : 'nearest registered site'} (${name}): ${recordDistance(selectedException)} m. ${locationSource(selectedException)}. Review the record before deciding.`;
                  })()}
            </p>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                {isRtl ? 'ملاحظات المراجعة وقرار الإدارة' : 'Manager / HR Review Notes'}
              </label>
              <textarea
                rows={3}
                value={exceptionNotes}
                onChange={(e) => setExceptionNotes(e.target.value)}
                placeholder={isRtl ? 'أدخل ملاحظات الموافقة أو سبب الرفض...' : 'Add reason for approval or rejection...'}
                className="w-full p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
              />
            </div>

            <div className="flex flex-col-reverse min-[420px]:flex-row items-stretch min-[420px]:items-center justify-end gap-2 pt-2">
              <button
                onClick={() => handleConfirmException('rejected')}
                className="px-4 py-2 rounded-xl bg-rose-50 text-rose-700 font-bold hover:bg-rose-100 transition"
              >
                {t('reject')} (Mark Absent)
              </button>
              <button
                onClick={() => handleConfirmException('approved')}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 transition"
              >
                {t('approve')} (Authorize Exception)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
