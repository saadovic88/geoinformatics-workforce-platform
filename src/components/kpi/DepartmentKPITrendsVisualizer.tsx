import React, { useMemo, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { BarChart3 } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { companyDate } from '../../utils/companyDate';

export interface DepartmentKPITrendsVisualizerProps { className?: string; onOpenQuarterlyModal?: () => void; allowExport?: boolean }
const departments = [
  { id: 'gis', ar: 'نظم المعلومات الجغرافية', en: 'GIS', color: '#2563eb' },
  { id: 'remote_sensing', ar: 'الاستشعار عن بُعد', en: 'Remote sensing', color: '#7c3aed' },
  { id: 'administrative', ar: 'الشؤون الإدارية', en: 'Administration', color: '#059669' },
  { id: 'technical', ar: 'الأنظمة التقنية', en: 'Technical systems', color: '#0891b2' },
];

export const DepartmentKPITrendsVisualizer: React.FC<DepartmentKPITrendsVisualizerProps> = ({ className = '' }) => {
  const { isRtl } = useLanguage();
  const { kpiRecords } = useData();
  const { users } = useAuth();
  const [department, setDepartment] = useState('all');
  const [quarter, setQuarter] = useState('all');
  const [year, setYear] = useState(Number(companyDate().slice(0, 4)));
  const years = [...new Set([year, ...kpiRecords.map((record) => record.year)])].sort((a, b) => b - a);
  const data = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => {
      const month = i + 1;
      const result: Record<string, string | number | null> = { month, label: new Intl.DateTimeFormat(isRtl ? 'ar-EG' : 'en', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(year, i, 1))) };
      for (const dept of departments) {
        const records = kpiRecords.filter((record) => record.year === year && record.month === month && record.status === 'published' && Number.isFinite(record.totalScore) && users.some((user) => user.id === record.employeeId && user.departmentId === dept.id));
        const employeeScores = new Map<string, number[]>();
        records.forEach((record) => employeeScores.set(record.employeeId, [...(employeeScores.get(record.employeeId) || []), record.totalScore]));
        const scores = [...employeeScores.values()].map((values) => values.reduce((a, b) => a + b, 0) / values.length);
        result[dept.id] = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10 : null;
      }
      return result;
    }).filter((item) => quarter === 'all' || Math.ceil(Number(item.month) / 3) === Number(quarter));
  }, [kpiRecords, users, year, quarter, isRtl]);
  const displayed = departments.filter((item) => department === 'all' || item.id === department);
  const hasData = data.some((item) => displayed.some((dept) => item[dept.id] != null));
  return <section className={`rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900 ${className}`}>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><BarChart3 className="h-5 w-5 text-blue-600" />{isRtl ? 'أداء الأقسام' : 'Department performance'}</h2><p className="mt-1 text-xs text-slate-500">{isRtl ? 'متوسط التقييمات المنشورة لكل موظف.' : 'Average published employee evaluations.'}</p></div>
      <div className="flex flex-wrap gap-2"><select aria-label={isRtl ? 'القسم' : 'Department'} value={department} onChange={(e) => setDepartment(e.target.value)} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"><option value="all">{isRtl ? 'كل الأقسام' : 'All departments'}</option>{departments.map((d) => <option key={d.id} value={d.id}>{isRtl ? d.ar : d.en}</option>)}</select><select aria-label={isRtl ? 'الفترة' : 'Period'} value={quarter} onChange={(e) => setQuarter(e.target.value)} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"><option value="all">{isRtl ? 'العام كله' : 'Full year'}</option>{[1,2,3,4].map((q) => <option key={q} value={q}>Q{q}</option>)}</select><select aria-label={isRtl ? 'السنة' : 'Year'} value={year} onChange={(e) => setYear(Number(e.target.value))} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">{years.map((y) => <option key={y}>{y}</option>)}</select></div></div>
    {hasData ? <><div className="mt-6 h-72 w-full" dir="ltr"><ResponsiveContainer width="100%" height="100%"><LineChart data={data}><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" /><XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis domain={[0,100]} unit="%" tick={{ fontSize: 11 }} /><Tooltip formatter={(value) => `${value}%`} />{displayed.map((d) => <Line key={d.id} name={isRtl ? d.ar : d.en} dataKey={d.id} stroke={d.color} strokeWidth={2.5} connectNulls={false} />)}</LineChart></ResponsiveContainer></div><div className="mt-4 flex flex-wrap gap-4">{displayed.map((d) => <span key={d.id} className="flex items-center gap-2 text-xs text-slate-600"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />{isRtl ? d.ar : d.en}</span>)}</div></> : <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-12 text-center text-sm text-slate-500">{isRtl ? 'لا توجد تقييمات منشورة للفترة المختارة.' : 'No published evaluations for this period.'}</div>}
  </section>;
};
export default DepartmentKPITrendsVisualizer;
