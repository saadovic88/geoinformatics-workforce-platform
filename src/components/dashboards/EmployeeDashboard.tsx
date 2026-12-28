import { isOpenTask } from '../../utils/taskWorkflow';
import { canAssignTeamTask } from '../../utils/leadershipTaskAssignment';
import React, { useMemo, useState } from 'react';
import { ChartNoAxesColumn, FileText, Plus, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { DailyAttendanceCard } from '../attendance/DailyAttendanceCard';
import type { AttendanceRecord } from '../../types';
import type { accountNavigation } from '../../utils/accountNavigation';
import { companyDate, COMPANY_TIME_ZONE } from '../../utils/companyDate';
import { useCompanyDate } from '../../hooks/useCompanyDate';
import { DashboardDate, DashboardLoading, Next, TaskAgenda, panel, panelTitle } from './DashboardElements';
import { latestPublished } from '../../utils/kpiSummary';

interface EmployeeDashboardProps {
  assistantDockRef: React.Ref<HTMLDivElement>;
  pages: ReturnType<typeof accountNavigation>;
  onNavigate: (page: 'tasks_my' | 'kpi_my' | 'attendance_my') => void;
  onOpenKpi: (id: string) => void;
  onOpenCheckOutModal: () => void;
  onRequestLeave: () => void;
  onCreateTask: () => void;
  onOpenTasks: () => void;
  onOpenTask: (id: string) => void;
}

export const EmployeeDashboard: React.FC<EmployeeDashboardProps> = ({ assistantDockRef, pages, onNavigate, onOpenCheckOutModal, onRequestLeave, onCreateTask, onOpenTasks, onOpenTask, onOpenKpi }) => {
  const { currentUser, users } = useAuth();
  const { todayAttendance, tasks, kpiRecords, dataReady } = useData();
  const { isRtl } = useLanguage();
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const today = useCompanyDate();
  const activeTasks = useMemo(() => tasks
    .filter(task => task.assigneeIds.includes(currentUser.id) && isOpenTask(task))
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999')),
  [tasks, currentUser.id]);
  const latestKpi = useMemo(() => latestPublished(kpiRecords.filter(record => record.employeeId === currentUser.id)).get(currentUser.id),
    [kpiRecords, currentUser.id]);
  if (!dataReady) return <DashboardLoading />;

  const canCreateTask = pages.tasks_my && pages.tasks_kanban && users.some(user => canAssignTeamTask(currentUser, user));
  const showDailyNote = pages.attendance_my && todayAttendance?.employeeId === currentUser.id && todayAttendance.date === today;
  const hasSidePanel = pages.kpi_my || showDailyNote;
  const kpiPeriod = latestKpi && new Intl.DateTimeFormat(tr('ar-EG', 'en-GB'), {
    year: 'numeric', month: 'long', timeZone: COMPANY_TIME_ZONE,
  }).format(Date.UTC(latestKpi.year, latestKpi.month - 1, 1));
  const scores = latestKpi && [
    { label: tr('الحضور', 'Attendance'), value: latestKpi.attendance, weight: 20 },
    { label: tr('إنجاز المهام', 'Task delivery'), value: latestKpi.work, weight: 40 },
    { label: tr('السلوك المهني', 'Conduct'), value: latestKpi.behavior, weight: 20 },
    { label: tr('التطوير الذاتي', 'Development'), value: latestKpi.selfDev, weight: 20 },
  ];
  const note = showDailyNote && <DailyNote key={todayAttendance.id} record={todayAttendance} />;
  // Keep the note mounted in one column, even when a refresh changes the task list or publishes a review.
  const noteBelowTasks = pages.tasks_my && pages.kpi_my;

  return (
    <div className="@container space-y-4 sm:space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="mb-1 flex flex-wrap items-center gap-x-2 text-xs font-semibold text-blue-700">
            {tr(currentUser.jobTitleAr, currentUser.jobTitleEn)}
            <span className="border-s border-slate-300 ps-2 font-mono text-slate-600"><bdi dir="ltr">{currentUser.employeeCode}</bdi></span>
          </p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            {tr('مرحبًا،', 'Hello,')} <bdi>{tr(currentUser.nameAr, currentUser.nameEn)}</bdi>
          </h1>
          <DashboardDate date={today} />
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2 max-sm:w-full">
          {pages.leaves_requests && <button type="button" onClick={onRequestLeave} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
            <Send size={16} />{tr('طلب إجازة', 'Request vacation')}
          </button>}
          {canCreateTask && <button type="button" onClick={onCreateTask} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:hover:bg-blue-900">
            <Plus size={16} />{tr('مهمة جديدة', 'New task')}
          </button>}
          <div ref={assistantDockRef} className="executive-assistant-dock ms-auto" />
        </div>
      </header>

      {pages.attendance_my && <DailyAttendanceCard onOpenCheckOutModal={onOpenCheckOutModal} onOpenAttendance={() => onNavigate('attendance_my')} />}

      {(pages.tasks_my || hasSidePanel) && <div className={'grid items-start gap-4 sm:gap-5 ' +
        (pages.tasks_my && hasSidePanel ? '@[46rem]:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]' : '')}>
        {pages.tasks_my && <div className="min-w-0 space-y-4 sm:space-y-5">
          <TaskAgenda key={currentUser.id} tasks={activeTasks} today={today}
            onViewAll={() => onNavigate('tasks_my')} onViewOpen={onOpenTasks} onOpenTask={onOpenTask} />
          {noteBelowTasks && note}
        </div>}

        {hasSidePanel && <div className="min-w-0 space-y-4 sm:space-y-5">
          {pages.kpi_my && <section className={panel}>
            <button type="button" onClick={() => latestKpi ? onOpenKpi(latestKpi.id) : onNavigate('kpi_my')}
              className="group block w-full rounded-2xl p-4 text-start hover:bg-blue-50 dark:hover:bg-blue-900/60 sm:p-5">
              <span className="flex flex-wrap items-center gap-3">
                <span className="flex-1">
                  <span className={panelTitle}><ChartNoAxesColumn size={19} className="shrink-0 text-blue-600" />{tr('آخر تقييم منشور', 'Latest published KPI')}</span>
                  <span className="mt-2 block text-sm text-slate-600">{kpiPeriod || tr('لا يوجد تقييم منشور', 'No published evaluation')}</span>
                </span>
                {latestKpi && <bdi dir="ltr" className="text-2xl font-bold text-blue-700 tabular-nums">{latestKpi.totalScore}%</bdi>}
                <Next />
              </span>
              {scores && <span className="mt-4 grid gap-4 border-t border-slate-100 pt-4 dark:border-slate-700">
                {scores.map(({ label, value, weight }) => <span key={label}>
                  <span className="flex items-center justify-between gap-2 text-[13px] font-semibold text-slate-700">
                    {label}<bdi dir="ltr" className="tabular-nums">{value} / {weight}</bdi>
                  </span>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                    <span className="dashboard-share block h-full rounded-full bg-blue-500 dark:bg-blue-300" style={{ width: value / weight * 100 + '%' }} />
                  </span>
                </span>)}
              </span>}
            </button>
          </section>}
          {!noteBelowTasks && note}
        </div>}
      </div>}
    </div>
  );
};

// Keep drafts scoped to one employee's attendance record, including across midnight.
function DailyNote({ record }: { record: AttendanceRecord }) {
  const { saveDailyNote } = useData();
  const { isRtl } = useLanguage();
  const [dailyNote, setDailyNote] = useState<string | null>(null);
  const [noteMessage, setNoteMessage] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const submitNote = async () => {
    if (savingNote) return;
    if (record.date !== companyDate()) {
      setNoteMessage(tr('انتهى يوم العمل. انسخ ملاحظتك قبل تحديث الصفحة.', 'The date has changed. Copy your note before refreshing.'));
      return;
    }
    setSavingNote(true); setNoteMessage('');
    try {
      const result = await saveDailyNote(dailyNote ?? record.employeeNote ?? '');
      setNoteMessage(result.ok ? tr('تم حفظ الملاحظة', 'Note saved') : tr('تعذر حفظ الملاحظة، حاول مرة أخرى.', 'Could not save the note. Try again.'));
    } catch { setNoteMessage(tr('تعذر حفظ الملاحظة، حاول مرة أخرى.', 'Could not save the note. Try again.')); }
    finally { setSavingNote(false); }
  };

  return <section className={panel + ' p-4 sm:p-5'}>
    <h2 className={panelTitle}><FileText size={18} className="text-blue-600" />{tr('ملاحظتي لليوم', 'My daily note')}</h2>
    <p className="mt-1 text-xs text-slate-500">{tr('أضف أي تفاصيل ترغب في ظهورها في تقرير اليوم.', 'Add details to your daily report.')}</p>
    <label htmlFor="daily-note" className="sr-only">{tr('ملاحظتي لليوم', 'My daily note')}</label>
    <textarea id="daily-note" readOnly={savingNote} maxLength={2000} value={dailyNote ?? record.employeeNote ?? ''} onChange={(event) => { setDailyNote(event.target.value); setNoteMessage(''); }} className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white" rows={3} />
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button type="button" disabled={savingNote} onClick={() => void submitNote()} className="min-h-11 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">{savingNote ? tr('جارٍ الحفظ…', 'Saving…') : tr('حفظ الملاحظة', 'Save note')}</button>
      {noteMessage && <span role="status" className="text-xs text-slate-600 dark:text-slate-300">{noteMessage}</span>}
    </div>
  </section>;
}
