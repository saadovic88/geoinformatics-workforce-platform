import { awaitsMyDecision } from '../../utils/leavePolicy';
import React from 'react';
import {
  ArrowRight, Building2, CalendarDays, CalendarRange, CheckCheck, ChevronRight, ClockPlus,
  Download, Laptop, ListChecks, MapPinCheck, MapPinOff, MapPinX, ShieldCheck, Users,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import type { DepartmentId } from '../../types';
import { hasPersonalKpi, tracksPersonalAttendance } from '../../utils/accountNavigation';
import { isSystemAccount } from '../../utils/employeeEligibility';
import { companyDate, COMPANY_TIME_ZONE } from '../../utils/companyDate';
import { executiveSummary, type DashboardTarget } from '../../utils/executiveSummary';
import { exportToCSV } from '../../utils/exportUtils';
import { displayedAttendanceStatus, isAttendanceLocationUnknown } from '../../utils/geoUtils';
import { newestFirst } from '../../utils/newestFirst';
import { TASK_STAGE_META } from '../../utils/taskWorkflow';
import { DailyAttendanceCard } from '../attendance/DailyAttendanceCard';
import { UserAvatar } from '../common/UserAvatar';
import { DepartmentKPITrendsVisualizer } from '../kpi/DepartmentKPITrendsVisualizer';
import { TaskPerformanceInsights } from '../tasks/TaskPerformanceInsights';

interface ExecutiveDashboardProps {
  assistantDockRef: React.Ref<HTMLDivElement>;
  onNavigate: (target: DashboardTarget) => void;
  onOpenCheckOutModal: () => void;
}

interface Metric {
  label: string;
  value: number | string;
  icon: LucideIcon;
  tone: string;
  target: DashboardTarget;
}

const panel = 'min-w-0 rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900';
const panelHeader = 'flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-700 sm:px-5';
const panelTitle = 'flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white';
const row = 'group flex min-h-14 w-full items-center gap-3 rounded-lg p-2 text-start';
const link = 'inline-flex items-center gap-1 rounded-md px-1.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:text-blue-200 dark:hover:bg-blue-900';

// The monitoring view shares the same figures, without controls for restricted pages.
function Drilldown({ onOpen, className, children }: React.PropsWithChildren<{ onOpen?: () => void; className: string }>) {
  if (!onOpen) return <div className={className}>{children}</div>;
  return (
    <button type="button" onClick={onOpen}
      className={`${className} cursor-pointer hover:bg-blue-50 focus-visible:bg-blue-50 dark:hover:bg-blue-900/60 dark:focus-visible:bg-blue-900/60`}>
      {children}
    </button>
  );
}

function Next() {
  return <ChevronRight size={16} className="shrink-0 text-slate-500 group-hover:text-blue-700 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 rtl:rotate-180 rtl:motion-safe:group-hover:-translate-x-0.5 dark:text-slate-400 dark:group-hover:text-blue-200" />;
}

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({ assistantDockRef, onNavigate, onOpenCheckOutModal }) => {
  const { users, currentUser, isFullAccessUser, hasPermission } = useAuth();
  const { attendanceRecords, leaveRequests, tasks, kpiRecords, geofenceZones, isSyncing } = useData();
  const { t, isRtl } = useLanguage();
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const open = (target: DashboardTarget) => isFullAccessUser ? () => onNavigate(target) : undefined;

  const now = new Date();
  const today = companyDate(now);
  const formattedDate = new Intl.DateTimeFormat(tr('ar-EG', 'en-GB'), { dateStyle: 'full', timeZone: COMPANY_TIME_ZONE }).format(now);
  const { staff, todayAttendance, inside, remote, outside, unknown, vacationers, totalOvertime } =
    executiveSummary(users, attendanceRecords, leaveRequests, geofenceZones, today);
  const metrics: Metric[] = [
    { label: tr('إجمالي الموظفين', 'Active staff'), value: staff.length, icon: Users,
      tone: 'text-blue-700 bg-blue-50', target: { page: 'directory' } },
    { label: tr('داخل مواقع العمل', 'On site'), value: inside.length, icon: MapPinCheck,
      tone: 'text-emerald-700 bg-emerald-50', target: { page: 'attendance_team', metric: 'inside', date: today } },
    { label: tr('عن بُعد أو ميداني', 'Remote or field'), value: remote.length, icon: Laptop,
      tone: 'text-blue-700 bg-blue-50', target: { page: 'attendance_team', metric: 'remote', date: today } },
    { label: tr('خارج النطاق', 'Outside zone'), value: outside.length, icon: MapPinX,
      tone: 'text-amber-700 bg-amber-50', target: { page: 'attendance_team', metric: 'outside', date: today } },
    { label: tr('في إجازة', 'On leave'), value: vacationers.length, icon: CalendarRange,
      tone: 'text-violet-700 bg-violet-50', target: { page: 'directory', vacationDate: today } },
    { label: tr('ساعات إضافية', 'Overtime hours'), value: totalOvertime.toFixed(1), icon: ClockPlus,
      tone: 'text-blue-700 bg-blue-50', target: { page: 'attendance_team', metric: 'overtime', date: today } },
  ];

  // The approval inbox belongs to its assigned reviewer, even with company-wide access.
  const pending = leaveRequests.filter(request => awaitsMyDecision(request, currentUser.id)).sort(newestFirst);
  const showApprovals = isFullAccessUser && (!isSystemAccount(currentUser) || pending.length > 0);
  const canViewTasks = hasPermission('tasks', 'view');
  const recentTasks = canViewTasks ? tasks.filter(task => !task.archivedAt && task.status !== 'cancelled').sort(newestFirst).slice(0, 4) : [];
  const presentIds = new Set(todayAttendance.filter(record => record.checkInTime && !['absent', 'on_leave'].includes(record.status)).map(record => record.employeeId));
  const latestKpi = new Map<string, number>();
  const kpiEligible = new Set(staff.filter(hasPersonalKpi).map(user => user.id));
  kpiRecords.filter(kpi => kpiEligible.has(kpi.employeeId) && kpi.status === 'published' && Number.isFinite(kpi.totalScore))
    .sort((a, b) => b.year - a.year || b.month - a.month)
    .forEach(kpi => { if (!latestKpi.has(kpi.employeeId)) latestKpi.set(kpi.employeeId, kpi.totalScore); });
  const departmentIds: DepartmentId[] = ['gis', 'remote_sensing', 'technical', 'administrative', 'training', 'executive', 'management', 'hr'];
  const departments = departmentIds.map(id => {
    const members = staff.filter(user => user.departmentId === id);
    const tracked = members.filter(tracksPersonalAttendance);
    const checkedIn = tracked.filter(user => presentIds.has(user.id)).length;
    const scores = members.map(user => latestKpi.get(user.id)).filter(score => score !== undefined);
    const average = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
    return { id, count: members.length, trackedCount: tracked.length, checkedIn, average };
  }).filter(dept => dept.count);

  const handleExport = () => {
    const headers = ['Employee Code', 'Name', 'Department', 'Role', 'Status Today', 'Latest published KPI'];
    const rows = staff.map(user => {
      const record = todayAttendance.find(item => item.employeeId === user.id);
      const score = latestKpi.get(user.id);
      const status = !tracksPersonalAttendance(user) ? tr('معفى من تسجيل الحضور', 'Attendance exempt') : record
        ? isAttendanceLocationUnknown(record) ? tr('الموقع غير متاح', 'Location unavailable') : t(displayedAttendanceStatus(record, geofenceZones))
        : vacationers.some(item => item.id === user.id) ? t('on_leave') : tr('لم يسجل الحضور', 'No check-in');
      return [user.employeeCode, tr(user.nameAr, user.nameEn), user.departmentId, tr(user.jobTitleAr, user.jobTitleEn), status, score === undefined ? '' : `${score}%`];
    });
    exportToCSV(`Geoinformatics_Executive_Summary_${today}`, headers, rows);
  };

  return (
    <div className="@container space-y-4 sm:space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">{tr('نظرة على أعمال الشركة', 'Company overview')}</h1>
          <time dateTime={today} className="mt-1.5 flex items-center gap-2 text-sm font-medium text-slate-600">
            <CalendarDays size={15} />{formattedDate}
          </time>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2 max-sm:w-full">
          {isFullAccessUser && <>
            <button type="button" onClick={handleExport} aria-label={t('exportCsv')} className="flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 @[26rem]:px-3 @[26rem]:text-sm">
              <Download size={16} /><span className="hidden @[26rem]:inline">{t('exportCsv')}</span><span className="@[26rem]:hidden">CSV</span>
            </button>
            {showApprovals && <button type="button" onClick={open({ page: 'leaves_dual_approval' })} className="flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-600 px-2 text-xs font-bold text-white hover:bg-blue-700 @[26rem]:px-3 @[26rem]:text-sm">
              <ShieldCheck size={17} className="hidden @[21rem]:block" />{tr('اعتمادات قسمي', 'My approvals')}
              <span className="rounded-md bg-white/15 px-2 py-0.5 text-xs tabular-nums">{pending.length}</span>
            </button>}
          </>}
          <div ref={assistantDockRef} className="executive-assistant-dock ms-auto" />
        </div>
      </header>

      {tracksPersonalAttendance(currentUser) && (
        <DailyAttendanceCard onOpenCheckOutModal={onOpenCheckOutModal} onOpenAttendance={() => onNavigate({ page: 'attendance_my' })} />
      )}

      <section aria-label={tr('ملخص الفريق', 'Team overview')} aria-busy={isSyncing}>
        <div className="grid grid-cols-2 gap-2.5 @[29rem]:grid-cols-3 @[58rem]:grid-cols-6">
          {metrics.map(({ label, value, icon: Icon, tone, target }) => (
            <Drilldown key={label} onOpen={open(target)}
              className="group flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 text-start shadow-xs enabled:hover:border-blue-300 enabled:hover:shadow-md motion-safe:enabled:hover:-translate-y-0.5 dark:border-slate-700 dark:bg-slate-900 @[65rem]:p-4">
              <span className="flex w-full items-center justify-between">
                <span className={`grid size-8 place-items-center rounded-lg ${tone}`}><Icon size={18} /></span>
                {isFullAccessUser && <ArrowRight size={16} className="text-slate-500 motion-safe:transition-transform motion-safe:group-hover:translate-x-1 rtl:rotate-180 rtl:motion-safe:group-hover:-translate-x-1 dark:text-slate-400" />}
              </span>
              <span className="text-[13px] font-semibold text-slate-600">{label}</span>
              <span className="mt-auto flex flex-wrap items-baseline gap-x-1.5">
                <b dir="ltr" className="text-[1.8rem] leading-none font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">{value}</b>
                {target.page === 'attendance_team' && target.metric === 'overtime' && <span className="text-xs text-slate-600">{tr('كل الفترات', 'All dates')}</span>}
              </span>
            </Drilldown>
          ))}
        </div>
        {unknown.length > 0 && (
          <Drilldown onOpen={open({ page: 'attendance_team', metric: 'unknown', date: today })}
            className="group mt-2 flex min-h-11 w-full items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 text-start text-sm font-semibold text-amber-800 dark:border-amber-800">
            <MapPinOff size={17} /><span className="flex-1">{tr('سجلات بدون موقع محدد', 'Records without a location')} · {unknown.length}</span>
            {isFullAccessUser && <Next />}
          </Drilldown>
        )}
      </section>

      <div className={`grid items-start gap-4 ${showApprovals ? '@[48rem]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]' : ''}`}>
        <section className={panel}>
          <div className={panelHeader}>
            <h2 className={panelTitle}><Building2 size={18} className="text-blue-600" />{tr('حضور الأقسام وأداؤها', 'Department overview')}</h2>
            <span className="text-xs font-medium text-slate-600">{departments.length} {tr('أقسام', 'departments')}</span>
          </div>
          <div className="p-2 sm:p-3">
            <div className="flex items-center gap-3 px-2 pb-1 text-xs font-medium text-slate-600">
              <span className="flex-1">{tr('القسم', 'Department')}</span>
              <span className="w-16 text-center @[38rem]:w-24">{tr('حضور اليوم', 'Check-ins')}</span>
              <span className="w-14 text-center @[38rem]:w-20">{tr('متوسط الأداء', 'Avg. KPI')}</span>
              {isFullAccessUser && <span className="w-4" />}
            </div>
            {departments.length === 0 && <p className="py-6 text-center text-sm text-slate-600">{tr('لا توجد أقسام نشطة', 'No active departments')}</p>}
            {departments.map(dept => (
              <Drilldown key={dept.id} onOpen={open({ page: 'directory', departmentId: dept.id })} className={row}>
                <span className="min-w-0 flex-1 text-[13px] font-semibold text-slate-800">{t(`dept_${dept.id}`)}</span>
                <span className="w-16 shrink-0 text-center @[38rem]:w-24">
                  {dept.trackedCount > 0 ? <>
                    <span dir="ltr" className="block text-sm font-semibold text-slate-800 tabular-nums">{dept.checkedIn} / {dept.trackedCount}</span>
                    <span className="mt-1.5 block h-1 overflow-hidden rounded-sm bg-slate-100">
                      <span className="block h-full rounded-sm bg-blue-500 dark:bg-blue-300" style={{ width: `${dept.checkedIn / dept.trackedCount * 100}%` }} />
                    </span>
                  </> : <span className="text-xs text-slate-600">{tr('معفى', 'Exempt')}</span>}
                </span>
                <span className="w-14 shrink-0 text-center text-sm font-bold text-blue-700 tabular-nums @[38rem]:w-20">
                  {dept.average === null ? <span className="font-normal text-slate-500" title={tr('لا توجد تقييمات منشورة', 'No published scores')}>—</span> : <bdi dir="ltr">{dept.average.toFixed(1)}%</bdi>}
                </span>
                {isFullAccessUser && <Next />}
              </Drilldown>
            ))}
          </div>
        </section>

        {showApprovals && (
          <section className={panel}>
            <div className={panelHeader}>
              <h2 className={panelTitle}><ShieldCheck size={19} className="text-blue-600" />{tr('بانتظار اعتمادك', 'Awaiting your approval')}</h2>
              <button type="button" className={link} onClick={open({ page: 'leaves_dual_approval' })}>
                {tr('عرض الكل', 'View all')}<ArrowRight size={15} className="rtl:rotate-180" />
              </button>
            </div>
            {pending.length === 0 ? (
              <button type="button" onClick={open({ page: 'leaves_dual_approval' })} className="flex w-full flex-col items-center gap-2 rounded-b-2xl px-3 py-8 text-sm font-semibold text-slate-700 hover:bg-blue-50">
                <CheckCheck size={24} className="text-emerald-700" />
                {tr('لا توجد طلبات معلقة', 'No pending requests')}
                <span className="text-xs text-blue-700">{tr('فتح سجل الاعتمادات', 'Open approval history')}</span>
              </button>
            ) : (
              <div className="p-2 sm:p-3">
                {pending.slice(0, 5).map(request => {
                  const requester = users.find(user => user.id === request.employeeId);
                  const name = requester ? tr(requester.nameAr, requester.nameEn) : tr('موظف', 'Employee');
                  const type = request.leaveType === 'unpaid' ? tr('إجازة بدون أجر', 'Unpaid leave') : t(`leave_${request.leaveType}`);
                  return (
                    <Drilldown key={request.id} onOpen={open({ page: 'leaves_dual_approval', requestId: request.id })} className={row}>
                      <UserAvatar size="sm" rounded="full" name={name} src={requester?.avatarUrl} alt="" />
                      <span className="min-w-0 flex-1">
                        <bdi className="block truncate text-sm font-semibold text-slate-900">{name}</bdi>
                        <span className="mt-1 block text-xs text-slate-600">{type} · {request.durationUnits} {request.unit === 'hours' ? tr('س', 'h') : tr('يوم', 'd')}</span>
                        <time className="text-xs text-slate-600" dir="ltr">{request.startDate}{request.endDate !== request.startDate && ` – ${request.endDate}`}</time>
                      </span>
                      <Next />
                    </Drilldown>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {canViewTasks && <section className={panel}>
        <div className={panelHeader}>
          <h2 className={panelTitle}><ListChecks size={19} className="text-blue-600" />{tr('أحدث المهام', 'Recent tasks')}</h2>
          {isFullAccessUser && <button type="button" className={link} onClick={open({ page: 'tasks_team' })}>
            {tr('كل المهام', 'All tasks')}<ArrowRight size={15} className="rtl:rotate-180" />
          </button>}
        </div>
        <div className="p-2 sm:p-3">
          {!recentTasks.length && <p className="py-6 text-center text-sm text-slate-600">{tr('لا توجد مهام حالياً', 'No recent tasks')}</p>}
          {recentTasks.map(task => (
            <Drilldown key={task.id} onOpen={open({ page: 'tasks_team', taskId: task.id })} className={row}>
              <span className="min-w-0 flex-1">
                <span dir="auto" className="block truncate text-sm font-semibold text-slate-900">{task.title}</span>
                {task.projectName && <span dir="auto" className="mt-1 block truncate text-xs text-slate-600">{task.projectName}</span>}
              </span>
              <span dir="ltr" className="text-sm font-bold text-blue-700 tabular-nums">{task.progressPercent}%</span>
              <span className="w-20 text-center text-xs font-semibold text-slate-700 @[38rem]:w-32">{TASK_STAGE_META[task.status]?.[isRtl ? 'ar' : 'en'] ?? task.status}</span>
              {isFullAccessUser && <Next />}
            </Drilldown>
          ))}
        </div>
      </section>}

      <DepartmentKPITrendsVisualizer allowExport={isFullAccessUser} />
      {canViewTasks && <TaskPerformanceInsights embeddedInDashboard allowExport={isFullAccessUser} />}
    </div>
  );
};
