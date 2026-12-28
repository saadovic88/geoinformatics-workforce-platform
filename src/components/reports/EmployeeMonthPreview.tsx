import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, LoaderCircle, Printer } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import type { User } from '../../types';
import { isCompanyDate } from '../../utils/companyDate';
import { departmentNames } from '../../utils/departments';
import { buildEmployeeMonth, type EmployeeMonth } from '../../utils/employeeMonth';
import { formatOvertime as hhmm } from '../../utils/executiveSummary';
import { exportIndividualEmployeeDossierWord, triggerPrintReport } from '../../utils/exportUtils';
import { isTaskArchived } from '../../utils/taskWorkflow';
import { UserAvatar } from '../common/UserAvatar';
import './employeeMonth.css';

interface PreviewProps {
  employee?: User;
  users: User[];
  month: string;
  today: string;
  onEmployee: (id: string) => void;
  onMonth: (month: string) => void;
  latestKpi?: number;
}

const field = 'mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900';
const action = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60';
const muted = 'text-xs font-medium text-slate-600 dark:text-slate-300';
const warning = 'text-amber-800 dark:text-amber-300';
const clock = (minutes: number | null) => <bdi dir="ltr">{minutes == null ? '—' : hhmm(minutes)}</bdi>;
const hours = (value: number | null) => value == null ? '—' : clock(Math.round(value * 60));
const date = (value: string) => value ? <time dir="ltr">{value}</time> : '—';

export function EmployeeMonthPreview({ employee, users, month, today, onEmployee, onMonth, latestKpi }: PreviewProps) {
  const { isRtl } = useLanguage();
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const { attendanceRecords, duplicateAttendanceDays, leaveRequests, leaveBalances, tasks, kpiRecords, geofenceZones,
    workSchedules, holidays, recordsStale, balancesStale, isSyncing, saveError, refreshCompanyData } = useData();
  const [busy, setBusy] = useState<'xlsx' | 'word'>();
  const [failed, setFailed] = useState(false);
  const validMonth = isCompanyDate(month + '-01') && month <= today.slice(0, 7);
  const blocked = recordsStale || !!saveError;
  const report = useMemo(() => {
    if (!employee || !validMonth || blocked) return null;
    try {
      return buildEmployeeMonth({ employee, month, today, users, attendanceRecords, duplicateAttendanceDays,
        leaveRequests, tasks, geofenceZones, workSchedules, holidays, isRtl });
    } catch {
      return null;
    }
  }, [employee, validMonth, blocked, month, today, users, attendanceRecords, duplicateAttendanceDays,
    leaveRequests, tasks, geofenceZones, workSchedules, holidays, isRtl]);

  if (!employee) return <p role="status" className={muted}>{tr('لا يوجد موظفون لعرض ملفاتهم.', 'No employee records are available.')}</p>;
  const name = tr(employee.nameAr, employee.nameEn);
  const punches = attendanceRecords.filter(r => r.employeeId === employee.id);
  const assignments = tasks.filter(t => t.assigneeIds?.includes(employee.id));
  const activeTasks = assignments.filter(task => !isTaskArchived(task));
  const balances = leaveBalances.filter(b => b.employeeId === employee.id);
  const unavailable = !!busy || blocked || isSyncing;
  const download = async (type: 'xlsx' | 'word') => {
    if (unavailable || !report || (type === 'word' && balancesStale)) return;
    setBusy(type);
    setFailed(false);
    try {
      if (type === 'xlsx') {
        const { downloadEmployeeMonth } = await import('../../utils/monthlyWorkbook');
        await downloadEmployeeMonth(report);
      } else {
        await exportIndividualEmployeeDossierWord(employee, punches, leaveRequests.filter(r => r.employeeId === employee.id),
          balances, assignments, kpiRecords.filter(k => k.employeeId === employee.id && k.status === 'published'), geofenceZones);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(undefined);
    }
  };

  return <article className="employee-statement min-w-0 space-y-4 [overflow-wrap:anywhere]" aria-busy={!!busy}>
    <div className="no-print grid grid-cols-2 items-end gap-3 @[43rem]:grid-cols-[minmax(12rem,1fr)_12rem_auto]">
      <label className="col-span-full min-w-0 text-xs font-semibold text-slate-700 @[43rem]:col-span-1">
        {tr('الموظف', 'Employee')}
        <select className={field} value={employee.id} disabled={!!busy} onChange={e => { setFailed(false); onEmployee(e.target.value); }}>
          {users.map(u => <option key={u.id} value={u.id}>{u.employeeCode} · {tr(u.nameAr, u.nameEn)}</option>)}
        </select>
      </label>
      <label className="col-span-full min-w-0 text-xs font-semibold text-slate-700 @[30rem]:col-span-1">
        {tr('شهر التقفيل', 'Payroll month')}
        <input type="month" value={month} disabled={!!busy} max={today.slice(0, 7)} aria-invalid={!validMonth}
          onChange={e => { setFailed(false); onMonth(e.target.value); }} className={field} />
      </label>
      <button type="button" onClick={() => void download('xlsx')} disabled={!report || unavailable}
        className={action + ' col-span-full bg-blue-700 text-white hover:bg-blue-800 @[30rem]:col-span-1'}>
        {busy === 'xlsx' ? <LoaderCircle size={17} className="motion-safe:animate-spin" /> : <FileSpreadsheet size={17} />}
        {busy === 'xlsx' ? tr('جارٍ تجهيز الملف…', 'Preparing file…') : tr('تنزيل الحضور والمهام Excel', 'Attendance & tasks Excel')}
      </button>
    </div>

    {!report ? <div role="alert" className={'rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm ' + warning}>
      {!validMonth ? tr('اختر الشهر الحالي أو شهرًا سابقًا.', 'Select the current month or an earlier month.')
        : saveError ? tr('توجد تعديلات غير محفوظة. أعد المحاولة بعد المزامنة.', 'Unsaved changes detected. Retry after syncing.')
        : tr('تعذر تجهيز كشف موثوق من البيانات المتاحة. حدّث السجلات أولًا.', 'The statement is unavailable. Refresh records and try again.')}
      {validMonth && <button type="button" disabled={isSyncing} onClick={() => void refreshCompanyData()} className={action + ' underline'}>
        {isSyncing ? tr('جارٍ التحديث…', 'Refreshing…') : tr('تحديث البيانات', 'Refresh records')}
      </button>}
    </div> : <>
      {failed && <p role="alert" className="text-sm font-semibold text-rose-700">{tr('تعذر تنزيل الملف. راجع الاتصال وأعد المحاولة.', 'The download failed. Check the connection and retry.')}</p>}
      <div className="flex flex-col gap-3 @[30rem]:flex-row @[30rem]:items-center @[30rem]:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <UserAvatar name={name} src={employee.avatarUrl} size="lg" alt="" />
          <div className="min-w-0 space-y-1">
            <h3 className="text-base font-bold text-slate-900"><bdi>{name}</bdi> <bdi className="font-mono text-xs text-blue-700">{employee.employeeCode}</bdi></h3>
            <p className={muted}>{tr(employee.jobTitleAr, employee.jobTitleEn)} · {departmentNames(employee, isRtl)}</p>
            <p className={muted}>{report.exempt ? tr('معفى من تسجيل الحضور', 'Attendance exempt') : report.scheduleName}</p>
          </div>
        </div>
        <button type="button" disabled={unavailable} onClick={triggerPrintReport} className={action + ' border border-slate-200 text-blue-700 hover:bg-blue-50'}>
          <Printer size={16} />{tr('طباعة الكشف PDF', 'Print statement / PDF')}
        </button>
      </div>
      <MonthlyDetails key={employee.id + month} report={report} />
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
        <div>
          <h4 className="text-sm font-semibold text-slate-800">{tr('ملف الموظف · كل الفترات', 'Employee file · all periods')}</h4>
          <div className={muted + ' mt-1 flex flex-wrap gap-x-4 gap-y-1'}>
            {!report.exempt && <span>{tr('رصيد الإجازة السنوية', 'Annual leave balance')} <b>{balancesStale ? '—' : balances.find(b => b.leaveType === 'annual')?.remaining ?? '—'}</b> {tr('يوم', 'days')}</span>}
            <span>{tr('المهام المكتملة', 'Completed tasks')} <bdi dir="ltr">{activeTasks.filter(t => t.status === 'completed').length} / {activeTasks.length}</bdi></span>
            {latestKpi !== undefined && <span>{tr('آخر تقييم منشور', 'Latest KPI')} <bdi dir="ltr">{latestKpi}%</bdi></span>}
          </div>
          {balancesStale && <p role="status" className={warning + ' text-xs'}>{tr('حدّث الأرصدة قبل تنزيل ملف Word.', 'Refresh balances before downloading Word.')}</p>}
        </div>
        <button type="button" disabled={unavailable || balancesStale} onClick={() => void download('word')}
          className={action + ' border border-slate-200 text-slate-700 hover:bg-slate-50'}>
          {busy === 'word' ? <LoaderCircle size={16} className="motion-safe:animate-spin" /> : <Download size={16} />}
          {tr('تنزيل ملف الموظف Word', 'Download employee file Word')}
        </button>
      </div>
    </>}
  </article>;
}

function MonthlyDetails({ report }: { report: EmployeeMonth }) {
  const { month, isRtl, summary: s, tasks, days, requests, exempt } = report;
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const [selected, setSelected] = useState<'days' | 'tasks' | 'requests'>(exempt ? 'tasks' : 'days');
  const [reviewOnly, setReviewOnly] = useState(false);
  const active = tasks.filter(row => !isTaskArchived(row.task)).length;
  const tabs = [
    ['days', tr('الحضور', 'Attendance'), days.length],
    ['tasks', tr('المهام', 'Tasks'), tasks.length],
    ['requests', tr('الطلبات', 'Requests'), requests.length],
  ] as const;
  const totals = [
    [tr('أيام الحضور', 'Days present'), exempt ? '—' : s.present, tr('عن بُعد أو ميداني', 'Remote or field') + ' · ' + (exempt ? '—' : s.remote)],
    [tr('الغياب المؤكد', 'Confirmed absences'), exempt ? '—' : s.absent, tr('أيام الإجازة', 'Leave days') + ' · ' + (exempt ? '—' : s.leave)],
    [tr('ساعات العمل', 'Work hours'), exempt ? '—' : clock(s.workMinutes), <>{tr('منها إضافي', 'Incl. overtime')} · {exempt ? '—' : clock(s.overtimeMinutes)}</>],
    [tr('المهام المكتملة', 'Completed tasks'), active ? <bdi dir="ltr">{s.completed} / {active}</bdi> : '—', <>{tr('وقت المهام', 'Time logged')} · {hours(s.loggedHours)}</>],
  ] as const;
  const headers = {
    days: isRtl ? ['التاريخ', 'حالة اليوم', 'دخول', 'خروج', 'الصافي', 'إضافي', 'تأخير', 'إذن'] :
      ['Date', 'Day status', 'In', 'Out', 'Net', 'Overtime', 'Late', 'Permission'],
    tasks: isRtl ? ['المهمة والمشروع', 'الحالة الحالية', 'الإنجاز', 'وقت الموظف', 'الاستحقاق'] :
      ['Task and project', 'Current status', 'Progress', 'Personal log', 'Due date'],
    requests: isRtl ? ['نوع الطلب', 'من', 'إلى', 'المدة', 'الحالة', 'قرارات الاعتماد'] :
      ['Request', 'From', 'To', 'Duration', 'Status', 'Approvals'],
  };
  const needsReview = reviewOnly && s.review > 0;
  return <>
    <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
        <h4 className="text-sm font-bold text-slate-900">{tr('كشف الشهر', 'Monthly statement')} · {date(month)}</h4>
        <span className={muted}>{tr('الساعات من السجلات المغلقة · ساعة ودقيقة', 'Work hours from closed shifts · hh:mm')}</span>
      </div>
      <dl className="grid grid-cols-2 gap-y-4 py-4 @[38rem]:grid-cols-4">
        {totals.map(([label, value, note]) => <div key={label} className="space-y-1 px-3 tabular-nums @[38rem]:px-4">
          <dt className={muted}>{label}</dt>
          <dd className="text-xl font-bold text-slate-900">{value}</dd>
          <dd className={muted}>{note}</dd>
        </div>)}
      </dl>
    </div>
    <div className="no-print flex flex-wrap items-center justify-between gap-2">
      <div role="group" aria-label={tr('تفاصيل الشهر', 'Monthly details')} className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
        {tabs.map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={selected === key} onClick={() => setSelected(key)}
            className={'inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-semibold @[35rem]:px-3 ' +
              (selected === key ? 'bg-white text-blue-800 shadow-sm dark:bg-slate-700 dark:text-blue-100' : 'text-slate-600 hover:bg-blue-50 dark:text-slate-300 dark:hover:bg-slate-700')}>
            {label}<bdi className="tabular-nums">{count}</bdi>
          </button>
        ))}
      </div>
      {selected === 'days' && s.review > 0 && <label className={'flex min-h-10 cursor-pointer items-center gap-2 text-xs font-semibold ' + warning}>
        <input type="checkbox" className="size-4 accent-amber-700" checked={needsReview} onChange={e => setReviewOnly(e.target.checked)} />
        {tr('أيام تحتاج مراجعة فقط', 'Days to review only')} ({s.review})
      </label>}
    </div>
    {tabs.map(([key, label, count]) => (
      <section key={key} aria-label={label} className={selected === key ? 'space-y-2' : 'hidden print:block'}>
        {(!count || (key === 'days' && exempt && !s.review)) &&
          <h4 className="hidden text-sm font-bold print:my-2 print:block">{label}</h4>}
        {key === 'days' && exempt && !s.review ? <p className={muted}>{report.scheduleName}</p> :
          !count ? <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-600" role="status">
            {key === 'tasks' ? tr('لا توجد مهام لهذا الشهر.', 'No tasks for this month.') : tr('لا توجد طلبات لهذا الشهر.', 'No requests for this month.')}
          </p> : <>
            {key === 'tasks' && <p className={muted}>{tr('وقت الموظف من تسجيلاته على المهام خلال الشهر. لا تدخل المهام المؤرشفة أو الملغاة في الملخص.',
              'Personal time comes from this month’s task logs. Totals exclude archived and cancelled tasks.')}</p>}
            <div className="statement-list rounded-lg border border-slate-200 dark:border-slate-700" role="region" aria-label={label} tabIndex={0}>
              <table aria-label={label} className="text-slate-800 dark:text-slate-200">
                <thead className="sticky top-0 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <tr className="statement-heading hidden print:table-row">
                    <th colSpan={headers[key].length}>
                      <div className="flex items-center justify-between gap-3">
                        <span>{label}</span>
                        <bdi dir="ltr">{report.employee.employeeCode} · {month}</bdi>
                        <strong dir="ltr">GEOINFORMATICS</strong>
                      </div>
                    </th>
                  </tr>
                  <tr>{headers[key].map(title => <th key={title} scope="col">{title}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                  {key === 'days' && days.map(d => (
                    <tr key={d.date} className={needsReview && !d.review ? 'statement-filtered' : ''}>
                      <td className="font-semibold">{date(d.date)}</td>
                      <td className="pair">
                        <span className={d.kind === 'absent' ? 'font-semibold text-rose-700 dark:text-rose-300' : d.kind === 'present' && !d.review ? 'font-semibold text-teal-700 dark:text-teal-300' : ''}>{d.status}</span>
                        {d.review && <p className={'mt-1 text-xs font-semibold ' + warning}>{d.review}</p>}
                        {d.requests && <p className={muted + ' mt-1 whitespace-pre-line'}>{d.requests}</p>}
                        {d.record?.employeeNote && <p className={muted + ' mt-1'}>{tr('ملاحظة', 'Note')} · {d.record.employeeNote}</p>}
                      </td>
                      <td data-label={headers.days[2]}>{d.record?.checkInTime?.slice(0, 5) || '—'}</td>
                      <td data-label={headers.days[3]}>{d.record?.checkOutTime?.slice(0, 5) || '—'}</td>
                      <td data-label={headers.days[4]} className="font-semibold">{clock(d.workMinutes)}</td>
                      <td data-label={headers.days[5]}>{clock(d.overtimeMinutes)}</td>
                      <td data-label={headers.days[6]} className={d.lateMinutes ? warning : ''}>{clock(d.lateMinutes)}</td>
                      <td data-label={headers.days[7]}>{clock(d.permissionMinutes)}</td>
                    </tr>
                  ))}
                  {key === 'tasks' && tasks.map(({task, status, loggedHours, overdue, completedDate}) => (
                    <tr key={task.id}>
                      <td className="line"><strong>{task.title}</strong><p className={muted + ' mt-1'}>{task.projectName}</p></td>
                      <td className="line">{status}{completedDate && <> · {date(completedDate)}</>}</td>
                      <td data-label={headers.tasks[2]}>{Number.isFinite(task.progressPercent) ? <bdi dir="ltr">{task.progressPercent}%</bdi> : '—'}</td>
                      <td data-label={headers.tasks[3]} className="font-semibold">{hours(loggedHours)}</td>
                      <td data-label={headers.tasks[4]}>{date(task.dueDate)}{overdue && <p className={warning}>{tr('متأخرة', 'Overdue')}</p>}</td>
                    </tr>
                  ))}
                  {key === 'requests' && requests.map(({request, type, status, approvals}) => (
                    <tr key={request.id}>
                      <td className="line font-semibold">{type}</td>
                      <td data-label={headers.requests[1]}>{date(request.startDate)}</td>
                      <td data-label={headers.requests[2]}>{date(request.endDate)}</td>
                      <td data-label={headers.requests[3]}>{request.durationUnits} {request.unit === 'hours' ? tr('س', 'h') : tr('يوم', 'd')}</td>
                      <td data-label={headers.requests[4]}>{status}</td>
                      <td data-label={headers.requests[5]} className="pair whitespace-pre-line">{approvals || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>}
      </section>
    ))}
  </>;
}
