import React, { useMemo, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { BarChart3 } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useCompanyDate } from '../../hooks/useCompanyDate';
import { publishedMonthlyScores, meanScore } from '../../utils/kpiSummary';
import { hasPersonalKpi } from '../../utils/accountNavigation';
import { DEPARTMENT_IDS, departmentName, employeeDepartments } from '../../utils/departments';
import type { DepartmentId } from '../../types';
import { Drilldown, Next } from '../dashboards/DashboardElements';

export interface DepartmentKPITrendsVisualizerProps {
  year?: number;
  className?: string;
  onOpenQuarterlyModal?: () => void;
  allowExport?: boolean;
  onOpenDepartment?: (departmentId: DepartmentId) => void;
}
export const KPI_DEPARTMENT_COLORS: Record<DepartmentId, string> = {
  gis: '#2563eb', remote_sensing: '#7c3aed', business: '#db2777', administrative: '#059669',
  executive: '#64748b', technical: '#0891b2', management: '#b45309', training: '#d97706', hr: '#9333ea',
};

export const DepartmentKPITrendsVisualizer: React.FC<DepartmentKPITrendsVisualizerProps> = ({ className = '', year: selectedYear, onOpenDepartment }) => {
  const { isRtl } = useLanguage();
  const { kpiRecords } = useData();
  const { users } = useAuth();
  const [department, setDepartment] = useState('all');
  const [quarter, setQuarter] = useState('all');
  const currentYear = Number(useCompanyDate().slice(0, 4));
  const [customYear, setYear] = useState<number>();
  const year = selectedYear ?? customYear ?? currentYear;
  const directory = useMemo(() => new Map(users.filter(user => user.status === 'active' && hasPersonalKpi(user))
    .map(user => [user.id, employeeDepartments(user)])), [users]);
  const departments = useMemo(() => {
    const ids = new Set([...directory.values()].flat());
    return DEPARTMENT_IDS.filter(id => ids.has(id)).map(id => ({
      id, name: departmentName(id, isRtl), color: KPI_DEPARTMENT_COLORS[id],
    }));
  }, [directory, isRtl]);
  const scores = useMemo(() => publishedMonthlyScores(kpiRecords.filter(record => directory.has(record.employeeId))), [kpiRecords, directory]);
  const years = [...new Set([year, currentYear, ...scores.map(score => score.year)])].sort((a, b) => b - a);
  const data = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => {
      const month = i + 1;
      const result: Record<string, string | number | null> = { month, label: new Intl.DateTimeFormat(isRtl ? 'ar-EG' : 'en', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(year, i, 1))) };
      for (const dept of departments) {
        const values = scores.filter(record => record.year === year && record.month === month && directory.get(record.employeeId)?.includes(dept.id));
        result[dept.id] = meanScore(values.map(record => record.totalScore)) ?? null;
      }
      return result;
    }).filter((item) => quarter === 'all' || Math.ceil(Number(item.month) / 3) === Number(quarter));
  }, [scores, departments, directory, year, quarter, isRtl]);
  const displayed = departments.filter((item) => department === 'all' || item.id === department);
  const monthsWithScores = data.filter(item => displayed.some(dept => item[dept.id] != null));
  const singleMonth = monthsWithScores.length === 1 ? monthsWithScores[0] : null;
  const plotted = displayed.filter(dept => monthsWithScores.some(item => item[dept.id] != null));
  const select = 'min-h-10 min-w-0 max-w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 dark:border-slate-700';

  return (
    <section className={'@container min-w-0 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900 sm:p-5 ' + className}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <BarChart3 size={19} className="shrink-0 text-blue-600" />{isRtl ? 'أداء الأقسام' : 'Department performance'}
          </h2>
          <p className="mt-1 text-xs text-slate-600">{isRtl ? 'متوسط التقييمات المنشورة لكل موظف.' : 'Average published employee evaluations.'}</p>
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap gap-2">
          <select aria-label={isRtl ? 'القسم' : 'Department'} value={department} onChange={e => setDepartment(e.target.value)}
            className={select + ' w-full @[30rem]:w-auto'}>
            <option value="all">{isRtl ? 'كل الأقسام' : 'All departments'}</option>
            {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <select aria-label={isRtl ? 'الفترة' : 'Period'} value={quarter} onChange={e => setQuarter(e.target.value)} className={select}>
            <option value="all">{isRtl ? 'العام كله' : 'Full year'}</option>
            {[1,2,3,4].map(q => <option key={q} value={q}>Q{q}</option>)}
          </select>
          {selectedYear === undefined && <select aria-label={isRtl ? 'السنة' : 'Year'} value={year}
            onChange={e => setYear(Number(e.target.value))} className={select}>
            {years.map(y => <option key={y}>{y}</option>)}
          </select>}
        </div>
      </div>
      {singleMonth ? (
        <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-700">
          <h3 className="mb-4 text-sm font-bold text-slate-800">
            {new Intl.DateTimeFormat(isRtl ? 'ar-EG' : 'en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
              .format(Date.UTC(year, Number(singleMonth.month) - 1, 1))}
          </h3>
          <ul className={onOpenDepartment ? 'space-y-1' : 'space-y-4'}>
            {displayed.map(dept => {
              const value = singleMonth[dept.id];
              return (
                <li key={dept.id}>
                  <Drilldown onOpen={onOpenDepartment && (() => onOpenDepartment(dept.id))}
                    className={'group grid w-full grid-cols-[minmax(0,1fr)_4rem] items-center gap-x-3 gap-y-2 rounded-lg text-start @[33rem]:grid-cols-[11rem_minmax(0,1fr)_4rem]' + (onOpenDepartment ? ' min-h-11 py-2' : '')}>
                    <span className="flex items-center gap-1 text-[13px] font-semibold text-slate-700">{dept.name}{onOpenDepartment && <Next />}</span>
                    <span aria-hidden className="order-last col-span-2 block h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700 @[33rem]:order-none @[33rem]:col-span-1">
                      {typeof value === 'number' && <span className="block h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300"
                        style={{ width: value + '%', backgroundColor: dept.color }} />}
                    </span>
                    <span className="text-end text-sm font-bold text-slate-900 tabular-nums">
                      {typeof value === 'number'
                        ? <bdi dir="ltr">{value.toFixed(1)}%</bdi>
                        : <span className="font-normal text-slate-500" title={isRtl ? 'لا توجد تقييمات منشورة' : 'No published evaluations'}>—</span>}
                    </span>
                  </Drilldown>
                </li>
              );
            })}
          </ul>
        </div>
      ) : monthsWithScores.length ? <>
        <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2">
          {plotted.map(d => <Drilldown key={d.id} onOpen={onOpenDepartment && (() => onOpenDepartment(d.id))}
            className={'group flex items-center gap-2 rounded-lg text-start text-xs font-medium text-slate-700' + (onOpenDepartment ? ' min-h-11 px-1.5' : '')}>
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.color }} />{d.name}{onOpenDepartment && <Next />}
          </Drilldown>)}
        </div>
        <div className="mt-4 h-60 w-full min-w-0 text-slate-600 @[33rem]:h-72" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ left: 0, right: 20, top: 10, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.2} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'currentColor' }} minTickGap={14} interval="preserveStartEnd"
                tickMargin={10} axisLine={false} tickLine={false} />
              <YAxis domain={[0, 100]} width={40} unit="%" tick={{ fontSize: 11, fill: 'currentColor' }} axisLine={false} tickLine={false} />
              <Tooltip formatter={value => value + '%'} labelFormatter={label => label + ' ' + year}
                contentStyle={{ backgroundColor: '#102737', border: 0, borderRadius: 10, color: '#fff', fontSize: 12 }}
                itemStyle={{ color: '#fff' }} />
              {plotted.map(d => <Line key={d.id} name={d.name} dataKey={d.id} stroke={d.color} strokeWidth={2.5}
                dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </> : (
        <p role="status" className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
          {isRtl ? 'لا توجد تقييمات منشورة للفترة المختارة.' : 'No published evaluations for this period.'}
        </p>
      )}
    </section>
  );
};
export default DepartmentKPITrendsVisualizer;
