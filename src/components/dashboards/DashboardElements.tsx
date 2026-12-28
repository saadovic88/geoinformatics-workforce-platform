import React, { useState } from 'react';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, ListChecks, RefreshCw } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import type { Task } from '../../types';
import { COMPANY_TIME_ZONE } from '../../utils/companyDate';
import { isOpenTask, TASK_STAGE_META } from '../../utils/taskWorkflow';
import './dashboard.css';

export const panel = 'min-w-0 rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900';
export const panelHeader = 'flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-700 sm:px-5';
export const panelTitle = 'flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white';
export const row = 'group flex min-h-14 w-full items-center gap-2 rounded-lg p-2 text-start sm:gap-3';
export const link = 'inline-flex min-h-10 items-center gap-1 rounded-md px-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:text-blue-200 dark:hover:bg-blue-900';

export function DashboardDate({ date }: { date: string }) {
  const { isRtl } = useLanguage();
  const format = new Intl.DateTimeFormat(isRtl ? 'ar-EG' : 'en-GB', { dateStyle: 'full', timeZone: COMPANY_TIME_ZONE });
  return (
    <time dateTime={date} className="mt-1.5 flex items-center gap-2 text-sm font-medium text-slate-600">
      <CalendarDays size={15} aria-hidden />{format.format(new Date(date))}
    </time>
  );
}

// Do not show zero attendance, empty tasks or an active check-in button before the first successful read.
export function DashboardLoading() {
  const { isSyncing, refreshCompanyData } = useData();
  const { isRtl } = useLanguage();
  const [initial, setInitial] = useState(true);
  React.useEffect(() => { setInitial(false); }, []);
  const loading = initial || isSyncing;
  return (
    <section className={panel + ' p-5'}>
      <h1 className={panelTitle} aria-live="polite">
        {loading && <RefreshCw size={18} aria-hidden className="text-blue-600 motion-safe:animate-spin" />}
        {loading
          ? (isRtl ? 'جارٍ تحميل البيانات…' : 'Loading records…')
          : (isRtl ? 'تعذّر تحميل البيانات' : 'Could not load records')}
      </h1>
      {loading ? <div className="mt-5 grid grid-cols-3 gap-3 motion-safe:animate-pulse" aria-hidden>
        <div className="col-span-3 h-16 rounded-lg bg-slate-100" />
        {[1, 2, 3].map(i => <div key={i} className="h-28 rounded-lg bg-slate-100" />)}
      </div> : <button type="button" onClick={() => void refreshCompanyData()} className={link + ' mt-3'}>
        <RefreshCw size={15} />{isRtl ? 'إعادة المحاولة' : 'Try again'}
      </button>}
    </section>
  );
}

// The monitoring view shares the same figures, without controls for restricted pages.
export function Drilldown({ onOpen, className, children }: React.PropsWithChildren<{ onOpen?: () => void; className: string }>) {
  if (!onOpen) return <div className={className}>{children}</div>;
  return (
    <button type="button" onClick={onOpen}
      className={className + ' cursor-pointer hover:bg-blue-50 focus-visible:bg-blue-50 dark:hover:bg-blue-900/60 dark:focus-visible:bg-blue-900/60'}>
      {children}
    </button>
  );
}

export function Next() {
  return <ChevronRight size={16} aria-hidden className="shrink-0 text-slate-500 group-hover:text-blue-700 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 rtl:rotate-180 rtl:motion-safe:group-hover:-translate-x-0.5 dark:text-slate-400 dark:group-hover:text-blue-200" />;
}

type TaskAgendaProps = {
  tasks: Task[];
  today: string;
  onViewAll?: () => void;
  onOpenTask?: (id: string) => void;
  onViewOpen?: () => void;
};

const PAGE_SIZE = 5;

export function TaskAgenda({ tasks, today, onViewAll, onOpenTask, onViewOpen }: TaskAgendaProps) {
  const { isRtl } = useLanguage();
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const [filter, setFilter] = useState<'default' | 'today' | 'overdue'>('default');
  const [page, setPage] = useState(0);
  const due = tasks.filter(task => isOpenTask(task) && task.dueDate === today);
  const overdue = tasks.filter(task => isOpenTask(task) && task.dueDate && task.dueDate < today);
  const visible = filter === 'today' ? due : filter === 'overdue' ? overdue : tasks;
  const lastPage = Math.max(0, Math.ceil(visible.length / PAGE_SIZE) - 1);
  const currentPage = Math.min(page, lastPage);
  const start = currentPage * PAGE_SIZE;
  const options = [
    { id: 'default', name: onViewOpen ? tr('الكل', 'All') : tr('الأحدث', 'Recent'), count: tasks.length },
    { id: 'today', name: tr('تسليم اليوم', 'Due today'), count: due.length },
    { id: 'overdue', name: tr('متأخرة', 'Overdue'), count: overdue.length },
  ] as const;
  return (
    <section className={panel + ' @container'}>
      <div className={panelHeader}>
        <h2 className={panelTitle}>
          <ListChecks size={19} className="text-blue-600" />
          {onViewOpen ? <button type="button" onClick={onViewOpen} className="group flex min-h-10 items-center gap-1 rounded hover:text-blue-700">
            {tr('مهامي المفتوحة', 'Open tasks')}<Next />
          </button> : tr('مهام الفريق', 'Team tasks')}
        </h2>
        {onViewAll && <button type="button" className={link} onClick={onViewAll}>
          {tr('كل المهام', 'All tasks')}<ArrowRight size={15} className="rtl:rotate-180" />
        </button>}
      </div>
      {tasks.length > 0 ? <>
        <div role="group" aria-label={tr('عرض المهام حسب الموعد', 'Filter by deadline')} className="flex flex-wrap items-center gap-1 px-2 pt-2 @[26rem]:gap-2 @[26rem]:px-4 @[26rem]:pt-3">
          {options.map(option => <button type="button" key={option.id} aria-pressed={filter === option.id} onClick={() => { setFilter(option.id); setPage(0); }}
            className={'flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-semibold @[26rem]:gap-2 @[26rem]:px-3 ' +
              (filter === option.id ? 'bg-blue-50 text-blue-800 dark:bg-blue-900 dark:text-blue-100' : 'text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800')}>
            {option.name}
            <b className={option.id === 'overdue' && option.count ? 'text-rose-700 tabular-nums dark:text-rose-300' : 'tabular-nums'}>{option.count}</b>
          </button>)}
        </div>
        <div className="p-2 @[26rem]:p-3">
          {!visible.length && <p role="status" className="py-7 text-center text-sm text-slate-600">
            {filter === 'today' ? tr('لا توجد مهام مستحقة اليوم', 'Nothing due today') : tr('لا توجد مهام متأخرة', 'Nothing overdue')}
          </p>}
          {visible.slice(start, start + PAGE_SIZE).map(task => {
            const late = isOpenTask(task) && task.dueDate && task.dueDate < today;
            const progress = Number.isFinite(task.progressPercent) ? task.progressPercent : null;
            return <Drilldown key={task.id} onOpen={onOpenTask && (() => onOpenTask(task.id))} className={row + ' py-3'}>
              <span className="min-w-0 flex-1">
                <bdi className="line-clamp-2 text-sm font-semibold break-words text-slate-900 @[26rem]:line-clamp-1" title={task.title}>{task.title}</bdi>
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                  {task.projectName && <bdi className="max-w-full truncate">{task.projectName}</bdi>}
                  {task.dueDate && <span className={'inline-flex items-center gap-1 ' + (late ? 'font-semibold text-rose-700 dark:text-rose-300' : '')}>
                    <CalendarDays size={13} />{late ? tr('متأخرة', 'Overdue') : tr('التسليم', 'Due')} <time dir="ltr" dateTime={task.dueDate}>{task.dueDate}</time>
                  </span>}
                </span>
              </span>
              <span className="w-20 text-end text-xs text-slate-600 @[26rem]:w-28">
                <span>{TASK_STAGE_META[task.status]?.[isRtl ? 'ar' : 'en'] ?? task.status}</span>
                {progress !== null && <span className="mt-1.5 flex items-center gap-2">
                  <span className="h-1 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                    <span className={'block h-full rounded-full ' + (task.status === 'completed' ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-blue-500 dark:bg-blue-300')}
                      style={{ width: Math.max(0, Math.min(100, progress)) + '%' }} />
                  </span>
                  <b dir="ltr" className="text-blue-700 tabular-nums">{progress}%</b>
                </span>}
              </span>
              {onOpenTask && <Next />}
            </Drilldown>;
          })}
        </div>
        {lastPage > 0 && <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-1 dark:border-slate-700">
          <span className="text-xs text-slate-600 tabular-nums" aria-live="polite">
            <bdi dir="ltr">{start + 1}–{Math.min(start + PAGE_SIZE, visible.length)}</bdi> {tr('من', 'of')} {visible.length}
          </span>
          <div className="flex gap-1">
            <button type="button" disabled={!currentPage} aria-label={tr('المهام السابقة', 'Previous tasks')}
              onClick={() => setPage(currentPage - 1)} className={link + ' min-w-10 justify-center disabled:opacity-40'}>
              <ChevronLeft size={17} className="rtl:rotate-180" />
            </button>
            <button type="button" disabled={currentPage === lastPage} aria-label={tr('المهام التالية', 'Next tasks')}
              onClick={() => setPage(currentPage + 1)} className={link + ' min-w-10 justify-center disabled:opacity-40'}>
              <ChevronRight size={17} className="rtl:rotate-180" />
            </button>
          </div>
        </div>}
      </> : <p className="px-4 py-8 text-center text-sm text-slate-600">
        {onViewOpen ? tr('لا توجد مهام مفتوحة حاليًا', 'No open tasks right now') : tr('لا توجد مهام حاليًا', 'No recent tasks')}
      </p>}
    </section>
  );
}
