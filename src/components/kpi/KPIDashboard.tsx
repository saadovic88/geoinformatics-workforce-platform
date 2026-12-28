import { useCompanyDate } from '../../hooks/useCompanyDate';
import { publishedMonthlyScores, meanScore } from '../../utils/kpiSummary';
import { staffActorName } from '../../utils/employeeEligibility';
import { toCompanyCalendarDate } from '../../utils/taskWorkflow';
import React, { useMemo, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { MonthlyKPIRecord } from '../../types';
import {
  Award,
  TrendingUp,
  Clock,
  CheckSquare,
  HeartHandshake,
  GraduationCap,
  Download,
  Filter,
  UserCheck,
  ChevronRight,
  ShieldCheck,
  FileSpreadsheet,
  Database,
  FileDown,
} from 'lucide-react';
import { exportToCSV, triggerPrintReport } from '../../utils/exportUtils';
import { DepartmentKPITrendsVisualizer } from './DepartmentKPITrendsVisualizer';
import { UserAvatar } from '../common/UserAvatar';
import { QuarterlyReviewExportModal } from './QuarterlyReviewExportModal';
import { QuarterlyRawDataExportModal } from './QuarterlyRawDataExportModal';
import { QuarterlyTeamTrendChart } from './QuarterlyTeamTrendChart';
import { hasPersonalKpi } from '../../utils/accountNavigation';
import { departmentNames } from '../../utils/departments';

interface KPIDashboardProps {
  initialMode?: 'my' | 'team' | 'reports';
  initialRecordId?: string;
}

export const KPIDashboard: React.FC<KPIDashboardProps> = ({ initialMode = 'my', initialRecordId }) => {
  const { currentUser, users, isFullAccessUser } = useAuth();
  const { kpiRecords, updateKPIRecord, attendanceRecords, tasks } = useData();
  const { t, isRtl } = useLanguage();
  const today = useCompanyDate();
  const [currentYear, currentMonth] = today.split('-').map(Number);
  const scores = useMemo(() => publishedMonthlyScores(kpiRecords), [kpiRecords]);
  const showPersonalKpi = hasPersonalKpi(currentUser);
  const notificationRecord = initialRecordId ? kpiRecords.find(record =>
    record.id === initialRecordId && record.status === 'published' && (record.employeeId === currentUser.id ? showPersonalKpi : isFullAccessUser)
  ) : undefined;
  const openedNotificationRecord = useRef<string | undefined>(undefined);

  const actorEmail = currentUser.email.toLowerCase();
  const canEvaluate = (user: typeof currentUser) => {
    const email = user.email.toLowerCase();
    if (user.status !== 'active' || ['m.badawy@geoinformatics.com', 'm.omar@geoinformatics.com', 'dr.ghada@geoinformatics.com', 'platform.admin@geoinformatics.invalid'].includes(email)) return false;
    if (currentUser.roleId === 'sys_admin') return true;
    if (actorEmail === 'm.badawy@geoinformatics.com') return ['badr.ibrahim@geoinformatics.com', 'amr.soghayar@geoinformatics.com'].includes(email);
    if (['badr.ibrahim@geoinformatics.com', 'amr.soghayar@geoinformatics.com'].includes(actorEmail)) return true;
    return false;
  };
  const managedUsers = users.filter(canEvaluate);
  const hasKpiAuthority = managedUsers.length > 0;
  const [mode, setMode] = useState<'my' | 'team' | 'reports'>(() => {
    if (notificationRecord) return 'my'; // Shared detail view for an authorized review.
    if (hasKpiAuthority && initialMode !== 'my') return initialMode;
    return showPersonalKpi ? 'my' : 'team';
  });
  const [selectedYear, setSelectedYear] = useState(notificationRecord?.year || currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(notificationRecord?.month || currentMonth);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(notificationRecord?.employeeId || currentUser.id);
  const [isQuarterlyModalOpen, setIsQuarterlyModalOpen] = useState(false);
  const [isRawDataModalOpen, setIsRawDataModalOpen] = useState(false);

  // Scoring form state for managers
  const [scoringUser, setScoringUser] = useState<string>(managedUsers[0]?.id || currentUser.id);
  const [attScore, setAttScore] = useState<number | ''>('');
  const [workScore, setWorkScore] = useState<number | ''>('');
  const [behScore, setBehScore] = useState<number | ''>('');
  const [devScore, setDevScore] = useState<number | ''>('');
  const [managerNotes, setManagerNotes] = useState<string>('');
  const [evalSuccess, setEvalSuccess] = useState(false);
  const [evalError, setEvalError] = useState('');
  const [evalSaving, setEvalSaving] = useState(false);

  // KPI is intentionally a multi-review process. The three named company
  // leaders submit independent reviews; none of them overwrites another.
  const kpiEvaluators = users.filter((user) =>
    ['m.badawy@geoinformatics.com', 'amr.soghayar@geoinformatics.com', 'badr.ibrahim@geoinformatics.com']
      .includes(user.email.toLowerCase())
  );

  useEffect(() => {
    if (!notificationRecord || openedNotificationRecord.current === notificationRecord.id) return;
    openedNotificationRecord.current = notificationRecord.id;
    setSelectedEmployeeId(notificationRecord.employeeId);
    setSelectedMonth(notificationRecord.month);
    setSelectedYear(notificationRecord.year);
    setMode('my');
  }, [notificationRecord]);

  const months = [
    { num: 1, name: isRtl ? 'يناير' : 'January' },
    { num: 2, name: isRtl ? 'فبراير' : 'February' },
    { num: 3, name: isRtl ? 'مارس' : 'March' },
    { num: 4, name: isRtl ? 'أبريل' : 'April' },
    { num: 5, name: isRtl ? 'مايو' : 'May' },
    { num: 6, name: isRtl ? 'يونيو' : 'June' },
    { num: 7, name: isRtl ? 'يوليو' : 'July' },
    { num: 8, name: isRtl ? 'أغسطس' : 'August' },
    { num: 9, name: isRtl ? 'سبتمبر' : 'September' },
    { num: 10, name: isRtl ? 'أكتوبر' : 'October' },
    { num: 11, name: isRtl ? 'نوفمبر' : 'November' },
    { num: 12, name: isRtl ? 'ديسمبر' : 'December' },
  ];

  const years = [...new Set([currentYear, currentYear - 1, selectedYear, ...scores.map(score => score.year)])].sort((a,b) => b - a);
  const periodScores = new Map(scores.filter(score => score.month === selectedMonth && score.year === selectedYear)
    .map(score => [score.employeeId, score]));
  const activeKPI = periodScores.get(selectedEmployeeId);
  const selectedMonthReviews = activeKPI?.reviews ?? [];
  const annualScores = scores.filter(score => score.employeeId === selectedEmployeeId && score.year === selectedYear);
  const annualAvg = meanScore(annualScores.map(score => score.totalScore));
  const formatScore = (score?: number) => score === undefined ? '—' : score + '%';

  const targetEmployee = users.find((u) => u.id === selectedEmployeeId) || currentUser;
  const scoringEmployee = users.find((user) => user.id === scoringUser) || currentUser;
  const scoringMonthReviews = periodScores.get(scoringUser)?.reviews ?? [];
  const existingReview = scoringMonthReviews.find(record => record.evaluatorId === currentUser.id);
  const evaluationKey = [currentUser.id, scoringUser, selectedYear, selectedMonth].join('/');
  const loadedKey = useRef('');
  const dirty = useRef(false);
  const loadedReview = useRef<MonthlyKPIRecord | undefined>(undefined);
  useEffect(() => {
    // A realtime refresh for another employee must not reset the manager's draft.
    if (loadedKey.current === evaluationKey && dirty.current) return;
    loadedKey.current = evaluationKey;
    loadedReview.current = existingReview;
    dirty.current = false;
    setAttScore(existingReview?.attendanceScore.scoreOutOfWeight ?? '');
    setWorkScore(existingReview?.workScore.scoreOutOfWeight ?? '');
    setBehScore(existingReview?.behaviorScore.scoreOutOfWeight ?? '');
    setDevScore(existingReview?.selfDevScore.scoreOutOfWeight ?? '');
    setManagerNotes(existingReview?.workScore.managerNotes || '');
    setEvalError('');
  }, [evaluationKey, existingReview]);
  const validScores = [attScore, workScore, behScore, devScore].every((score, i) =>
    typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= (i === 1 ? 40 : 20));
  const sum = Number(attScore) + Number(workScore) + Number(behScore) + Number(devScore);

  const handleSaveEvaluation = async () => {
    if (evalSaving || !validScores || attScore === '' || workScore === '' || behScore === '' || devScore === '') return;
    if (!hasKpiAuthority || !managedUsers.some((user) => user.id === scoringUser)) return;
    if (loadedKey.current !== evaluationKey || JSON.stringify(loadedReview.current) !== JSON.stringify(existingReview)) {
      setEvalError(isRtl ? 'تم تحديث التقييم من جهاز آخر. راجع النسخة المحفوظة قبل النشر.' : 'This evaluation changed on another device. Review the saved version before publishing.');
      return;
    }
    const periodAttendance = attendanceRecords.filter(record => record.employeeId === scoringUser && record.checkInTime && !['absent','on_leave'].includes(record.status) && record.date.startsWith(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}-`));
    const deliveredTasks = tasks.filter(task => task.assigneeIds.includes(scoringUser) && task.status === 'completed' && toCompanyCalendarDate(task.completedAt || task.lastStatusChangedAt || '')?.startsWith(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`));
    const total = parseFloat((attScore + workScore + behScore + devScore).toFixed(1));
    const newRecord: MonthlyKPIRecord = {
      id: `kpi_${scoringUser}_${selectedYear}_${selectedMonth}_${currentUser.id}`,
      employeeId: scoringUser,
      year: selectedYear,
      month: selectedMonth,
      attendanceScore: {
        category: 'attendance',
        weight: 20,
        scoreOutOfWeight: attScore,
        scorePercentage: (attScore / 20) * 100,
        managerNotes,
        metrics: { recordedDays: new Set(periodAttendance.map(record => record.date)).size,
          lateMinutes: periodAttendance.reduce((sum,record) => sum+(record.lateMinutes || 0),0),
          approvedPermissionMinutes: periodAttendance.reduce((sum,record) => sum+(record.approvedPermissionMinutes || 0),0) },
      },
      workScore: {
        category: 'work_performance',
        weight: 40,
        scoreOutOfWeight: workScore,
        scorePercentage: (workScore / 40) * 100,
        managerNotes,
        metrics: { tasksDelivered: deliveredTasks.length },
      },
      behaviorScore: {
        category: 'behavior',
        weight: 20,
        scoreOutOfWeight: behScore,
        scorePercentage: (behScore / 20) * 100,
        managerNotes,
        metrics: {},
      },
      selfDevScore: {
        category: 'self_development',
        weight: 20,
        scoreOutOfWeight: devScore,
        scorePercentage: (devScore / 20) * 100,
        managerNotes,
        metrics: {},
      },
      totalScore: total,
      status: 'published',
      reviewedBy: currentUser.nameEn,
      evaluatorId: currentUser.id,
      publishedAt: new Date().toISOString(),
      evidenceLinks: [],
    };
    setEvalError('');
    setEvalSaving(true);
    const result = await updateKPIRecord(newRecord);
    setEvalSaving(false);
    if (!result.ok) {
      setEvalError(result.message || (isRtl ? 'تعذر حفظ التقييم.' : 'Could not save evaluation.'));
      return;
    }
    dirty.current = false;
    loadedReview.current = newRecord;
    setEvalSuccess(true);
    setTimeout(() => setEvalSuccess(false), 3000);
  };

  const handleExportKPIReport = () => {
    const headers = ['Code', 'Employee', 'Departments', 'Attendance (20%)', 'Work (40%)', 'Behavior (20%)', 'Self-Dev (20%)', 'Total (100%)'];
    const rows = managedUsers.map((u) => {
      const k = periodScores.get(u.id);
      return [
        u.employeeCode,
        isRtl ? u.nameAr : u.nameEn,
        departmentNames(u, isRtl),
        k?.attendance ?? '', k?.work ?? '', k?.behavior ?? '', k?.selfDev ?? '', k?.totalScore ?? '',
      ];
    });
    exportToCSV(`Geoinformatics_KPI_Summary_Month_${selectedMonth}_${selectedYear}`, headers, rows);
  };

  const isManager = hasKpiAuthority;
  const canViewCompanyReporting = hasKpiAuthority;

  if (initialRecordId && (!notificationRecord || selectedEmployeeId !== notificationRecord.employeeId)) {
    return <p role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">{isRtl ? 'تقييم الأداء المطلوب غير متاح حاليًا لحسابك.' : 'This KPI record is currently unavailable to your account.'}</p>;
  }

  return (
    <div className="space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-slate-700 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">{t('kpiTitle')}</h1>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">
            {t('kpiWeightNote')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div hidden className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-semibold">
            {showPersonalKpi && <button
              onClick={() => {
                setMode('my');
                setSelectedEmployeeId(currentUser.id);
              }}
              className={`px-3 py-1.5 rounded-lg transition ${
                mode === 'my' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('navMyKPI')}
            </button>}
            {isManager && (
              <button
                onClick={() => setMode('team')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  mode === 'team' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('navTeamKPI')}
              </button>
            )}
            {canViewCompanyReporting && <button
              onClick={() => setMode('reports')}
              className={`px-3 py-1.5 rounded-lg transition ${
                mode === 'reports' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('navKPIReports')}
            </button>}
          </div>

          {hasKpiAuthority && <button
            onClick={() => setIsRawDataModalOpen(true)}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 flex items-center gap-2"
            title={isRtl ? 'تصدير بيانات الأداء الخام للتحليل الربع سنوي' : 'Export Raw Performance Data for Quarterly Review Analysis'}
          >
            <Database className="w-3.5 h-3.5" />
            <span>{isRtl ? 'بيانات الأداء الخام (CSV)' : 'Raw Quarterly Data (CSV)'}</span>
          </button>}

          {hasKpiAuthority && <button
            onClick={() => setIsQuarterlyModalOpen(true)}
            className="min-h-10 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white transition-colors hover:bg-blue-700 flex items-center gap-2"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{isRtl ? 'تقرير الربع (PDF / CSV)' : 'Quarterly Report (PDF / CSV)'}</span>
          </button>}

          {hasKpiAuthority && <button
            onClick={handleExportKPIReport}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold border border-slate-300 transition flex items-center gap-1.5"
            title={t('exportCsv')}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('exportCsv')}</span>
          </button>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm font-semibold text-slate-700">
        {isRtl ? 'فترة التقييم' : 'Evaluation period'}
        <select aria-label={isRtl ? 'السنة' : 'Year'} disabled={evalSaving} value={selectedYear} onChange={e => setSelectedYear(Number(e.target.value))} className="min-h-10 rounded-lg border border-slate-200 bg-white px-3">
          {years.map(year => <option key={year}>{year}</option>)}
        </select>
        <select aria-label={isRtl ? 'الشهر' : 'Month'} disabled={evalSaving} value={selectedMonth} onChange={e => setSelectedMonth(Number(e.target.value))} className="min-h-10 rounded-lg border border-slate-200 bg-white px-3">
          {months.map(m => <option key={m.num} value={m.num}>{m.name}</option>)}
        </select>
      </div>

      {/* 4-Pill Weight Breakdown Formula Banner */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900 min-[380px]:grid-cols-2 md:grid-cols-4">
        <div className="p-3 sm:p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-blue-600" /> {isRtl ? 'الالتزام بالحضور' : 'Attendance'}
            </span>
            <span className="font-black text-blue-700">{isRtl ? 'وزن 20%' : '20% Weight'}</span>
          </div>
          <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
            {isRtl ? 'الانضباط، السياج الجغرافي، وساعات العمل' : 'Punctuality, geofence, work hours'}
          </p>
        </div>

        <div className="p-3 sm:p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700 flex items-center gap-1.5">
              <CheckSquare className="w-3.5 h-3.5 text-emerald-600" /> {isRtl ? 'إنجاز المهام' : 'Work Delivery'}
            </span>
            <span className="font-black text-emerald-700">{isRtl ? 'وزن 40%' : '40% Weight'}</span>
          </div>
          <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
            {isRtl ? 'تسليم مشاريع GIS بدقة وفي الموعد' : 'Completed GIS tasks, quality & deadline'}
          </p>
        </div>

        <div className="p-3 sm:p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700 flex items-center gap-1.5">
              <HeartHandshake className="w-3.5 h-3.5 text-purple-600" /> {isRtl ? 'السلوك المهني' : 'Behavior'}
            </span>
            <span className="font-black text-purple-700">{isRtl ? 'وزن 20%' : '20% Weight'}</span>
          </div>
          <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
            {isRtl ? 'الاحترافية، العمل الجماعي، والمسؤولية' : 'Professionalism, teamwork & commitment'}
          </p>
        </div>

        <div className="p-3 sm:p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700 flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-amber-600" /> {isRtl ? 'التطوير الذاتي' : 'Self-Development'}
            </span>
            <span className="font-black text-amber-700">{isRtl ? 'وزن 20%' : '20% Weight'}</span>
          </div>
          <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
            {isRtl ? 'الشهادات والمهارات ونقل المعرفة' : 'Certificates, skills & knowledge sharing'}
          </p>
        </div>
      </div>

      {/* MODE 1: MY KPI / EMPLOYEE DETAIL VIEW */}
      {mode === 'my' && (showPersonalKpi || notificationRecord) && (
        <div className="space-y-6">
          {/* Main KPI Card */}
          <div className="rounded-xl border border-slate-700 bg-slate-900 p-5 text-white sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 sm:gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 text-xs font-mono font-bold border border-blue-400/30">
                  {targetEmployee.employeeCode}
                </span>
                <span className="text-xs text-blue-200">
                  {isRtl ? targetEmployee.jobTitleAr : targetEmployee.jobTitleEn}
                </span>
              </div>
              <h2 className="text-2xl font-bold tracking-tight">
                {isRtl ? targetEmployee.nameAr : targetEmployee.nameEn}
              </h2>
              <p className="text-xs text-slate-300">
                {isRtl ? 'فترة تقييم الأداء: ' : 'Performance Evaluation Period: '}<b>{months.find((month) => month.num === selectedMonth)?.name} {selectedYear}</b>
              </p>
            </div>

            <div className="flex items-center gap-4">
              <div className="p-4 bg-white/10 rounded-2xl border border-white/10 backdrop-blur-xs text-center min-w-[120px]">
                <span className="text-xs text-blue-200 block mb-0.5">
                  {selectedMonthReviews.length > 1
                    ? (isRtl ? `متوسط ${selectedMonthReviews.length} تقييمات` : `${selectedMonthReviews.length}-review average`)
                    : t('monthlyKPIScore')}
                </span>
                <span className="text-3xl font-black text-white">{formatScore(activeKPI?.totalScore)}</span>
              </div>
              <div className="p-4 bg-white/10 rounded-2xl border border-white/10 backdrop-blur-xs text-center min-w-[120px]">
                <span className="text-xs text-amber-200 block mb-0.5">{t('annualKPIScore')}</span>
                <span className="text-3xl font-black text-amber-300">{formatScore(annualAvg)}</span>
              </div>
            </div>
          </div>

          {activeKPI ? <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {([
                [t('kpiCategoryAttendance'), activeKPI.attendance, 20],
                [t('kpiCategoryWork'), activeKPI.work, 40],
                [t('kpiCategoryBehavior'), activeKPI.behavior, 20],
                [t('kpiCategorySelfDev'), activeKPI.selfDev, 20],
              ] as const).map(([label, score, weight]) => (
                <div key={label} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-sm font-bold text-slate-800">
                  <h3>{label}</h3>
                  <bdi className="block text-xl tabular-nums">{score} / {weight}</bdi>
                  <div className="h-1.5 rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-blue-600 transition-[width]" style={{width: (score * 100 / weight) + '%'}} />
                  </div>
                </div>
              ))}
            </div>
            {selectedMonthReviews.map(review => {
              const notes = [...new Set([review.attendanceScore, review.workScore, review.behaviorScore, review.selfDevScore]
                .map(item => item.managerNotes?.trim()).filter(Boolean))];
              return <div key={review.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
                <div className="flex justify-between gap-2 font-bold">
                  <span>{staffActorName(review.evaluatorId, review.reviewedBy || (isRtl ? 'تقييم منشور' : 'Published review'), isRtl)}</span>
                  <bdi>{formatScore(review.totalScore)}</bdi>
                </div>
                {notes.map(note => <p key={note} className="mt-2 whitespace-pre-wrap break-words">{note}</p>)}
              </div>;
            })}
          </> : <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
            {isRtl ? 'لم يُنشر تقييم لهذا الشهر.' : 'No evaluation published for this month.'}
          </p>}

          {/* 12-Month Performance Trend Chart */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                <h3 className="font-bold text-slate-800 text-sm">{t('annualTrend')} ({selectedYear})</h3>
              </div>
              <span className="text-xs font-bold text-blue-700">
                {annualScores.length} / 12 {isRtl ? 'شهرًا' : 'months'}
              </span>
            </div>


            <div className="grid grid-cols-6 md:grid-cols-12 gap-2 items-end pt-4 px-2">
              {months.map(m => {
                const score = annualScores.find(entry => entry.month === m.num)?.totalScore;
                const heightPercent = score ?? 0;
                const isSelected = m.num === selectedMonth;

                return (
                  <button type="button" aria-pressed={isSelected}
                    key={m.num}
                    onClick={() => setSelectedMonth(m.num)}
                    className="flex flex-col items-center gap-1.5 h-36 justify-end cursor-pointer group"
                  >
                    <span className="text-[10px] font-bold text-slate-600 group-hover:text-blue-600 transition">
                      {formatScore(score)}
                    </span>
                    <div className="w-full bg-slate-100 rounded-t-lg h-full flex items-end overflow-hidden">
                      <div
                        className={`w-full rounded-t-lg transition duration-300 ${
                          isSelected ? 'bg-blue-600' : 'bg-blue-400/60 group-hover:bg-blue-500'
                        }`}
                        style={{ height: `${heightPercent}%` }}
                      />
                    </div>
                    <span
                      className={`text-[10px] font-medium ${
                        isSelected ? 'font-bold text-blue-700' : 'text-slate-400'
                      }`}
                    >
                      {isRtl ? m.name : m.name.slice(0, 3)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: TEAM KPI EVALUATION FOR MANAGERS */}
      {mode === 'team' && isManager && (
        <div className="space-y-6">
          {/* Quarterly Review Raw Performance Toolkit Banner */}
          <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-teal-950 text-white rounded-2xl p-5 border border-emerald-800/40 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300">
                  <Database className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-sm text-white">
                  {isRtl ? 'تحليل المراجعة الربع سنوية: تصدير بيانات الأداء الخام (CSV)' : 'Quarterly Review Analysis: Export Raw Team Performance Data (CSV)'}
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-mono font-bold border border-emerald-400/30">
                  Manager Toolkit
                </span>
              </div>
              <p className="text-xs text-slate-300 max-w-2xl">
                {isRtl
                  ? 'تصدير جدول البيانات الخام لمراجعة وتقييم أداء الفريق شاملاً درجات الأركان الشهرية الأربعة، ومعدل إنجاز المهام، وسجلات الحضور لدعم جلسات المراجعة الدورية.'
                  : 'Export unaggregated granular performance metrics across all quarterly months (Attendance, Work Output, Behavior, Self-Dev) for team calibration and review meetings.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setIsRawDataModalOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-2 shadow-sm transition"
              >
                <FileDown className="w-4 h-4" />
                <span>{isRtl ? 'تصدير البيانات الخام (CSV)' : 'Export Raw CSV Data'}</span>
              </button>
            </div>
          </div>

          {/* Visual Trend Component: Aggregated Quarterly Line Chart for Team Comparison */}
          <QuarterlyTeamTrendChart
            canEvaluate={canEvaluate}
            onSelectEmployeeForEvaluation={(empId) => setScoringUser(empId)}
            year={selectedYear} defaultQuarter={selectedMonth <= 3 ? 'Q1' : selectedMonth <= 6 ? 'Q2' : selectedMonth <= 9 ? 'Q3' : 'Q4'}
          />

          <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-xs space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">{t('evaluateEmployee')}</h2>
              <p className="text-xs text-slate-500">
                {isRtl
                  ? 'نموذج التقييم الشهري للموظفين وفقاً للأوزان الأربعة القياسية (إجمالي 100%).'
                  : 'Monthly performance scoring interface for department managers.'}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{isRtl ? 'الموظف' : 'Employee to evaluate'}</label>
                <select
                  disabled={evalSaving} value={scoringUser}
                  onChange={(e) => setScoringUser(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold"
                >
                  {managedUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nameEn} ({u.jobTitleEn}) - {u.employeeCode}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">{isRtl ? 'شهر التقييم' : 'Evaluation month'}</label>
                <select
                  disabled={evalSaving} value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold"
                >
                  {months.map((m) => (
                    <option key={m.num} value={m.num}>
                      {m.name} {selectedYear}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-800">
                    {isRtl ? 'حالة التقييمات المستقلة' : 'Independent review status'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {isRtl
                      ? `تقييمات ${isRtl ? scoringEmployee.nameAr : scoringEmployee.nameEn} للشهر المحدد؛ كل مسؤول يحفظ تقييمه منفصلاً.`
                      : `${scoringEmployee.nameEn}'s reviews for the selected month. Each leader saves an independent evaluation.`}
                  </p>
                </div>
                <span className="rounded-full bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                  {scoringMonthReviews.length} {isRtl ? 'تقييمات منشورة' : 'reviews published'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {kpiEvaluators.map((evaluator) => {
                  const review = scoringMonthReviews.find((record) => record.evaluatorId === evaluator.id);
                  const isCurrentEvaluator = evaluator.id === currentUser.id;
                  return (
                    <div key={evaluator.id} className={`rounded-lg border p-2.5 ${isCurrentEvaluator ? 'border-blue-300 bg-blue-50' : 'border-slate-200 bg-white'}`}>
                      <div className="flex items-center gap-2">
                        <UserAvatar src={evaluator.avatarUrl} name={isRtl ? evaluator.nameAr : evaluator.nameEn} size="xs" rounded="full" />
                        <div className="min-w-0">
                          <p className="truncate font-bold text-[11px] text-slate-800">{isRtl ? evaluator.nameAr : evaluator.nameEn}</p>
                          <p className={`text-[10px] font-semibold ${review ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {review ? `${review.totalScore}% · ${isRtl ? 'منشور' : 'Published'}` : (isRtl ? 'بانتظار التقييم' : 'Awaiting review')}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {scoringMonthReviews.length > 0 && (
                <p className="text-[11px] text-slate-600">
                  {isRtl ? 'متوسط التقييمات المنشورة: ' : 'Published-review average: '}
                  <b>{Number((scoringMonthReviews.reduce((sum, record) => sum + record.totalScore, 0) / scoringMonthReviews.length).toFixed(1))}%</b>
                </p>
              )}
            </div>

            <fieldset disabled={evalSaving} onChange={() => {dirty.current = true; setEvalSuccess(false);}} className="min-w-0 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
              <div className="p-3.5 bg-blue-50/50 rounded-xl border border-blue-200 space-y-1">
                <label htmlFor="kpi-attendance-score" className="font-bold text-slate-800 block text-xs">
                  {isRtl ? 'الحضور والالتزام (من 20)' : 'Attendance (out of 20)'}
                </label>
                <input
                  id="kpi-attendance-score"
                  type="number"
                  inputMode="decimal"
                  dir="ltr"
                  required
                  min="0"
                  max="20"
                  step="any"
                  value={attScore}
                  onChange={(e) => setAttScore(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full p-2 rounded-lg bg-white border border-blue-300 font-bold text-sm"
                />
              </div>

              <div className="p-3.5 bg-emerald-50/50 rounded-xl border border-emerald-200 space-y-1">
                <label htmlFor="kpi-work-score" className="font-bold text-slate-800 block text-xs">
                  {isRtl ? 'إنجاز المهام (من 40)' : 'Work performance (out of 40)'}
                </label>
                <input
                  id="kpi-work-score"
                  type="number"
                  inputMode="decimal"
                  dir="ltr"
                  required
                  min="0"
                  max="40"
                  step="any"
                  value={workScore}
                  onChange={(e) => setWorkScore(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full p-2 rounded-lg bg-white border border-emerald-300 font-bold text-sm"
                />
              </div>

              <div className="p-3.5 bg-purple-50/50 rounded-xl border border-purple-200 space-y-1">
                <label htmlFor="kpi-behavior-score" className="font-bold text-slate-800 block text-xs">
                  {isRtl ? 'السلوك المهني (من 20)' : 'Professional conduct (out of 20)'}
                </label>
                <input
                  id="kpi-behavior-score"
                  type="number"
                  inputMode="decimal"
                  dir="ltr"
                  required
                  min="0"
                  max="20"
                  step="any"
                  value={behScore}
                  onChange={(e) => setBehScore(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full p-2 rounded-lg bg-white border border-purple-300 font-bold text-sm"
                />
              </div>

              <div className="p-3.5 bg-amber-50/50 rounded-xl border border-amber-200 space-y-1">
                <label htmlFor="kpi-development-score" className="font-bold text-slate-800 block text-xs">
                  {isRtl ? 'التطوير الذاتي (من 20)' : 'Self-development (out of 20)'}
                </label>
                <input
                  id="kpi-development-score"
                  type="number"
                  inputMode="decimal"
                  dir="ltr"
                  required
                  min="0"
                  max="20"
                  step="any"
                  value={devScore}
                  onChange={(e) => setDevScore(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full p-2 rounded-lg bg-white border border-amber-300 font-bold text-sm"
                />
              </div>
            </div>

            {/* Calculated Total */}
            <div className="p-4 bg-slate-900 text-white rounded-xl flex items-center justify-between">
              <div>
                <span className="text-xs text-slate-400 block">{isRtl ? 'إجمالي التقييم الشهري' : 'Monthly score'}</span>
                <span className="text-2xl font-black text-white">
                  {validScores ? sum.toFixed(1) : '—'} / 100
                </span>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-400/30">
                {validScores ? (isRtl ? 'مكتمل' : 'Complete') : (isRtl ? 'أدخل الدرجات ضمن الحدود' : 'Enter scores within range')}
              </span>
            </div>

            <div>
              <label htmlFor="kpi-manager-notes" className="font-semibold text-slate-700 block mb-1 text-xs">{isRtl ? 'ملاحظات المسؤول وخطة التطوير' : 'Manager feedback and development plan'}</label>
              <textarea
                id="kpi-manager-notes"
                rows={3}
                value={managerNotes}
                onChange={(e) => setManagerNotes(e.target.value)}
                placeholder={isRtl ? 'أضف ملاحظاتك على الأداء' : 'Add your feedback'}
                className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
              />
            </div>

            </fieldset>
            {evalError && <p role="alert" className="text-xs text-red-700">{evalError}</p>}
            {evalSuccess && <p role="status" className="text-xs text-emerald-700">{isRtl ? 'تم حفظ التقييم.' : 'Evaluation saved.'}</p>}
            <div className="flex justify-end pt-2">
              <button
                onClick={handleSaveEvaluation}
                disabled={evalSaving || !validScores}
                className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition disabled:opacity-50"
              >
                {isRtl ? `نشر تقييمي باسم ${currentUser.nameAr}` : `Publish My Evaluation as ${currentUser.nameEn}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODE 3: REPORTS VIEW */}
      {mode === 'reports' && hasKpiAuthority && (
        <div className="space-y-6">
          {/* Quarterly Team Performance Trend Line Chart */}
          <QuarterlyTeamTrendChart
            year={selectedYear} defaultQuarter={selectedMonth <= 3 ? 'Q1' : selectedMonth <= 6 ? 'Q2' : selectedMonth <= 9 ? 'Q3' : 'Q4'}
          />

          {/* 12-Month Department-wide KPI Comparison & Trends */}
          <DepartmentKPITrendsVisualizer year={selectedYear}
            onOpenQuarterlyModal={() => setIsQuarterlyModalOpen(true)}
          />

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-bold text-slate-800 text-sm">
                {isRtl ? 'تقييمات الشهر' : 'Monthly evaluations'} ({managedUsers.length})
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsRawDataModalOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-bold text-xs flex items-center gap-1.5 transition border border-emerald-200"
                  title={isRtl ? 'تصدير البيانات الخام للتحليل الربع سنوي' : 'Export Raw Performance Data for Quarterly Review Analysis'}
                >
                  <Database className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{isRtl ? 'بيانات الأداء الخام (CSV)' : 'Raw Quarterly Data (CSV)'}</span>
                </button>
                <button
                  onClick={() => setIsQuarterlyModalOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold text-xs flex items-center gap-1.5 transition border border-blue-200"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'تقرير الربع سنوي الكامل (PDF/CSV)' : 'Quarterly Review Report (PDF/CSV)'}</span>
                </button>
                <button
                  onClick={handleExportKPIReport}
                  className="px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold hover:bg-slate-100 transition flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('exportCsv')}</span>
                </button>
              </div>
            </div>

          <table className="w-full text-xs text-start">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
              <tr>
                <th className="p-3 text-start">Employee</th>
                <th className="p-3 text-start">{isRtl ? 'الأقسام' : 'Departments'}</th>
                <th className="p-3 text-start">Attendance (20%)</th>
                <th className="p-3 text-start">Work Delivery (40%)</th>
                <th className="p-3 text-start">Behavior (20%)</th>
                <th className="p-3 text-start">Self-Dev (20%)</th>
                <th className="p-3 text-start">Total (100%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {managedUsers.map((u) => {
                const kpi = periodScores.get(u.id);
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70 transition">
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        <UserAvatar
                          src={u.avatarUrl}
                          name={isRtl ? u.nameAr : u.nameEn}
                          size="sm"
                          rounded="full"
                        />
                        <div>
                          <span className="font-bold text-slate-900 block truncate">
                            {isRtl ? u.nameAr : u.nameEn}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">{u.employeeCode}</span>
                        </div>
                      </div>
                    </td>
                    <td className="p-3 text-slate-600 font-medium">{departmentNames(u, isRtl)}</td>
                    <td className="p-3 font-semibold text-blue-800">
                      {kpi?.attendance ?? '—'} / 20
                    </td>
                    <td className="p-3 font-semibold text-emerald-800">
                      {kpi?.work ?? '—'} / 40
                    </td>
                    <td className="p-3 font-semibold text-purple-800">
                      {kpi?.behavior ?? '—'} / 20
                    </td>
                    <td className="p-3 font-semibold text-amber-800">
                      {kpi?.selfDev ?? '—'} / 20
                    </td>
                    <td className="p-3 font-black text-slate-900 text-sm">
                      {formatScore(kpi?.totalScore)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Quarterly Performance Review Export Modal */}
      <QuarterlyReviewExportModal
        isOpen={isQuarterlyModalOpen}
        onClose={() => setIsQuarterlyModalOpen(false)}
        year={selectedYear} defaultQuarter={selectedMonth <= 3 ? 'Q1' : selectedMonth <= 6 ? 'Q2' : selectedMonth <= 9 ? 'Q3' : 'Q4'}
      />

      {/* Quarterly Raw Performance Data Export Modal */}
      <QuarterlyRawDataExportModal
        isOpen={isRawDataModalOpen}
        onClose={() => setIsRawDataModalOpen(false)}
        year={selectedYear} defaultQuarter={selectedMonth <= 3 ? 'Q1' : selectedMonth <= 6 ? 'Q2' : selectedMonth <= 9 ? 'Q3' : 'Q4'}
      />
    </div>
  );
};
