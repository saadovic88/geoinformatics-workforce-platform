import React, { useState, useMemo } from 'react';
import { useCompanyDate } from '../../hooks/useCompanyDate';
import { activityInPeriod, completedWorkHours, departmentWorkload, loggedHours, taskActivityDate } from '../../utils/taskAnalytics';
import { DEPARTMENT_IDS, departmentName, memberOf, taskDepartment } from '../../utils/departments';
import { isTaskArchived } from '../../utils/taskWorkflow';
import type { DepartmentId, Task } from '../../types';
import { Drilldown, Next } from '../dashboards/DashboardElements';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  TrendingUp,
  Clock,
  ChartBar,
  CheckCircle2,
  BarChart3,
  Building,
  Download,
  Layers,
  ChevronDown,
} from 'lucide-react';
import { exportToCSV } from '../../utils/exportUtils';

interface TaskPerformanceInsightsProps {
  embeddedInDashboard?: boolean;
  allowExport?: boolean;
  assistantDockRef?: React.Ref<HTMLDivElement>;
  onOpenDepartment?: (departmentId: DepartmentId) => void;
}

const FALLBACK_PROJECT_LABEL = 'Untitled project';

/**
 * Converts imported names, attachment paths, and long free-form titles into
 * a safe manager-facing project label. The original value is used only as an
 * internal aggregation key and is never rendered by these charts.
 */
const getProjectLabel = (value?: string) => {
  const source = value?.trim();
  if (!source) return FALLBACK_PROJECT_LABEL;

  const isPathOrAttachment = /^(?:attachment|file):\/\/|^[a-zA-Z]:[\\/]|[\\/](?:attachments?|uploads?|temp|tmp|users?|assets?)[\\/]/i.test(source);
  const candidate = isPathOrAttachment
    ? source.split(/[\\/]/).filter(Boolean).pop()?.replace(/\?.*$/, '') ?? ''
    : source;
  const withoutExtension = candidate.replace(/\.(?:pdf|docx?|xlsx?|csv|zip|rar|png|jpe?g|webp)$/i, '');
  const normalized = withoutExtension
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // UUIDs and bare attachment ids don't identify a project in a useful way.
  if (!normalized || /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(withoutExtension)) {
    return FALLBACK_PROJECT_LABEL;
  }

  return normalized;
};

function summarizeProjects(tasks: Task[], isRtl: boolean) {
  const groups = new Map<string, Task[]>();
  for (const task of tasks) {
    const key = task.projectName?.trim() || '';
    const group = groups.get(key);
    if (group) group.push(task);
    else groups.set(key, [task]);
  }
  return [...groups].map(([key, group]) => {
    const label = getProjectLabel(key);
    const total = group.length;
    const completed = group.filter(task => task.status === 'completed').length;
    return {
      key, total, completed,
      name: label === FALLBACK_PROJECT_LABEL && isRtl ? 'مشروع غير مسمى' : label,
      completion: Number((completed * 100 / total).toFixed(1)),
      hours: Number(group.reduce((sum, task) => sum + loggedHours(task), 0).toFixed(2)),
      average: completedWorkHours(group),
    };
  });
}

function DataBar({ percent, color }: { percent: number; color: string }) {
  return <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
    <span className={'block h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300 ' + color}
      style={{ width: Math.min(100, Math.max(0, percent)) + '%' }} />
  </span>;
}

export const TaskPerformanceInsights: React.FC<TaskPerformanceInsightsProps> = ({
  embeddedInDashboard = false,
  allowExport = true,
  assistantDockRef,
  onOpenDepartment,
}) => {
  const { tasks } = useData();
  const { users } = useAuth();
  const { t, isRtl } = useLanguage();
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const hourUnit = tr('س', 'h');
  const [requestedDepartment, setSelectedDeptFilter] = useState('all');
  const [timeframe, setTimeframe] = useState('all');
  const [showAllProjects, setShowAllProjects] = useState(false);
  const [metric, setMetric] = useState<'hours' | 'tasks' | null>(null);
  const today = useCompanyDate();

  // A shared assignee belongs to several teams, but a task has one reporting department.
  const attributedTasks = useMemo(() => tasks.filter(task => !isTaskArchived(task)).map(task => {
    const departmentId = taskDepartment(task, users);
    return task.departmentId === departmentId ? task : { ...task, departmentId };
  }), [tasks, users]);
  const departmentOptions = useMemo(() => {
    const attributed = new Set(attributedTasks.map(task => task.departmentId));
    return DEPARTMENT_IDS.filter(id => attributed.has(id) || users.some(user => user.status === 'active' && memberOf(user, id)));
  }, [attributedTasks, users]);
  const selectedDeptFilter = departmentOptions.find(id => id === requestedDepartment) ?? 'all';
  const years = useMemo(() => {
    const options = new Set([today.slice(0, 4)]);
    for (const task of attributedTasks) {
      const year = taskActivityDate(task)?.slice(0, 4);
      if (year) options.add(year);
    }
    return [...options].sort().reverse();
  }, [attributedTasks, today]);
  const filteredTasks = useMemo(() => attributedTasks.filter(task => activityInPeriod(task, selectedDeptFilter, timeframe)),
    [attributedTasks, selectedDeptFilter, timeframe]);
  const projects = useMemo(() => summarizeProjects(filteredTasks, isRtl), [filteredTasks, isRtl]);
  const { totalHours, rows } = useMemo(() => departmentWorkload(filteredTasks), [filteredTasks]);
  const byHours = metric ? metric === 'hours' : totalHours > 0;
  const departments = [...rows].sort((a, b) => byHours ? b.hours - a.hours : b.taskCount - a.taskCount);
  const total = filteredTasks.length;
  const completed = projects.reduce((sum, project) => sum + project.completed, 0);
  const average = useMemo(() => completedWorkHours(filteredTasks), [filteredTasks]);
  const reviewed = filteredTasks.filter(task => task.status === 'completed' && Number.isFinite(task.reviewScore) && task.reviewScore! >= 0 && task.reviewScore! <= 100);
  const score = reviewed.length ? Math.round(reviewed.reduce((sum, task) => sum + task.reviewScore!, 0) / reviewed.length) : null;
  const limitProjects = embeddedInDashboard && projects.length > 4;
  const visibleProjects = limitProjects && !showAllProjects ? projects.slice(0, 4) : projects;
  // Use the same hour scale for every row, even when the dashboard list is expanded.
  const maxHours = projects.reduce((max, { average }) => Math.max(max, average?.actualHours ?? 0, average?.estimatedHours ?? 0), 0);

  const updateFilter = (setFilter: (value: string) => void, value: string) => {
    setFilter(value);
    setShowAllProjects(false);
    setMetric(null);
  };

  const handleExportInsightsCSV = () => {
    const headers = isRtl
      ? ['المشروع', 'إجمالي المهام', 'المكتملة', 'المفتوحة', 'نسبة الإنجاز', 'الساعات المسجّلة', 'المهام المكتملة بساعات مسجّلة', 'متوسط التقدير (س)', 'متوسط الوقت المسجّل (س)', 'فرق المتوسط (س)']
      : ['Project', 'Total tasks', 'Completed', 'Open', 'Completion', 'Logged hours', 'Completed tasks with logs', 'Avg. estimate (h)', 'Avg. logged (h)', 'Avg. variance (h)'];
    const records = projects.map(project => [
      /^[=+@-]/.test(project.name) ? "'" + project.name : project.name,
      project.total, project.completed, project.total - project.completed, project.completion + '%',
      project.hours || '', project.average?.count ?? 0, project.average?.estimatedHours ?? '',
      project.average?.actualHours ?? '', project.average?.varianceHours ?? '',
    ]);
    // Include every filtered project and both measures, independent of display mode.
    const breakdown = [
      isRtl
        ? ['القسم', 'عدد المهام', 'نسبة المهام', 'الساعات المسجّلة', 'نسبة الساعات']
        : ['Department', 'Task count', 'Task share', 'Logged hours', 'Hour share'],
      ...departments.map(row => [
        departmentName(row.id, isRtl), row.taskCount, row.countPercent + '%', row.hours || '',
        totalHours > 0 ? row.percent + '%' : '',
      ]),
      [tr('الإجمالي', 'Total'), total, '100%', totalHours || '', totalHours > 0 ? '100%' : ''],
    ];
    const name = tr('تحليلات_أداء_المهام', 'Geoinformatics_Task_Performance_Insights');
    exportToCSV([name, today, selectedDeptFilter, timeframe].join('_'), headers, [...records, [], ...breakdown]);
  };

  const selectClass = 'min-h-10 min-w-0 max-w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';
  const panel = 'min-w-0 rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900';
  const title = 'flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white';
  const Title = embeddedInDashboard ? 'h2' : 'h1';
  return (
    <div className="@container min-w-0 space-y-4 tabular-nums" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 max-sm:w-full">
          <div className="min-w-0 flex-1 basis-48">
            <Title className={title + (embeddedInDashboard ? '' : ' text-2xl')}>
              <BarChart3 className="size-5 shrink-0 text-blue-600" aria-hidden />
              {tr('أداء المشاريع', 'Project performance')}
            </Title>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {tr('حسب آخر نشاط للمهمة، مع استبعاد المهام المؤرشفة والملغاة.', 'By latest task activity, excluding archived and cancelled tasks.')}
            </p>
          </div>
          {assistantDockRef && <div ref={assistantDockRef} className="executive-assistant-dock ms-auto" />}
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 max-sm:w-full">
          <select
            aria-label={tr('تصفية حسب القسم', 'Filter by department')}
            value={selectedDeptFilter}
            onChange={event => updateFilter(setSelectedDeptFilter, event.target.value)}
            className={selectClass + ' max-sm:basis-full'}
          >
            <option value="all">{tr('كل الأقسام', 'All departments')}</option>
            {departmentOptions.map(id => <option key={id} value={id}>{departmentName(id, isRtl)}</option>)}
          </select>
          <select value={timeframe} onChange={event => updateFilter(setTimeframe, event.target.value)}
            aria-label={tr('فترة نشاط المهام', 'Task activity period')}
            className={selectClass + ' max-sm:flex-1'}>
            <option value="all">{tr('كل الفترات', 'All periods')}</option>
            {years.map(year => <optgroup key={year} label={year}>
              <option value={year}>{year}</option>
              {[1, 2, 3, 4].map(q => <option key={q} value={year + '-Q' + q}>{year} · {tr('الربع ', 'Q')}{q}</option>)}
            </optgroup>)}
          </select>
          {allowExport && <button type="button" disabled={!total} onClick={handleExportInsightsCSV}
            className="flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
            <Download size={15} aria-hidden />{t('exportCsv')}
          </button>}
        </div>
      </div>

      {!total ? (
        <p role="status" className={panel + ' p-6 text-center text-sm text-slate-600'}>
          {tr('لا توجد مهام تطابق الاختيارات الحالية.', 'No tasks match these filters.')}
        </p>
      ) : <>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 dark:border-slate-700 dark:bg-slate-700 @[43rem]:grid-cols-4">
          {[
            {
              label: tr('نسبة الإنجاز', 'Completion'),
              value: Number((completed * 100 / total).toFixed(1)) + '%',
              unit: completed + tr(' من ', ' of ') + total,
              icon: CheckCircle2,
            },
            {
              label: tr('المهام المفتوحة', 'Open tasks'),
              value: total - completed,
              unit: '',
              icon: Layers,
            },
            {
              label: tr('متوسط المهمة المكتملة', 'Avg. per completed task'),
              value: average ? average.actualHours + ' ' + hourUnit : '—',
              unit: average ? average.count + tr(' من ', ' of ') + completed : tr('لا توجد ساعات مسجّلة', 'No time logged'),
              icon: Clock,
            },
            {
              label: tr('متوسط التقييم', 'Avg. review score'),
              value: score == null ? '—' : score + '%',
              unit: score == null ? tr('لا توجد تقييمات', 'No reviews') : reviewed.length + tr(' من ', ' of ') + completed,
              icon: TrendingUp,
            },
          ].map(({ label, value, unit, icon: Icon }) => (
            <div key={label} className="flex min-w-0 flex-col justify-between gap-2 bg-white p-3 dark:bg-slate-900 @[34rem]:p-4">
              <dt className="flex items-start gap-1.5 text-[13px] font-semibold text-slate-600">
                <Icon size={16} aria-hidden className="mt-0.5 shrink-0 text-blue-600" />{label}
              </dt>
              <dd className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <bdi dir="ltr" className="text-2xl font-bold text-slate-900 [overflow-wrap:anywhere] dark:text-white">{value}</bdi>
                {unit && <span className="text-xs text-slate-600">{unit}</span>}
              </dd>
            </div>
          ))}
        </dl>
        <div className="grid min-w-0 items-start gap-4 @[56rem]:grid-cols-[minmax(0,1fr)_minmax(19rem,34%)]">
          <section className={panel + ' @container'}>
            <header className="border-b border-slate-100 px-4 py-4 dark:border-slate-700 sm:px-5">
              <h3 className={title + ' flex-wrap'}>
                <Building size={18} aria-hidden className="shrink-0 text-blue-600" />
                {tr('تقدّم المشاريع', 'Project progress')}
                <span className="ms-auto text-xs font-semibold text-slate-600">{tr('عدد المشاريع', 'Projects')} · {projects.length}</span>
              </h3>
              {average && <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                {tr('متوسط الساعات لكل مهمة مكتملة لها وقت مسجّل.', 'Average hours per completed task with logged time.')}
              </p>}
            </header>
            <ul className="divide-y divide-slate-100 dark:divide-slate-700">
              {visibleProjects.map(project => {
                const time = project.average;
                const variance = time?.varianceHours;
                return (
                  <li key={project.key} className={'grid min-w-0 items-center gap-3 p-4 sm:px-5 ' +
                    (average ? '@[38rem]:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] @[38rem]:gap-6' : '')}>
                    <div className="min-w-0">
                      <div className="flex items-start justify-between gap-2 text-sm font-semibold text-slate-900">
                        <bdi className="min-w-0 [overflow-wrap:anywhere]">{project.name}</bdi>
                        <bdi dir="ltr" className={'shrink-0 font-bold ' + (project.completed > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-600')}>{project.completion}%</bdi>
                      </div>
                      <div className="my-2"><DataBar percent={project.completion} color="bg-emerald-600 dark:bg-emerald-400" /></div>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span>{tr('المكتملة', 'Completed')} <bdi dir="ltr" className="font-semibold text-slate-800">{project.completed} / {project.total}</bdi></span>
                        {!!project.hours && <span>{tr('إجمالي المسجّل', 'Total logged')} <bdi className="font-semibold text-slate-800">{project.hours} {hourUnit}</bdi></span>}
                      </div>
                    </div>
                    {time ? <dl className="min-w-0 space-y-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800">
                      {[
                        { label: tr('المسجّل', 'Logged'), value: time.actualHours, color: 'bg-blue-600 dark:bg-blue-300' },
                        { label: tr('المقدّر', 'Estimated'), value: time.estimatedHours, color: 'bg-slate-400 dark:bg-slate-400' },
                      ].map(({ label, value, color }) => (
                        <div key={label} className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-1">
                          <dt className="text-slate-600">{label}</dt>
                          <dd className="grid grid-cols-[minmax(0,1fr)_minmax(4rem,auto)] items-center gap-2 text-end font-semibold text-slate-800">
                            <DataBar percent={value == null || !maxHours ? 0 : value * 100 / maxHours} color={color} />
                            <bdi>{value == null ? '—' : value + ' ' + hourUnit}</bdi>
                          </dd>
                        </div>
                      ))}
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-slate-200 pt-2 dark:border-slate-700">
                          <dt className="text-slate-600">{tr('مهام بساعات مسجّلة', 'Tasks with logs')} <bdi dir="ltr">{time.count} / {project.completed}</bdi></dt>
                        <dd className={variance == null ? 'text-slate-600' : variance > 0 ? 'font-semibold text-amber-700' : 'font-semibold text-emerald-700'}>
                          {variance == null ? tr('تقدير غير مكتمل', 'Missing estimate') : !variance ? tr('مطابق للتقدير', 'On estimate') :
                            <>{Math.abs(variance)} {hourUnit} {variance < 0 ? tr('أقل من التقدير', 'under estimate') : tr('فوق التقدير', 'over estimate')}</>}
                        </dd>
                      </div>
                    </dl> : average && <p className="text-xs text-slate-600">
                      {project.completed ? tr('لم يُسجّل وقت للمهام المكتملة.', 'No time logged on completed tasks.') : tr('لم تكتمل أي مهمة بعد.', 'No completed tasks yet.')}
                    </p>}
                  </li>
                );
              })}
            </ul>
            {limitProjects && <div className="border-t border-slate-100 p-1.5 dark:border-slate-700">
              <button type="button" aria-expanded={showAllProjects} onClick={() => setShowAllProjects(value => !value)}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-900">
                {showAllProjects ? tr('عرض أقل', 'Show fewer') : tr('عرض كل المشاريع', 'Show all projects')}
                <ChevronDown className={showAllProjects ? 'rotate-180' : ''} size={16} aria-hidden />
              </button>
            </div>}
          </section>

          <section className={panel + ' p-4 sm:p-5'}>
            <h3 className={title}>
              <ChartBar size={18} aria-hidden className="shrink-0 text-blue-600" />
              {tr('توزيع العمل حسب القسم', 'Work by department')}
            </h3>
            <div role="group" aria-label={tr('مقياس توزيع العمل', 'Workload measure')}
              className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(['tasks', 'hours'] as const).map(key => {
                const active = byHours === (key === 'hours');
                return <button type="button" key={key} aria-pressed={active} onClick={() => setMetric(key)}
                  className={'min-h-9 rounded-lg px-1 text-xs font-semibold ' + (active ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700')}>
                  {key === 'hours' ? tr('الساعات المسجّلة', 'Logged hours') : tr('عدد المهام', 'Task count')}
                </button>;
              })}
            </div>
            <div aria-live="polite" className="mt-4">
              {byHours && !totalHours ? <p className="text-sm leading-relaxed text-slate-600">
                {tr('لا توجد ساعات مسجّلة لهذه المهام. اختر عدد المهام لعرض التوزيع.', 'No hours logged for these tasks. Choose Task count to view the distribution.')}
              </p> : <>
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-700">
                  <span className="text-sm font-medium text-slate-600">{byHours ? tr('إجمالي الساعات', 'Total hours') : tr('إجمالي المهام', 'Total tasks')}</span>
                  <bdi className="text-xl font-bold text-slate-900">{byHours ? totalHours : total}</bdi>
                </div>
                <ul className="space-y-4">
                  {departments.map(dept => {
                    const value = byHours ? dept.hours : dept.taskCount;
                    const percent = byHours ? dept.percent : dept.countPercent;
                    return <li key={dept.id}>
                      <Drilldown onOpen={onOpenDepartment && (() => onOpenDepartment(dept.id))}
                        className={onOpenDepartment ? 'group block min-h-11 w-full rounded-lg py-1 text-start' : ''}>
                        <span className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-[13px]">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                            {departmentName(dept.id, isRtl)}{onOpenDepartment && <Next />}
                          </span>
                          <span className="flex items-baseline gap-2 text-xs text-slate-600">
                            {byHours && !value
                              ? tr('غير مسجّل', 'Unlogged')
                              : <span><bdi dir="ltr">{value} / {byHours ? totalHours : total}</bdi>{byHours && ' ' + hourUnit}</span>}
                            <bdi dir="ltr" className="min-w-10 text-end font-bold text-blue-700">{percent}%</bdi>
                          </span>
                        </span>
                        <DataBar percent={percent} color="bg-blue-600 dark:bg-blue-300" />
                      </Drilldown>
                    </li>;
                  })}
                </ul>
              </>}
            </div>
          </section>
        </div>
      </>}
    </div>
  );
};
