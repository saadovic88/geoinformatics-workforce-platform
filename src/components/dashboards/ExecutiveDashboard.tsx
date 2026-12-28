import { awaitsMyDecision } from '../../utils/leavePolicy';
import React from 'react';
import {
  ArrowRight, Building2, CalendarRange, ClockPlus,
  Download, Laptop, MapPinCheck, MapPinOff, MapPinX, ShieldCheck, Users,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { DEPARTMENT_IDS, departmentName, departmentNames, isBusinessManager, memberOf } from '../../utils/departments';
import { hasPersonalKpi, tracksPersonalAttendance } from '../../utils/accountNavigation';
import { useCompanyDate } from '../../hooks/useCompanyDate';
import { executiveSummary, formatOvertime, type DashboardTarget } from '../../utils/executiveSummary';
import { exportToExcel } from '../../utils/exportUtils';
import { displayedAttendanceStatus, isAttendanceLocationUnknown } from '../../utils/geoUtils';
import { newestFirst } from '../../utils/newestFirst';
import { isTaskArchived } from '../../utils/taskWorkflow';
import { DashboardDate, DashboardLoading, Drilldown, Next, TaskAgenda, link, panel, panelHeader, panelTitle, row } from './DashboardElements';
import { latestPublished, meanScore } from '../../utils/kpiSummary';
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

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({ assistantDockRef, onNavigate, onOpenCheckOutModal }) => {
  const { users, currentUser, isFullAccessUser, hasPermission } = useAuth();
  const { attendanceRecords, leaveRequests, tasks, kpiRecords, geofenceZones, workSchedules, holidays, isSyncing, dataReady } = useData();
  const { t, isRtl } = useLanguage();
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const open = (target: DashboardTarget) => isFullAccessUser ? () => onNavigate(target) : undefined;

  const today = useCompanyDate();
  if (!dataReady) return <DashboardLoading />;

  const { staff, todayAttendance, inside, remote, outside, unknown, vacationers, overtime, expected, checkedIn, missing, extraCheckIns, usesStandardSchedule } =
    executiveSummary(users, attendanceRecords, leaveRequests, geofenceZones, today, workSchedules, holidays);
  const checkInRate = expected.length ? (checkedIn.length / expected.length) * 100 : null;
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
    { label: tr('إضافي اليوم', "Today's overtime"), value: formatOvertime(overtime.totalMinutes), icon: ClockPlus,
      tone: 'text-blue-700 bg-blue-50', target: { page: 'attendance_team', metric: 'overtime', date: today } },
  ];

  // The approval inbox belongs to its assigned reviewer, even with company-wide access.
  const pending = leaveRequests.filter(request => awaitsMyDecision(request, currentUser.id)).sort(newestFirst);
  const showApprovals = isFullAccessUser && pending.length > 0;
  const canViewTasks = hasPermission('tasks', 'view');
  const recentTasks = canViewTasks ? tasks.filter(task => !isTaskArchived(task)).sort(newestFirst) : [];
  const presentIds = new Set(checkedIn.map(user => user.id));
  const expectedIds = new Set(expected.map(user => user.id));
  const kpiEligible = new Set(staff.filter(hasPersonalKpi).map(user => user.id));
  const latestKpi = latestPublished(kpiRecords.filter(kpi => kpiEligible.has(kpi.employeeId)));
  const departments = DEPARTMENT_IDS.map(id => {
    const members = staff.filter(user => memberOf(user, id));
    const manager = id === 'business' ? members.find(isBusinessManager) : undefined;
    const shared = id === 'business' ? members.filter(user => memberOf(user, 'remote_sensing')).length : 0;
    const tracked = members.filter(user => expectedIds.has(user.id));
    const checkedIn = tracked.filter(user => presentIds.has(user.id)).length;
    const scores = members.map(user => latestKpi.get(user.id)?.totalScore).filter(score => score !== undefined);
    const average = meanScore(scores) ?? null;
    return { id, count: members.length, trackedCount: tracked.length, checkedIn, average, manager, shared };
  }).filter(dept => dept.count);

  const handleExport = () => {
    const headers = [
      tr('التاريخ', 'Date'), tr('كود الموظف', 'Employee code'), tr('الموظف', 'Employee'),
      tr('الأقسام', 'Departments'), tr('المسمى الوظيفي', 'Role'), tr('مجدول اليوم', 'Scheduled today'),
      tr('حالة اليوم', 'Status today'), tr('وقت الحضور', 'Check-in'), tr('وقت الانصراف', 'Check-out'),
      tr('إضافي اليوم (ساعة ودقيقة)', 'Overtime (hh:mm)'), tr('شهر التقييم', 'KPI month'), tr('آخر تقييم منشور', 'Latest published KPI'),
    ];
    const overtimeByEmployee = new Map(overtime.rows.map(item => [item.employee.id, item.minutes]));
    const rows = staff.map(user => {
      const record = todayAttendance.find(item => item.employeeId === user.id);
      const score = latestKpi.get(user.id);
      const status = !tracksPersonalAttendance(user) ? tr('معفى من تسجيل الحضور', 'Attendance exempt') : record
        ? isAttendanceLocationUnknown(record) ? tr('الموقع غير متاح', 'Location unavailable') : t(displayedAttendanceStatus(record, geofenceZones))
        : vacationers.some(item => item.id === user.id) ? t('on_leave')
        : expectedIds.has(user.id) ? tr('لم يسجل الحضور', 'No check-in') : tr('غير مجدول اليوم', 'Not scheduled today');
      return [
        today, user.employeeCode, tr(user.nameAr, user.nameEn), departmentNames(user, isRtl), tr(user.jobTitleAr, user.jobTitleEn),
        expectedIds.has(user.id) ? tr('نعم', 'Yes') : tr('لا', 'No'), status, record?.checkInTime, record?.checkOutTime,
        formatOvertime(overtimeByEmployee.get(user.id) ?? 0), score && score.year + '-' + String(score.month).padStart(2, '0'), score && score.totalScore + '%',
      ];
    });
    exportToExcel('Geoinformatics_Executive_Summary_' + today, headers, rows, tr('تقرير اليوم', 'Daily overview'));
  };

  return (
    <div className="@container space-y-4 sm:space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">{tr('نظرة على أعمال الشركة', 'Company overview')}</h1>
          <DashboardDate date={today} />
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2 max-sm:w-full">
          {isFullAccessUser && <>
            <button type="button" onClick={handleExport} aria-label={tr('تنزيل تقرير اليوم Excel', 'Download daily overview Excel')} className="flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 @[26rem]:px-3 @[26rem]:text-sm">
              <Download size={16} /><span className="hidden @[26rem]:inline">{tr('تصدير Excel', 'Export Excel')}</span><span className="@[26rem]:hidden">Excel</span>
            </button>
            {showApprovals && <button type="button" onClick={open({ page: 'leaves_dual_approval' })} className="flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-600 px-2 text-xs font-bold text-white hover:bg-blue-700 @[26rem]:px-3 @[26rem]:text-sm">
              <ShieldCheck size={17} className="hidden @[21rem]:block" />
              <span className="hidden @[21rem]:inline">{tr('طلبات بانتظارك', 'Pending your approval')}</span>
              <span className="@[21rem]:hidden">{tr('طلبات بانتظارك', 'Approvals')}</span>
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
        <div className={panel + ' grid @[52rem]:grid-cols-[minmax(16rem,0.9fr)_minmax(0,2fr)]'}>
          <div className="flex flex-col justify-center gap-4 rounded-t-2xl border-b border-slate-200 bg-blue-50/50 p-4 dark:border-slate-700 dark:bg-blue-950/40 @[52rem]:rounded-e-none @[52rem]:rounded-s-2xl @[52rem]:border-e @[52rem]:border-b-0 @[65rem]:p-6">
            <div className="flex items-center justify-center gap-4 @[30rem]:gap-6 @[52rem]:gap-4 @[72rem]:gap-6">
              <div className="relative grid size-24 shrink-0 place-items-center @[30rem]:size-28 @[52rem]:size-24 @[65rem]:size-32">
                <svg viewBox="0 0 112 112" aria-hidden className="absolute inset-0 size-full -rotate-90 fill-none" strokeWidth={10}>
                  <circle cx={56} cy={56} r={50} className="stroke-blue-100 dark:stroke-blue-800" />
                  {checkInRate !== null && checkInRate > 0 && <circle className="dashboard-check-in-arc stroke-emerald-600 dark:stroke-emerald-400" cx={56} cy={56} r={50}
                    pathLength={100} strokeDasharray={100} strokeDashoffset={100 - checkInRate} strokeLinecap="round" />}
                </svg>
                <bdi dir="ltr" className="text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white @[65rem]:text-2xl">
                  {checkInRate === null ? '—' : Math.round(checkInRate) + '%'}
                </bdi>
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-800 @[65rem]:text-base">{tr('تسجيل الحضور اليوم', 'Today’s check-ins')}</h2>
                {expected.length ? <>
                  <span dir="ltr" className="my-1.5 flex items-baseline gap-2 text-lg font-medium text-slate-600 tabular-nums rtl:justify-end">
                    <b className="text-3xl font-bold text-slate-900 dark:text-white">{checkedIn.length}</b> / {expected.length}
                  </span>
                  <p className="text-xs text-slate-600">{tr('من المقرر حضورهم', 'of scheduled staff')}</p>
                </> : <p className="mt-2 text-xs text-slate-600">{tr('لا يوجد دوام مجدول', 'No shifts scheduled')}</p>}
              </div>
            </div>
            {expected.length > 0 && <Drilldown onOpen={open({ page: 'directory', missingDate: today })}
              className="group flex min-h-11 w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-start dark:border-slate-700 dark:bg-slate-900">
              <span className="flex-1 text-[13px] font-semibold text-slate-700">{tr('لم يسجّلوا الحضور بعد', 'Not checked in yet')}</span>
              <b className="text-lg text-blue-700 tabular-nums">{missing.length}</b>
              {isFullAccessUser && <Next />}
            </Drilldown>}
            {usesStandardSchedule && <p className="-mt-1 text-center text-xs text-slate-600 dark:text-slate-300">
              {tr('الدوام الافتراضي من الأحد للخميس', 'Standard schedule Sun–Thu')}
            </p>}
            {extraCheckIns.length > 0 && <p className="text-center text-xs font-medium text-slate-600">
              {tr('تسجيل حضور خارج الجدول', 'Unscheduled check-ins')} · {extraCheckIns.length}
            </p>}
          </div>
          <div className="grid grid-cols-2 gap-1 p-2 @[32rem]:grid-cols-3 @[60rem]:gap-2 @[60rem]:p-3">
            {metrics.map(({ label, value, icon: Icon, tone, target }) => (
              <Drilldown key={label} onOpen={open(target)}
                className="group flex min-w-0 flex-col justify-center gap-2 rounded-xl p-2.5 text-start @[60rem]:p-3 @[72rem]:px-5">
                <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1.5">
                  <span className={'grid size-8 shrink-0 place-items-center rounded-lg ' + tone}><Icon size={17} /></span>
                  <span className="order-last w-full text-[13px] font-semibold text-slate-600 @[39rem]:order-none @[39rem]:w-auto @[39rem]:flex-1">{label}</span>
                  {isFullAccessUser && <span className="ms-auto"><Next /></span>}
                </span>
                <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                  <bdi dir="ltr" className="text-[1.7rem] leading-tight font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">{value}</bdi>
                  {target.page === 'attendance_team' && target.metric === 'overtime' && <span className="text-xs text-slate-600">{tr('ساعة ودقيقة', 'hrs / min')}</span>}
                </span>
              </Drilldown>
            ))}
          </div>
        </div>
        {unknown.length > 0 && (
          <Drilldown onOpen={open({ page: 'attendance_team', metric: 'unknown', date: today })}
            className="group mt-2 flex min-h-11 w-full items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 text-start text-sm font-semibold text-amber-800 dark:border-amber-800">
            <MapPinOff size={17} /><span className="flex-1">{tr('سجلات بدون موقع محدد', 'Records without a location')} · {unknown.length}</span>
            {isFullAccessUser && <Next />}
          </Drilldown>
        )}
      </section>

      <div className={`grid items-start gap-4 sm:gap-5 ${showApprovals || canViewTasks ? '@[50rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]' : ''}`}>
        <section className={panel}>
          <div className={panelHeader + ' min-h-16'}>
            <h2 className={panelTitle}><Building2 size={18} className="text-blue-600" />{tr(latestKpi.size ? 'حضور الأقسام وأداؤها' : 'حضور الأقسام', 'Department overview')}</h2>
            <span className="text-xs font-medium text-slate-600">{departments.length} {tr('أقسام', 'departments')}</span>
          </div>
          <div className="p-2 sm:p-3">
            <div className="flex items-center gap-2 px-2 pb-1 text-xs sm:gap-3 font-medium text-slate-600">
              <span className="flex-1">{tr('القسم', 'Department')}</span>
              <span className="w-14 shrink-0 text-center @[38rem]:w-20">{tr('حضور اليوم', 'Check-ins')}</span>
              {latestKpi.size > 0 && <span className="w-14 shrink-0 text-center @[38rem]:w-20">{tr('متوسط الأداء', 'Avg. KPI')}</span>}
              {isFullAccessUser && <span className="w-4" />}
            </div>
            {departments.length === 0 && <p className="py-6 text-center text-sm text-slate-600">{tr('لا توجد أقسام نشطة', 'No active departments')}</p>}
            {departments.map(dept => (
              <Drilldown key={dept.id} onOpen={open({ page: 'directory', departmentId: dept.id })} className={row}>
                <span className="min-w-0 flex-1 text-[13px] font-semibold text-slate-800">
                  <span className="block">{departmentName(dept.id, isRtl)}</span>
                  {dept.manager && <span className="mt-1 block text-xs font-medium text-slate-600">
                    {tr('مدير القسم', 'Manager')} · <bdi>{dept.manager.nameEn}</bdi>
                  </span>}
                  {dept.id === 'business' && dept.shared > 0 && <span className="mt-1 block text-xs font-semibold text-blue-700">
                    {dept.shared} {tr('مشتركون مع الاستشعار عن بُعد', 'also in Remote Sensing')}
                  </span>}
                </span>
                <span className="w-14 shrink-0 text-center @[38rem]:w-20">
                  {dept.trackedCount > 0 ? <>
                    <span dir="ltr" className="block text-sm font-semibold text-slate-800 tabular-nums">{dept.checkedIn} / {dept.trackedCount}</span>
                    <span className="mt-1.5 block h-1 overflow-hidden rounded-sm bg-slate-100">
                      <span className="dashboard-share block h-full rounded-sm bg-teal-600 dark:bg-teal-400" style={{ width: `${dept.checkedIn / dept.trackedCount * 100}%` }} />
                    </span>
                  </> : <span className="text-xs text-slate-600">{tr('غير مجدول', 'Off schedule')}</span>}
                </span>
                {latestKpi.size > 0 && <span className="w-14 shrink-0 text-center text-sm font-bold text-blue-700 tabular-nums @[38rem]:w-20">
                  {dept.average === null ? <span className="font-normal text-slate-500" title={tr('لا توجد تقييمات منشورة', 'No published scores')}>—</span> : <bdi dir="ltr">{dept.average.toFixed(1)}%</bdi>}
                </span>}
                {isFullAccessUser && <Next />}
              </Drilldown>
            ))}
          </div>
          {departments.length > 0 && <div className="space-y-1 border-t border-slate-100 px-4 py-3 text-xs leading-relaxed text-slate-600 dark:border-slate-700 sm:px-5">
            <p>{tr('عدد من سجّلوا الحضور من إجمالي المقرّر حضورهم اليوم.', 'Check-ins are shown out of staff scheduled today.')}
              {departments.some(dept => dept.shared > 0) && tr(' يُحسب الموظف المشترك مرة واحدة في إجمالي الشركة.', ' Shared staff count once in company totals.')}</p>
            {latestKpi.size > 0 && <p>{tr('المتوسط يشمل آخر شهر له تقييم منشور لكل موظف.', 'Average KPI uses each employee’s latest published month.')}</p>}
          </div>}
        </section>

        {(showApprovals || canViewTasks) && <div className="min-w-0 space-y-4 sm:space-y-5">
          {showApprovals && (
            <section className={panel}>
              <div className={panelHeader}>
                <h2 className={panelTitle}><ShieldCheck size={19} className="text-blue-600" />{tr('بانتظار اعتمادك', 'Awaiting your approval')}</h2>
                <button type="button" className={link} onClick={open({ page: 'leaves_dual_approval' })}>
                  {tr('عرض الكل', 'View all')}<ArrowRight size={15} className="rtl:rotate-180" />
                </button>
              </div>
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
            </section>
          )}
          {canViewTasks && <TaskAgenda key={currentUser.id} tasks={recentTasks} today={today}
            onViewAll={open({ page: 'tasks_team' })}
            onOpenTask={isFullAccessUser ? taskId => onNavigate({ page: 'tasks_team', taskId }) : undefined} />}
        </div>}
      </div>

      <DepartmentKPITrendsVisualizer allowExport={isFullAccessUser} />
      {canViewTasks && <TaskPerformanceInsights embeddedInDashboard allowExport={isFullAccessUser} />}
    </div>
  );
};
