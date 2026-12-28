import React, { useId, useMemo, useState } from 'react';
import { ArrowLeft, CalendarDays, ChevronDown, ContactRound, ListChecks } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useCompanyDate } from '../../hooks/useCompanyDate';
import { useLanguage } from '../../i18n/LanguageContext';
import type { DepartmentId } from '../../types';
import { departmentDetails, type DepartmentMember, type MemberDay } from '../../utils/departmentDetails';
import { departmentName } from '../../utils/departments';
import { formatOvertime as hhmm } from '../../utils/executiveSummary';
import { displayedAttendanceStatus, isAttendanceLocationUnknown } from '../../utils/geoUtils';
import { TASK_STAGE_META } from '../../utils/taskWorkflow';
import { UserAvatar } from '../common/UserAvatar';
import { DashboardLoading, Drilldown, link, Next, panel } from './DashboardElements';

interface DepartmentDetailsProps {
  departmentId: DepartmentId;
  assistantDockRef: React.Ref<HTMLDivElement>;
  onBack: () => void;
  onDirectory: () => void;
  onOpenTask?: (taskId: string) => void;
}

const warning = 'text-amber-800 dark:text-amber-300';
const positive = 'text-teal-800 dark:text-teal-300';
const negative = 'text-rose-700 dark:text-rose-300';
const columns = 'w-full items-center gap-3 px-4 @[58rem]:grid @[58rem]:grid-cols-[2fr_1.35fr_.7fr_.9fr_.9fr_1.4fr_1.25rem] @[58rem]:px-5';
const detailTitle = 'flex items-center gap-2 py-3 text-sm font-bold text-blue-800 dark:text-blue-200';
const scrollList = 'max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white text-xs divide-y divide-slate-100 dark:bg-slate-900';

function DayStatus({ day }: { day: MemberDay }) {
  const { isRtl, t } = useLanguage();
  const { geofenceZones } = useData();
  const { kind, record } = day;
  const status = kind === 'present' && record ? displayedAttendanceStatus(record, geofenceZones) : undefined;
  const labels = {
    absent: isRtl ? 'غياب مؤكد' : 'Absent',
    leave: t('on_leave'),
    missing: isRtl ? 'بلا تسجيل · للمراجعة' : 'Missing check-in · Review',
    pending: isRtl ? 'لم يسجّل بعد' : 'Not checked in yet',
    off: isRtl ? 'يوم عطلة' : 'Day off',
    exempt: isRtl ? 'معفى من الحضور' : 'Attendance exempt',
    before_joining: isRtl ? 'قبل التعيين' : 'Before joining',
    present: record && isAttendanceLocationUnknown(record)
      ? (isRtl ? 'الموقع غير متاح' : 'Location unavailable')
      : status ? t(status) : (isRtl ? 'حاضر' : 'Present'),
  };
  const tone = kind === 'absent' ? negative : kind === 'missing' || status === 'outside_review' || status === 'late' ? warning
    : kind === 'leave' ? 'text-violet-700 dark:text-violet-300' : status ? positive : 'text-slate-600';
  return <span className={'font-semibold ' + tone}>{labels[kind]}</span>;
}

function DailyLog({ member }: { member: DepartmentMember }) {
  const { isRtl } = useLanguage();
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const title = tr('الحضور والانصراف', 'Attendance log');
  return <section className="min-w-0">
    <h3 className={detailTitle}><CalendarDays size={16} />{title}</h3>
    {member.exempt ? <p className="text-sm text-slate-600"><DayStatus day={member.today} /></p> : <>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <span>{tr('أيام الإجازة', 'Leave days')} <b>{member.leave}</b></span>
        <span>{tr('الإضافي ضمن ساعات العمل', 'Overtime included')} <bdi dir="ltr">{hhmm(member.overtimeMinutes)}</bdi></span>
      </div>
      <ul key={member.days[0]?.date} className={scrollList} aria-label={title} tabIndex={0}>
        {member.days.map(day => {
          const record = day.record;
          return <li key={day.date} className="space-y-1.5 px-3 py-2.5 leading-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <time dir="ltr" className="font-semibold text-slate-800">{day.date}</time>
              <DayStatus day={day} />
            </div>
            {record?.checkInTime && <div className="flex flex-wrap justify-between gap-x-2 text-slate-600">
              <span>{tr('دخول', 'In')} <bdi dir="ltr">{record.checkInTime.slice(0, 5)}</bdi></span>
              <span>{tr('خروج', 'Out')} <bdi dir="ltr">{record.checkOutTime?.slice(0, 5) || '—'}</bdi></span>
              <span>{tr('الصافي', 'Net')} <bdi dir="ltr" className="font-bold text-slate-900">{day.workMinutes === null ? '—' : hhmm(day.workMinutes)}</bdi></span>
            </div>}
            <div className="flex flex-wrap gap-x-3 text-blue-700 empty:hidden">
              {day.partialLeave && <span>{tr('إجازة جزئية', 'Partial leave')}</span>}
              {day.remotePermit && !record?.checkInTime && <span>{tr('تصريح عمل خارج المقر', 'Off-site work approved')}</span>}
              {day.permissionMinutes > 0 && <span>{tr('إذن', 'Permission')} <bdi dir="ltr">{hhmm(day.permissionMinutes)}</bdi></span>}
              {!!record?.lateMinutes && day.kind === 'present' && <span className={warning}>{tr('تأخير', 'Late')} <bdi dir="ltr">{hhmm(record.lateMinutes)}</bdi></span>}
            </div>
          </li>;
        })}
      </ul>
    </>}
  </section>;
}

function MemberRow({ member, onOpenTask }: { member: DepartmentMember; onOpenTask?: (id: string) => void }) {
  const { isRtl } = useLanguage();
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  const reduced = useReducedMotion();
  const { employee, exempt, today, tasks, completed, completion } = member;
  const name = tr(employee.nameAr, employee.nameEn);
  const taskTitle = tr('المهام المسندة', 'Assigned tasks');
  const field = 'flex flex-col items-center gap-1 text-sm font-bold text-slate-900';
  const label = 'text-xs font-medium text-slate-600 @[58rem]:sr-only';
  return <li className="min-w-0">
    <button type="button" aria-expanded={expanded} aria-controls={expanded ? detailId : undefined}
      onClick={() => setExpanded(!expanded)}
      className={columns + ' grid cursor-pointer grid-cols-[1fr_1fr_1fr] py-4 text-start hover:bg-blue-50 focus-visible:-outline-offset-2 dark:hover:bg-blue-900/60 ' +
        (expanded ? 'bg-blue-50 dark:bg-blue-900/60' : '')}>
      <span className="col-span-3 flex min-w-0 items-center gap-3 @[58rem]:col-span-1">
        <UserAvatar src={employee.avatarUrl} name={name} alt="" rounded="full" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-slate-900 [overflow-wrap:anywhere]"><bdi>{name}</bdi></span>
          <span className="mt-1 block text-xs leading-5 text-slate-600"><bdi>{employee.employeeCode}</bdi> · {tr(employee.jobTitleAr, employee.jobTitleEn)}</span>
        </span>
        <ChevronDown size={18} className={'shrink-0 text-blue-700 motion-safe:transition-transform @[58rem]:hidden ' + (expanded ? 'rotate-180' : '')} />
      </span>
      <span className="col-span-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 @[58rem]:col-span-1 @[58rem]:flex-col @[58rem]:text-center">
        <span className={label}>{tr('اليوم', 'Today')}</span>
        <DayStatus day={today} />
        {today.kind === 'present' && today.record?.checkInTime && <bdi dir="ltr" className="text-slate-600">{today.record.checkInTime.slice(0, 5)}{today.record.checkOutTime && ' – ' + today.record.checkOutTime.slice(0, 5)}</bdi>}
      </span>
      <span className={field}><span className={label}>{tr('أيام حضور', 'Present days')}</span>{exempt ? '—' : member.present}</span>
      <span className={field}><span className={label}>{tr('أيام غياب', 'Absent days')}</span>
        <span className={member.absent ? negative : ''}>{exempt ? '—' : member.absent}</span>
        {member.missing > 0 && <span className={'text-center text-xs font-medium ' + warning}>{member.missing} {tr('للمراجعة', 'to review')}</span>}
      </span>
      <span className={field}><span className={label}>{tr('ساعات العمل', 'Work hours')}</span><bdi dir="ltr">{exempt ? '—' : hhmm(member.workMinutes)}</bdi></span>
      <span className="col-span-3 min-w-0 @[58rem]:col-span-1">
        {onOpenTask && (completion === null ? <span className="flex items-center justify-between gap-2 text-xs text-slate-600">{tr('لا توجد مهام', 'No tasks')}<b>—</b></span> : <>
          <span className="mb-2 flex items-center justify-between gap-1 text-xs text-slate-600">
            <span><span className={label}>{tr('مهام مكتملة', 'Completed')} </span><bdi dir="ltr">{completed} / {tasks.length}</bdi></span>
            <bdi dir="ltr" className={'text-sm font-bold ' + positive}>{completion}%</bdi>
          </span>
          <span className="block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
            <span className="dashboard-share block h-full rounded-full bg-teal-600 dark:bg-teal-400" style={{ width: completion + '%' }} />
          </span>
        </>)}
      </span>
      <ChevronDown size={18} className={'hidden text-blue-700 motion-safe:transition-transform @[58rem]:block ' + (expanded ? 'rotate-180' : '')} />
    </button>
    <AnimatePresence initial={false}>
      {expanded && <motion.div id={detailId} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
        exit={{ height: 0, opacity: 0 }} transition={{ duration: reduced ? 0 : 0.22 }} className="overflow-hidden">
        <div className={'grid gap-x-5 gap-y-1 bg-slate-50 px-3 pb-4 sm:px-5 ' + (onOpenTask ? '@[48rem]:grid-cols-2' : '')}>
          <DailyLog member={member} />
          {onOpenTask && <section className="min-w-0">
            <h3 className={detailTitle}><ListChecks size={17} />{taskTitle} <span className="font-medium">({tasks.length})</span></h3>
            {tasks.length ? <ul className={scrollList} aria-label={taskTitle}>
              {tasks.map(task => <li key={task.id}>
                <Drilldown onOpen={() => onOpenTask(task.id)} className="group flex w-full items-center gap-2 p-3 text-start">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]"><bdi>{task.title}</bdi></span>
                    <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-slate-600">
                      {task.projectName && <bdi className="max-w-full truncate">{task.projectName}</bdi>}
                      {task.dueDate && <span>{tr('التسليم', 'Due')} <time dir="ltr">{task.dueDate}</time></span>}
                    </span>
                  </span>
                  <span className={'max-w-24 text-end font-semibold ' + (task.status === 'completed' ? positive : 'text-blue-700')}>
                    {TASK_STAGE_META[task.status]?.[isRtl ? 'ar' : 'en'] ?? task.status}
                  </span>
                  <Next />
                </Drilldown>
              </li>)}
            </ul> : <p className="py-6 text-center text-sm text-slate-600">{tr('لا توجد مهام في الفترة المختارة', 'No tasks in the selected period')}</p>}
          </section>}
        </div>
      </motion.div>}
    </AnimatePresence>
  </li>;
}

export function DepartmentDetails({ departmentId, assistantDockRef, onBack, onDirectory, onOpenTask }: DepartmentDetailsProps) {
  const { users, isFullAccessUser } = useAuth();
  const { dataReady, attendanceRecords, workSchedules, holidays, leaveRequests, tasks } = useData();
  const { isRtl } = useLanguage();
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const today = useCompanyDate();
  const current = today.slice(0, 7);
  const [selection, setSelection] = useState('');
  const [monthDraft, setMonthDraft] = useState<string>();
  const [monthlyTasks, setMonthlyTasks] = useState(false);
  const month = selection || current;
  const showTasks = !!onOpenTask;
  const members = useMemo(() => isFullAccessUser && dataReady ? departmentDetails({
    departmentId, today, month, users, attendanceRecords, workSchedules, holidays, leaveRequests, tasks: showTasks ? tasks : [], monthlyTasks,
  }) : [], [isFullAccessUser, dataReady, departmentId, today, month, users, attendanceRecords, workSchedules, holidays, leaveRequests, tasks, showTasks, monthlyTasks]);
  if (!isFullAccessUser) return null;
  if (!dataReady) return <DashboardLoading />;
  const period = new Intl.DateTimeFormat(isRtl ? 'ar-EG' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01'));
  return <div dir={isRtl ? 'rtl' : 'ltr'} className="@container space-y-4 tabular-nums">
    <header>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={link} onClick={onBack}><ArrowLeft size={16} className="rtl:rotate-180" />{tr('لوحة التحكم', 'Dashboard')}</button>
        <div ref={assistantDockRef} className="executive-assistant-dock ms-auto" />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex flex-wrap items-center gap-3 text-2xl font-bold text-slate-900 sm:text-3xl">
          {departmentName(departmentId, isRtl)}
          <span className="rounded-md bg-blue-100 px-2 py-1 text-sm font-semibold text-blue-800">{members.length}</span>
        </h1>
        <button type="button" className={link + ' gap-2'} onClick={onDirectory}><ContactRound size={16} />{tr('دليل موظفي القسم', 'Department directory')}</button>
      </div>
    </header>

    <section className={panel + ' overflow-hidden'}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 sm:px-5">
        <label className="flex max-w-full flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
          {tr('شهر الحضور', 'Attendance month')}
          <input type="month" min="1900-01" max={current} value={monthDraft ?? month} dir="ltr" placeholder="YYYY-MM"
          onBlur={() => setMonthDraft(undefined)} onKeyDown={e => {
            if (e.currentTarget.type === 'text' && e.key === 'Enter') e.currentTarget.blur();
          }} onChange={e => {
            const value = e.target.value;
            const fallback = e.target.type === 'text';
            if (fallback) setMonthDraft(value);
            if ((!fallback && !value) || (/^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value >= '1900-01' && value <= current)) setSelection(value);
          }} className="min-h-10 min-w-0 rounded-lg border border-slate-300 bg-white px-2 font-medium text-slate-800 dark:bg-slate-900" />
        </label>
        {showTasks && <div role="group" aria-label={tr('فترة المهام', 'Task period')} className="flex max-w-full gap-1 rounded-lg bg-slate-100 p-1">
          {[false, true].map(monthly => <button type="button" key={String(monthly)} aria-pressed={monthlyTasks === monthly} onClick={() => setMonthlyTasks(monthly)}
            className={'min-h-9 rounded-md px-3 text-xs font-semibold ' + (monthlyTasks === monthly ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-white dark:hover:bg-slate-800')}>
            {monthly ? tr('مهام الشهر', 'Month’s tasks') : tr('كل المهام', 'All tasks')}
          </button>)}
        </div>}
        <p className="w-full text-xs leading-5 text-slate-600" aria-live="polite">
          {period}{month === current && tr(' حتى اليوم', ' through today')} · {tr('ساعات العمل من الأيام المسجّل فيها الانصراف.', 'Work hours include closed shifts only.')}
          {showTasks && monthlyTasks && tr(' تُعرض المهام حسب آخر نشاط.', ' Tasks are filtered by last activity.')}
        </p>
      </div>
      {members.length ? <>
        <div aria-hidden className={columns + ' hidden bg-slate-50 py-3 text-center text-xs font-semibold text-slate-600'}>
          <span className="text-start">{tr('الموظف', 'Employee')}</span>
          <span>{tr('حالة اليوم', 'Today')}</span>
          <span>{tr('أيام حضور', 'Days present')}</span>
          <span>{tr('أيام غياب', 'Days absent')}</span>
          <span>{tr('ساعات العمل', 'Work hours')}</span>
          {showTasks && <span>{tr('المهام المكتملة', 'Tasks completed')}</span>}
        </div>
        <ul className="divide-y divide-slate-200">
          {members.map(member => <MemberRow key={member.employee.id} member={member} onOpenTask={onOpenTask} />)}
        </ul>
        {members.some(member => member.missing > 0) && <p className="border-t border-slate-200 px-4 py-3 text-xs leading-5 text-slate-600 sm:px-5">
          {tr('الأيام التي بلا تسجيل تظل للمراجعة ولا تُحتسب ضمن الغياب المؤكد.', 'Days without a check-in need review and are excluded from confirmed absences.')}
        </p>}
      </> : <p role="status" className="p-8 text-center text-sm text-slate-600">{tr('لا يوجد موظفون نشطون في هذا القسم.', 'No active employees in this department.')}</p>}
    </section>
  </div>;
}
