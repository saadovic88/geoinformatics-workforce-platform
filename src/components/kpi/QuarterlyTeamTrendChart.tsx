import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { useLanguage } from '../../i18n/LanguageContext';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import {
  TrendingUp,
  TrendingDown,
  Award,
  Users,
  Building,
  Target,
  Sparkles,
  Download,
  Filter,
  CheckCircle2,
  Calendar,
  Layers,
  BarChart3,
  Eye,
  EyeOff,
} from 'lucide-react';
import type { User } from '../../types';
import { UserAvatar } from '../common/UserAvatar';
import { exportToCSV } from '../../utils/exportUtils';
import { departmentNames, memberOf } from '../../utils/departments';
import { KPI_DEPARTMENT_COLORS } from './DepartmentKPITrendsVisualizer';
import { QuarterType, QUARTER_MONTHS, calculateQuarterlyPerformance, kpiDepartments } from '../../utils/kpiQuarterlyExport';

interface QuarterlyTeamTrendChartProps {
  canEvaluate?: (user: User) => boolean;
  onSelectEmployeeForEvaluation?: (employeeId: string) => void;
  className?: string;
  defaultQuarter: QuarterType;
  year: number;
}

type AggregationMode = 'members' | 'departments' | 'pillars';

const MONTH_NAMES: Record<number, { en: string; ar: string }> = {
  1: { en: 'January', ar: 'يناير' },
  2: { en: 'February', ar: 'فبراير' },
  3: { en: 'March', ar: 'مارس' },
  4: { en: 'April', ar: 'أبريل' },
  5: { en: 'May', ar: 'مايو' },
  6: { en: 'June', ar: 'يونيو' },
  7: { en: 'July', ar: 'يوليو' },
  8: { en: 'August', ar: 'أغسطس' },
  9: { en: 'September', ar: 'سبتمبر' },
  10: { en: 'October', ar: 'أكتوبر' },
  11: { en: 'November', ar: 'نوفمبر' },
  12: { en: 'December', ar: 'ديسمبر' },
};

// High-contrast, elegant colors for employee lines
const EMPLOYEE_COLORS = [
  '#2563eb', // Blue
  '#7c3aed', // Purple
  '#059669', // Emerald
  '#ea580c', // Orange
  '#0891b2', // Cyan
  '#db2777', // Pink
  '#d97706', // Amber
  '#4f46e5', // Indigo
  '#16a34a', // Green
  '#9333ea', // Violet
  '#e11d48', // Rose
  '#0284c7', // Sky
  '#84cc16', // Lime
  '#6366f1', // Indigo light
  '#14b8a6', // Teal
  '#f97316', // Orange light
];

const PILLAR_COLORS: Record<string, string> = {
  attendance: '#3b82f6', // Blue
  work_performance: '#10b981', // Emerald
  behavior: '#8b5cf6', // Purple
  self_development: '#f59e0b', // Amber
};

export const QuarterlyTeamTrendChart: React.FC<QuarterlyTeamTrendChartProps> = ({
  canEvaluate,
  onSelectEmployeeForEvaluation,
  className = '',
  defaultQuarter,
  year,
}) => {
  const { isRtl } = useLanguage();
  const { kpiRecords } = useData();
  const { users } = useAuth();
  const departments = useMemo(() => kpiDepartments(users), [users]);

  const [quarter, setQuarter] = useState<QuarterType>(defaultQuarter);
  const [aggregationMode, setAggregationMode] = useState<AggregationMode>('members');
  const [selectedDept, setSelectedDept] = useState<string>('all');
  const [highlightedEmployeeId, setHighlightedEmployeeId] = useState<string | null>(null);
  const [visibleMembers, setVisibleMembers] = useState<Record<string, boolean>>({});

  const months = QUARTER_MONTHS[quarter];

  React.useEffect(() => setQuarter(defaultQuarter), [defaultQuarter, year]);
  React.useEffect(() => {
    setVisibleMembers({});
    setHighlightedEmployeeId(null);
  }, [quarter, selectedDept, year]);

  const sortedStats = useMemo(() => {
    const { items } = calculateQuarterlyPerformance(users, kpiRecords, quarter, year, selectedDept);
    return items.map(item => ({
      user: item.employee,
      monthlyScores: item.monthlyScores,
      avgScore: item.quarterlyScore,
      trajectory: Number((item.monthlyScores[2].score - item.monthlyScores[0].score).toFixed(1)),
      band: isRtl ? item.ratingBandAr : item.ratingBand,
    }));
  }, [users, kpiRecords, quarter, year, selectedDept, isRtl]);

  // High-level Insights
  const insights = useMemo(() => {
    if (sortedStats.length === 0) return null;
    const teamAvg = parseFloat(
      (sortedStats.reduce((acc, curr) => acc + curr.avgScore, 0) / sortedStats.length).toFixed(1)
    );
    const topPerformer = sortedStats[0];
    const mostImproved = [...sortedStats].sort((a, b) => b.trajectory - a.trajectory)[0];
    const meetingBenchmark = sortedStats.filter((s) => s.avgScore >= 90).length;
    const benchmarkPct = Math.round((meetingBenchmark / sortedStats.length) * 100);

    return {
      teamAvg,
      topPerformer,
      mostImproved,
      benchmarkPct,
    };
  }, [sortedStats]);

  // A department filter must not create a partial trend for another team
  // that happens to share employees with the selected department.
  const plottedDepartments = useMemo(() => departments
    .filter(dept => selectedDept === 'all' || dept.id === selectedDept)
    .map(dept => ({ ...dept, staff: sortedStats.filter(item => memberOf(item.user, dept.id)) }))
    .filter(dept => dept.staff.length), [departments, sortedStats, selectedDept]);

  // Recharts Data Transformation
  const chartData = useMemo(() => {
    if (!sortedStats.length) return [];
    return months.map((m, mIndex) => {
      const monthObj: any = {
        monthNum: m,
        monthName: isRtl ? MONTH_NAMES[m].ar : MONTH_NAMES[m].en,
      };

      // Member scores
      let sumTeam = 0;
      sortedStats.forEach((s) => {
        const mScore = s.monthlyScores[mIndex].score;
        monthObj[s.user.id] = mScore;
        sumTeam += mScore;
      });

      monthObj.team_avg = Number((sumTeam / sortedStats.length).toFixed(1));

      // Department averages
      plottedDepartments.forEach(({ id, staff }) => {
        const sum = staff.reduce((acc, s) => acc + s.monthlyScores[mIndex].score, 0);
        monthObj[`dept_${id}`] = Number((sum / staff.length).toFixed(1));
      });

      // Pillar averages (scaled to 100% equivalent for uniform comparison)
      let attSum = 0;
      let workSum = 0;
      let behSum = 0;
      let devSum = 0;
      sortedStats.forEach((s) => {
        const sc = s.monthlyScores[mIndex];
        if (sc) {
          attSum += (sc.attendance / 20) * 100;
          workSum += (sc.work / 40) * 100;
          behSum += (sc.behavior / 20) * 100;
          devSum += (sc.selfDev / 20) * 100;
        }
      });
      const count = sortedStats.length;
      monthObj.pillar_attendance = parseFloat((attSum / count).toFixed(1));
      monthObj.pillar_work = parseFloat((workSum / count).toFixed(1));
      monthObj.pillar_behavior = parseFloat((behSum / count).toFixed(1));
      monthObj.pillar_selfdev = parseFloat((devSum / count).toFixed(1));

      return monthObj;
    });
  }, [months, sortedStats, isRtl, plottedDepartments]);

  const handleExportTrendCSV = () => {
    const headers = [
      'Rank',
      'Employee Code',
      'Employee Name (EN)',
      'Employee Name (AR)',
      'Department',
      `${MONTH_NAMES[months[0]].en} Score (%)`,
      `${MONTH_NAMES[months[1]].en} Score (%)`,
      `${MONTH_NAMES[months[2]].en} Score (%)`,
      'Quarterly Weighted Average (%)',
      'Change (percentage points)',
    ];

    const rows = sortedStats.map((item, index) => [
      index + 1,
      item.user.employeeCode,
      item.user.nameEn,
      item.user.nameAr,
      departmentNames(item.user, isRtl),
      item.monthlyScores[0]?.score ?? '--',
      item.monthlyScores[1]?.score ?? '--',
      item.monthlyScores[2]?.score ?? '--',
      `${item.avgScore}%`,
      `${item.trajectory >= 0 ? '+' : ''}${item.trajectory}`,
    ]);

    exportToCSV(`Geoinformatics_Team_Performance_Trend_${quarter}_${year}`, headers, rows);
  };

  const toggleMemberVisibility = (userId: string) => {
    setHighlightedEmployeeId(null);
    setVisibleMembers((prev) => ({ ...prev, [userId]: prev[userId] === false }));
  };

  const showTopFiveOnly = () => {
    const newVis: Record<string, boolean> = {};
    sortedStats.forEach((s, idx) => {
      newVis[s.user.id] = idx < 5;
    });
    setHighlightedEmployeeId(null);
    setVisibleMembers(newVis);
  };

  const showAllMembers = () => {
    setHighlightedEmployeeId(null);
    setVisibleMembers(Object.fromEntries(sortedStats.map((item) => [item.user.id, true])));
  };

  return (
    <div className={`bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden ${className}`}>
      {/* Top Header & Controls */}
      <div className="border-b border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900 flex flex-col gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="text-blue-600 dark:text-blue-300">
              <TrendingUp className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isRtl ? 'أداء الفريق خلال الربع' : 'Quarterly team performance'}
            </h2>
            <span className="border-s border-slate-300 ps-3 text-xs font-mono text-slate-600 dark:border-slate-600 dark:text-slate-300">
              {quarter} {year}
            </span>
          </div>
          <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">
            {isRtl
              ? 'قارن النتائج حسب الموظف أو القسم أو محور التقييم.'
              : 'Compare results by employee, department, or performance pillar.'}
          </p>
        </div>

        {/* Toolbar Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Quarter Selector */}
          <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200 dark:border-slate-700 dark:bg-slate-800 text-xs font-semibold">
            {(['Q1', 'Q2', 'Q3', 'Q4'] as QuarterType[]).map((q) => (
              <button
                key={q}
                onClick={() => setQuarter(q)}
                className={`px-2.5 py-1 rounded-lg transition ${
                  quarter === q
                    ? 'bg-blue-600 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {q}
              </button>
            ))}
          </div>

          {/* Aggregation Mode Selector */}
          <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200 dark:border-slate-700 dark:bg-slate-800 text-xs font-semibold">
            <button
              onClick={() => setAggregationMode('members')}
              className={`px-3 py-1 rounded-lg transition flex items-center gap-1.5 ${
                aggregationMode === 'members'
                  ? 'bg-blue-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{isRtl ? 'الموظفين' : 'Staff'}</span>
            </button>
            <button
              onClick={() => setAggregationMode('departments')}
              className={`px-3 py-1 rounded-lg transition flex items-center gap-1.5 ${
                aggregationMode === 'departments'
                  ? 'bg-blue-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <Building className="w-3.5 h-3.5" />
              <span>{isRtl ? 'الأقسام' : 'Departments'}</span>
            </button>
            <button
              onClick={() => setAggregationMode('pillars')}
              className={`px-3 py-1 rounded-lg transition flex items-center gap-1.5 ${
                aggregationMode === 'pillars'
                  ? 'bg-blue-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{isRtl ? 'الأركان الأربعة' : '4 Pillars'}</span>
            </button>
          </div>

          {/* Department Filter */}
          <select
            aria-label={isRtl ? 'القسم' : 'Department'}
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="min-h-10 px-3 rounded-lg bg-white border border-slate-300 text-xs text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 font-semibold focus:outline-hidden focus:border-blue-500"
          >
            <option value="all">{isRtl ? 'كافة الأقسام' : 'All Departments'}</option>
            {departments.map(dept => (
              <option key={dept.id} value={dept.id}>{isRtl ? dept.nameAr : dept.nameEn}</option>
            ))}
          </select>

          {/* Export Trend CSV */}
          <button
            onClick={handleExportTrendCSV}
            disabled={!sortedStats.length}
            className="disabled:opacity-50 disabled:cursor-not-allowed p-1.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
            title="Export Trend Data to CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isRtl ? 'تصدير CSV' : 'Export CSV'}</span>
          </button>
        </div>
      </div>

      {/* KPI Key Insights Ribbon */}
      {insights && (
        <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x md:divide-slate-200 border-b border-slate-200 bg-slate-50/70 text-xs">
          {/* Team Average */}
          <div className="p-4 space-y-1">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-blue-600" />
              <span>{isRtl ? 'متوسط أداء الفريق' : 'Team Quarterly Average'}</span>
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-slate-900">{insights.teamAvg}%</span>
            </div>
            <p className="text-[11px] text-slate-400">
              {quarter} {year} ({months.map((m) => (isRtl ? MONTH_NAMES[m].ar : MONTH_NAMES[m].en)).join(', ')})
            </p>
          </div>

          {/* Top Performer */}
          <div className="p-4 space-y-1">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-amber-500" />
              <span>{isRtl ? 'المتصدر في الربع' : 'Quarter Top Performer'}</span>
            </span>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-slate-900 truncate">
                {isRtl ? insights.topPerformer.user.nameAr : insights.topPerformer.user.nameEn}
              </span>
              <span className="text-sm font-black text-amber-600">
                {insights.topPerformer.avgScore}%
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              {isRtl ? insights.topPerformer.user.jobTitleAr : insights.topPerformer.user.jobTitleEn}
            </p>
          </div>

          {/* Most Improved */}
          <div className="p-4 space-y-1">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-purple-600" />
              <span>{isRtl ? 'أعلى تغيّر بين أول وآخر شهر' : 'Highest change in points'}</span>
            </span>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-slate-900 truncate">
                {isRtl ? insights.mostImproved.user.nameAr : insights.mostImproved.user.nameEn}
              </span>
              <span dir="ltr" className="text-sm font-black">
                {insights.mostImproved.trajectory > 0 ? '+' : ''}{insights.mostImproved.trajectory}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {isRtl ? 'من الشهر الأول حتى الثالث' : 'From Month 1 to Month 3'}
            </p>
          </div>

          {/* Benchmark Compliance */}
          <div className="p-4 space-y-1">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-emerald-600" />
              <span>{isRtl ? 'تحقيق المستهدف (≥90%)' : 'Exceeds Goal (≥90%)'}</span>
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-emerald-700">{insights.benchmarkPct}%</span>
              <span className="text-[11px] text-slate-500">
                ({sortedStats.filter((s) => s.avgScore >= 90).length}/{sortedStats.length})
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {isRtl ? 'من أصحاب التقييمات المكتملة' : 'Of staff with all three months published'}
            </p>
          </div>
        </div>
      )}

      {!sortedStats.length ? (
        <div className="flex items-center gap-4 p-6 text-slate-600 dark:text-slate-300" role="status">
          <Calendar className="size-5 shrink-0 text-blue-600 dark:text-blue-300" />
          <div>
            <h3 className="font-semibold">{isRtl ? 'لم يكتمل تقييم الربع بعد' : 'No complete quarterly scores yet'}</h3>
            <p className="mt-1 text-xs leading-5">
              {isRtl ? 'يظهر الموظف في الترتيب عند نشر تقييماته لشهور الربع الثلاثة.' : 'Rankings include employees with a published review in each of the three months.'}
            </p>
          </div>
        </div>
      ) : (
      <div className="p-5 space-y-4">
        {/* Quick Visibility Controls for Members Mode */}
        {aggregationMode === 'members' && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-600">
                {isRtl ? 'التحكم في خطوط الموظفين:' : 'Line Visibility:'}
              </span>
              <button
                onClick={showAllMembers}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition"
              >
                {isRtl ? 'إظهار الكل' : 'Show All'}
              </button>
              <button
                onClick={showTopFiveOnly}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition"
              >
                {isRtl ? 'أعلى 5 فقط' : 'Top 5 Only'}
              </button>
            </div>
            <span className="text-slate-400 text-[11px]">
              {isRtl
                ? 'اضغط على الاسم لإظهار الخط أو إخفائه، وعلى صف الموظف لتمييزه.'
                : 'Toggle a line by name or highlight it from the table.'}
            </span>
          </div>
        )}

        {/* Line Chart */}
        <div className="h-[360px] w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 15, right: 25, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="monthName"
                stroke="#64748b"
                tick={{ fill: '#475569', fontSize: 12, fontWeight: 600 }}
                axisLine={{ stroke: '#cbd5e1' }}
              />
              <YAxis
                domain={[0, 100]}
                stroke="#64748b"
                tick={{ fill: '#475569', fontSize: 11 }}
                tickFormatter={(val) => `${val}%`}
                axisLine={{ stroke: '#cbd5e1' }}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (active && payload && payload.length) {
                    return (
                      <div className="bg-slate-900 text-white p-3.5 rounded-xl shadow-xl border border-slate-700 text-xs min-w-[210px] space-y-2">
                        <div className="font-bold text-slate-200 border-b border-slate-700 pb-1.5 flex items-center justify-between">
                          <span>{label}</span>
                          <span className="text-[10px] font-mono text-blue-400">{quarter} {year}</span>
                        </div>
                        <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                          {payload.map((entry: any) => {
                            const isAvg = entry.dataKey === 'team_avg';
                            return (
                              <div
                                key={entry.dataKey}
                                className={`flex items-center justify-between gap-3 ${
                                  isAvg ? 'font-bold text-emerald-400 pt-1 border-t border-slate-800' : ''
                                }`}
                              >
                                <span className="flex items-center gap-1.5 truncate">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: entry.color }}
                                  />
                                  <span className="truncate">{entry.name}</span>
                                </span>
                                <span className="font-mono font-bold shrink-0">{entry.value}%</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />

              {/* Benchmarks */}
              <ReferenceLine
                y={95}
                stroke="#f59e0b"
                strokeDasharray="4 4"
                strokeWidth={1.5}
                label={{
                  value: isRtl ? 'استثنائي (95%)' : 'Outstanding (95%)',
                  fill: '#d97706',
                  fontSize: 10,
                  position: 'insideTopRight',
                }}
              />
              <ReferenceLine
                y={90}
                stroke="#10b981"
                strokeDasharray="4 4"
                strokeWidth={1.5}
                label={{
                  value: isRtl ? 'يفوق التوقعات (90%)' : 'Exceeds Goal (90%)',
                  fill: '#059669',
                  fontSize: 10,
                  position: 'insideBottomRight',
                }}
              />

              {/* MODE 1: INDIVIDUAL STAFF MEMBERS */}
              {aggregationMode === 'members' && (
                <>
                  {/* Team Average Line (Prominent) */}
                  <Line
                    type="monotone"
                    dataKey="team_avg"
                    name={isRtl ? 'متوسط الفريق العام' : 'Team Average'}
                    stroke="#0f172a"
                    strokeWidth={3}
                    strokeDasharray="6 4"
                    dot={{ r: 5, fill: '#0f172a', stroke: '#ffffff', strokeWidth: 2 }}
                    activeDot={{ r: 7 }}
                  />

                  {/* Individual Staff Lines */}
                  {sortedStats.map((item, index) => {
                    const isVisible = visibleMembers[item.user.id] !== false;
                    if (!isVisible) return null;

                    const isHighlighted = highlightedEmployeeId === item.user.id;
                    const strokeColor = EMPLOYEE_COLORS[index % EMPLOYEE_COLORS.length];

                    return (
                      <Line
                        key={item.user.id}
                        type="monotone"
                        dataKey={item.user.id}
                        name={isRtl ? item.user.nameAr : item.user.nameEn}
                        stroke={strokeColor}
                        strokeWidth={isHighlighted ? 3.5 : 2}
                        strokeOpacity={highlightedEmployeeId && !isHighlighted ? 0.25 : 0.9}
                        dot={{ r: isHighlighted ? 6 : 3.5, fill: strokeColor }}
                        activeDot={{ r: 6 }}
                      />
                    );
                  })}
                </>
              )}

              {/* MODE 2: DEPARTMENT AGGREGATES */}
              {aggregationMode === 'departments' && (
                <>
                  {plottedDepartments.length > 1 && <Line
                    type="monotone"
                    dataKey="team_avg"
                    name={isRtl ? 'متوسط الفريق' : 'Team average'}
                    stroke="#0f172a"
                    strokeWidth={3}
                    strokeDasharray="6 4"
                    dot={{ r: 5, fill: '#0f172a' }}
                  />}
                  {plottedDepartments.map(dept => (
                    <Line
                      key={dept.id}
                      type="monotone"
                      dataKey={`dept_${dept.id}`}
                      name={isRtl ? dept.nameAr : dept.nameEn}
                      stroke={KPI_DEPARTMENT_COLORS[dept.id]}
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  ))}
                </>
              )}

              {/* MODE 3: 4 PILLARS AGGREGATES */}
              {aggregationMode === 'pillars' && (
                <>
                  <Line
                    type="monotone"
                    dataKey="pillar_attendance"
                    name={isRtl ? 'الالتزام بالحضور (وزن 20%)' : 'Attendance Pillar (20%)'}
                    stroke={PILLAR_COLORS.attendance}
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="pillar_work"
                    name={isRtl ? 'إنجاز المهام المكانية (وزن 40%)' : 'Work Delivery Pillar (40%)'}
                    stroke={PILLAR_COLORS.work_performance}
                    strokeWidth={3}
                    dot={{ r: 5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="pillar_behavior"
                    name={isRtl ? 'السلوك المهني والعمل الجماعي (وزن 20%)' : 'Professional Behavior (20%)'}
                    stroke={PILLAR_COLORS.behavior}
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="pillar_selfdev"
                    name={isRtl ? 'التطوير الذاتي والشهادات (وزن 20%)' : 'Self-Development (20%)'}
                    stroke={PILLAR_COLORS.self_development}
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                </>
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Member Legend Pills (Only in Members Mode) */}
        {aggregationMode === 'members' && (
          <div className="pt-2">
            <span className="text-[11px] font-bold text-slate-500 block mb-2">
              {isRtl ? 'أعضاء الفريق ومفاتيح الألوان:' : 'Team Staff Legend & Line Toggles:'}
            </span>
            <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto pr-1">
              {sortedStats.map((item, idx) => {
                const color = EMPLOYEE_COLORS[idx % EMPLOYEE_COLORS.length];
                const isVisible = visibleMembers[item.user.id] !== false;
                const isHighlighted = highlightedEmployeeId === item.user.id;

                return (
                  <button
                    key={item.user.id}
                    onClick={() => toggleMemberVisibility(item.user.id)}
                    aria-pressed={isVisible}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                      isHighlighted
                        ? 'ring-2 ring-blue-500 bg-blue-50 text-blue-900 border-blue-300'
                        : isVisible
                        ? 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        : 'bg-slate-100 text-slate-400 border-dashed border-slate-300 line-through'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span>{isRtl ? item.user.nameAr : item.user.nameEn}</span>
                    <span className="font-mono text-[10px] text-slate-400">({item.avgScore}%)</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Interactive Comparison Table */}
        <div className="pt-4 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-slate-800 text-xs flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-600" />
              <span>
                {isRtl
                  ? `جدول مقارنة أداء الفريق لأشهر ${quarter} الثلاثة`
                  : `Quarterly Team Performance Matrix (${quarter} Months 1-3)`}
              </span>
            </h4>
            <span className="text-[11px] text-slate-500">
              {isRtl
                ? `${sortedStats.length} موظفاً مرتبين حسب المعدل الربع سنوي`
                : `${sortedStats.length} staff ranked by quarterly weighted score`}
            </span>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-2.5 text-center w-12">#</th>
                  <th className="p-2.5 text-start">{isRtl ? 'الموظف' : 'Staff Member'}</th>
                  <th className="p-2.5 text-start">{isRtl ? 'القسم' : 'Department'}</th>
                  <th className="p-2.5 text-center">{isRtl ? MONTH_NAMES[months[0]].ar : MONTH_NAMES[months[0]].en}</th>
                  <th className="p-2.5 text-center">{isRtl ? MONTH_NAMES[months[1]].ar : MONTH_NAMES[months[1]].en}</th>
                  <th className="p-2.5 text-center">{isRtl ? MONTH_NAMES[months[2]].ar : MONTH_NAMES[months[2]].en}</th>
                  <th className="p-2.5 text-center">{isRtl ? 'المعدل الربع سنوي' : 'Quarterly Avg'}</th>
                  <th className="p-2.5 text-center">{isRtl ? 'التغيّر بالنقاط' : 'Change (points)'}</th>
                  <th className="p-2.5 text-center">{isRtl ? 'الفئة' : 'Rating'}</th>
                  {onSelectEmployeeForEvaluation && (
                    <th className="p-2.5 text-center">{isRtl ? 'إجراء' : 'Action'}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {sortedStats.map((item, index) => {
                  const isPositive = item.trajectory >= 0;
                  const isHighlighted = highlightedEmployeeId === item.user.id;

                  return (
                    <tr
                      key={item.user.id}
                      className={`hover:bg-blue-50/50 transition cursor-pointer ${
                        isHighlighted ? 'bg-blue-50 font-bold' : ''
                      }`}
                      onClick={() => {
                        setVisibleMembers(prev => ({ ...prev, [item.user.id]: true }));
                        setHighlightedEmployeeId(
                          highlightedEmployeeId === item.user.id ? null : item.user.id
                        );
                      }}
                    >
                      <td className="p-2.5 text-center text-slate-400 font-bold">#{index + 1}</td>
                      <td className="p-2.5 font-sans font-bold text-slate-900 flex items-center gap-2">
                        <UserAvatar
                          src={item.user.avatarUrl}
                          name={isRtl ? item.user.nameAr : item.user.nameEn}
                          size="xs"
                          rounded="full"
                        />
                        <div className="truncate">
                          <span className="block truncate">{isRtl ? item.user.nameAr : item.user.nameEn}</span>
                          <span className="text-[10px] text-slate-400 font-mono">{item.user.employeeCode}</span>
                        </div>
                      </td>
                      <td className="p-2.5 font-sans text-slate-600 text-[11px] whitespace-normal">
                        {departmentNames(item.user, isRtl)}
                      </td>
                      <td className="p-2.5 text-center">{item.monthlyScores[0]?.score ?? '--'}%</td>
                      <td className="p-2.5 text-center">{item.monthlyScores[1]?.score ?? '--'}%</td>
                      <td className="p-2.5 text-center">{item.monthlyScores[2]?.score ?? '--'}%</td>
                      <td className="p-2.5 text-center font-bold text-blue-700 text-sm">
                        {item.avgScore}%
                      </td>
                      <td className="p-2.5 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            isPositive
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                          {isPositive ? `+${item.trajectory}` : `${item.trajectory}`}
                        </span>
                      </td>
                      <td className="p-2.5 text-center font-sans">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            item.avgScore >= 95
                              ? 'bg-amber-100 text-amber-800'
                              : item.avgScore >= 90
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {item.band}
                        </span>
                      </td>
                      {onSelectEmployeeForEvaluation && (
                        <td className="p-2.5 text-center">
                          {canEvaluate?.(item.user) && <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectEmployeeForEvaluation(item.user.id);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-sans text-[11px] font-bold shadow-xs transition"
                          >
                            {isRtl ? 'تقييم' : 'Score'}
                          </button>}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
