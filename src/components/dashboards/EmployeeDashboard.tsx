import { isOpenTask } from '../../utils/taskWorkflow';
import { canAssignTeamTask } from '../../utils/leadershipTaskAssignment';
import React, { useMemo, useState } from 'react';
import { ArrowUpRight, CalendarDays, CheckSquare, FileText, Plus, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { DailyAttendanceCard } from '../attendance/DailyAttendanceCard';
import type { AttendanceRecord } from '../../types';
import type { accountNavigation } from '../../utils/accountNavigation';
import { companyDate } from '../../utils/companyDate';

interface EmployeeDashboardProps {
  pages: ReturnType<typeof accountNavigation>;
  onNavigate: (page: 'tasks_my' | 'kpi_my' | 'attendance_my') => void;
  onOpenKpi: (id: string) => void;
  onOpenCheckOutModal: () => void;
  onRequestLeave: () => void;
  onCreateTask: () => void;
  onOpenTasks: () => void;
  onOpenTask: (id: string) => void;
}

export const EmployeeDashboard: React.FC<EmployeeDashboardProps> = ({ pages, onNavigate, onOpenCheckOutModal, onRequestLeave, onCreateTask, onOpenTasks, onOpenTask, onOpenKpi }) => {
  const { currentUser, users } = useAuth();
  const { todayAttendance, tasks, kpiRecords } = useData();
  const { isRtl } = useLanguage();
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const activeTasks = useMemo(() => tasks.filter((task) => task.assigneeIds.includes(currentUser.id) && isOpenTask(task)).slice().sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '')), [tasks, currentUser.id]);
  const latestKpi = useMemo(() => kpiRecords
    .filter(record => record.employeeId === currentUser.id && record.status === 'published')
    .sort((a, b) => b.year - a.year || b.month - a.month || (b.publishedAt || '').localeCompare(a.publishedAt || ''))[0],
  [kpiRecords, currentUser.id]);
  const today = companyDate();
  const canCreateTask = pages.tasks_my && pages.tasks_kanban && users.some(user => canAssignTeamTask(currentUser, user));
  const showOverview = pages.tasks_my || pages.kpi_my;
  const showDailyNote = pages.attendance_my && todayAttendance?.employeeId === currentUser.id && todayAttendance.date === today;
  const dueSoon = activeTasks.filter((task) => task.dueDate && task.dueDate >= today).length;
  const overdue = activeTasks.filter((task) => task.dueDate && task.dueDate < today).length;
  const formattedDate = new Intl.DateTimeFormat(isRtl ? 'ar-EG' : 'en-GB', { dateStyle: 'full', timeZone: 'Africa/Cairo' }).format(new Date());
  return <div className="space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
    <section className="border-b border-slate-200 pb-6 dark:border-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-5">
        <div><p className="text-xs font-medium text-slate-500 dark:text-slate-400">{formattedDate}</p><h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">{tr('مرحبًا،', 'Hello,')} {isRtl ? currentUser.nameAr : currentUser.nameEn}</h1><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{isRtl ? currentUser.jobTitleAr : currentUser.jobTitleEn}<span className="mx-2 text-slate-300 dark:text-slate-600">/</span><span className="font-mono text-xs">{currentUser.employeeCode}</span></p></div>
        {(pages.leaves_requests || canCreateTask) && <div className="flex flex-wrap gap-2">
          {pages.leaves_requests && <button type="button" onClick={onRequestLeave} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"><Send className="h-4 w-4" />{tr('طلب إجازة', 'Request vacation')}</button>}
          {canCreateTask && <button type="button" onClick={onCreateTask} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-bold text-white transition-colors hover:bg-blue-700"><Plus className="h-4 w-4" />{tr('مهمة جديدة', 'New task')}</button>}
        </div>}
      </div>
    </section>

    {(pages.attendance_my || showOverview) && <div className={`grid items-stretch gap-5 ${pages.attendance_my && showOverview ? 'lg:grid-cols-[minmax(300px,0.9fr)_minmax(0,1.1fr)]' : ''}`}>
      {pages.attendance_my && <DailyAttendanceCard onOpenCheckOutModal={onOpenCheckOutModal} onOpenAttendance={() => onNavigate('attendance_my')} />}
      {showOverview && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold text-blue-700 dark:text-blue-300">{tr('متابعة العمل', 'WORK OVERVIEW')}</p><h2 className="mt-1 text-base font-bold text-slate-900 dark:text-white">{tr('نظرة على يومك', 'Your day at a glance')}</h2></div><CalendarDays className="h-5 w-5 text-slate-400" /></div>
        <div className={`mt-5 grid gap-3 ${pages.tasks_my && pages.kpi_my ? 'min-[380px]:grid-cols-2' : ''}`}>
          {pages.tasks_my && <button type="button" onClick={onOpenTasks} className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-start transition hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800"><span className="text-xs text-slate-500 dark:text-slate-300">{tr('مهامي المفتوحة', 'Open tasks')}</span><span className="mt-2 block text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{activeTasks.length}</span><span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-300">{tr('عرض المهام', 'View tasks')} <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" /></span></button>}
          {pages.kpi_my && <button type="button" onClick={() => latestKpi ? onOpenKpi(latestKpi.id) : onNavigate('kpi_my')} className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-start transition hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800"><span className="text-xs text-slate-500 dark:text-slate-300">{tr('آخر تقييم منشور', 'Latest published KPI')}</span><span className="mt-2 block text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{latestKpi ? `${latestKpi.totalScore}%` : '—'}</span><span className="mt-2 block text-xs text-slate-500 dark:text-slate-300">{latestKpi ? `${latestKpi.month}/${latestKpi.year}` : tr('لا يوجد تقييم منشور', 'No published evaluation')} <ArrowUpRight aria-hidden="true" className="inline h-3.5 w-3.5 rtl:-scale-x-100" /></span></button>}
        </div>
        {pages.tasks_my && <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-300"><span>{tr('مهام بمواعيد قادمة', 'Upcoming tasks')}: <b>{dueSoon}</b></span><span>{tr('متأخرة', 'Overdue')}: <b className={overdue ? 'text-rose-600' : ''}>{overdue}</b></span></div>}
      </section>}
    </div>}

    {(pages.tasks_my || showDailyNote) && <div className={`grid items-start gap-5 ${pages.tasks_my && showDailyNote ? 'lg:grid-cols-2' : ''}`}>
      {pages.tasks_my && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-700"><h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"><CheckSquare className="h-4 w-4 text-blue-600" />{tr('مهامي الجارية', 'My active tasks')}</h2><button type="button" onClick={() => onNavigate('tasks_my')} className="text-xs font-semibold text-blue-700 dark:text-blue-300">{tr('عرض الكل', 'View all')}</button></div>
        {activeTasks.length === 0 ? <p className="py-9 text-center text-sm text-slate-500">{tr('لا توجد مهام جارية حاليًا.', 'No active tasks right now.')}</p> : <ul className="divide-y divide-slate-100 dark:divide-slate-700">{activeTasks.slice(0, 4).map((task) => <li key={task.id}><button type="button" onClick={() => onOpenTask(task.id)} className="flex w-full items-center justify-between gap-3 rounded-lg py-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800"><span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{task.title}</span><span className="mt-1 block truncate text-xs text-slate-500">{task.projectName || tr('أعمال عامة', 'General work')} · {tr('التسليم', 'Due')}: {task.dueDate || '—'}</span></span><span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">{task.progressPercent}%</span></button></li>)}</ul>}
      </section>}
      {showDailyNote && <DailyNote key={todayAttendance.id} record={todayAttendance} />}
    </div>}
  </div>;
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

  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
    <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"><FileText className="h-4 w-4 text-blue-600" />{tr('ملاحظتي لليوم', 'My daily note')}</h2>
    <p className="mt-1 text-xs text-slate-500">{tr('أضف أي تفاصيل ترغب في ظهورها في تقرير اليوم.', 'Add details to your daily report.')}</p>
    <label htmlFor="daily-note" className="sr-only">{tr('ملاحظتي لليوم', 'My daily note')}</label>
    <textarea id="daily-note" maxLength={2000} value={dailyNote ?? record.employeeNote ?? ''} onChange={(event) => { setDailyNote(event.target.value); setNoteMessage(''); }} className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white" rows={3} />
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button type="button" disabled={savingNote} onClick={() => void submitNote()} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60">{savingNote ? tr('جارٍ الحفظ…', 'Saving…') : tr('حفظ الملاحظة', 'Save note')}</button>
      {noteMessage && <span role="status" className="text-xs text-slate-600 dark:text-slate-300">{noteMessage}</span>}
    </div>
  </section>;
}
