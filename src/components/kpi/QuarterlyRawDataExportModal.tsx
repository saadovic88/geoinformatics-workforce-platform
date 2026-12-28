import React, { useState, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  X,
  FileSpreadsheet,
  Download,
  Filter,
  Calendar,
  Layers,
  Database,
  CheckCircle2,
  Table,
  FileDown,
} from 'lucide-react';
import {
  QuarterType,
  kpiDepartments,
  quarterlyExportRows,
  exportRawQuarterlyPerformanceCSV,
} from '../../utils/kpiQuarterlyExport';
import { UserAvatar } from '../common/UserAvatar';
import { departmentNames } from '../../utils/departments';

interface QuarterlyRawDataExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultQuarter: QuarterType;
  year: number;
}

export const QuarterlyRawDataExportModal: React.FC<QuarterlyRawDataExportModalProps> = ({
  isOpen,
  onClose,
  defaultQuarter,
  year,
}) => {
  const { users } = useAuth();
  const { kpiRecords, attendanceRecords, tasks } = useData();
  const { isRtl } = useLanguage();

  const [selectedQuarter, setSelectedQuarter] = useState<QuarterType | 'ALL'>(defaultQuarter);
  React.useEffect(() => {
    setSelectedQuarter(defaultQuarter);
    setCopiedNotification(false);
  }, [defaultQuarter, year, isOpen]);
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  const [exportFormat, setExportFormat] = useState<'matrix' | 'time_series'>('matrix');
  const [isExporting, setIsExporting] = useState(false);
  const [copiedNotification, setCopiedNotification] = useState(false);

  const previewData = useMemo(() => isOpen ? quarterlyExportRows({
    users, kpiRecords, year, quarter: selectedQuarter, departmentFilter: selectedDepartment, format: exportFormat,
  }) : [], [users, kpiRecords, selectedQuarter, year, selectedDepartment, exportFormat, isOpen]);

  if (!isOpen) return null;

  const quartersList = [
    { id: 'Q1', nameEn: 'Q1 (Jan – Mar)', nameAr: 'الربع الأول (يناير – مارس)' },
    { id: 'Q2', nameEn: 'Q2 (Apr – Jun)', nameAr: 'الربع الثاني (أبريل – يونيو)' },
    { id: 'Q3', nameEn: 'Q3 (Jul – Sep)', nameAr: 'الربع الثالث (يوليو – سبتمبر)' },
    { id: 'Q4', nameEn: 'Q4 (Oct – Dec)', nameAr: 'الربع الرابع (أكتوبر – ديسمبر)' },
    { id: 'ALL', nameEn: 'Full year', nameAr: 'كامل العام' },
  ];

  const departmentsList = [
    { id: 'all', nameEn: 'All Departments', nameAr: 'كافة الأقسام' },
    ...kpiDepartments(users),
  ];

  const handleDownload = () => {
    setIsExporting(true);
    try {
      exportRawQuarterlyPerformanceCSV({
        quarter: selectedQuarter,
        year,
        departmentFilter: selectedDepartment,
        users,
        kpiRecords,
        attendanceRecords,
        tasks,
        format: exportFormat,
        isRtl,
      });
      setCopiedNotification(true);
      setTimeout(() => setCopiedNotification(false), 3000);
    } finally {
      setTimeout(() => setIsExporting(false), 800);
    }
  };

  const previewItems = previewData.slice(0, 5);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-6 animate-in fade-in overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col border border-slate-200 overflow-hidden text-slate-800">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white p-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-600/30 border border-emerald-400/30 text-emerald-300">
              <Database className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold">
                  {isRtl
                    ? 'تصدير بيانات الأداء'
                    : 'Export performance data'}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-mono font-bold border border-emerald-400/30">
                  {year}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {isRtl
                  ? 'ملف CSV تفصيلي يحتوي على الدرجات الشهرية الخام والمقاييس الفرعية لدعم التحليل الإحصائي ونماذج Pivot.'
                  : 'Tabular dataset containing raw monthly pillar scores, task outputs, and attendance metrics for statistical analysis.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Configuration Body */}
        <div className="p-6 space-y-6 overflow-y-auto flex-1 text-xs">
          {/* Success Banner */}
          {copiedNotification && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-semibold">
                {isRtl
                  ? 'تم تحميل ملف البيانات الخام بنجاح بصيغة CSV المتوافقة مع Excel!'
                  : 'Raw performance dataset downloaded successfully in Excel-compatible CSV format!'}
              </span>
            </div>
          )}

          {/* Filter Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-slate-50 border border-slate-200 rounded-xl">
            {/* Quarter Filter */}
            <div>
              <label className="font-bold text-slate-700 block mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                <span>{isRtl ? 'الفترة الربع سنوية:' : 'Review Quarter:'}</span>
              </label>
              <select
                value={selectedQuarter}
                onChange={(e) => setSelectedQuarter(e.target.value as QuarterType | 'ALL')}
                className="w-full p-2.5 rounded-xl bg-white border border-slate-300 font-semibold text-slate-800 shadow-xs focus:ring-2 focus:ring-emerald-500"
              >
                {quartersList.map((q) => (
                  <option key={q.id} value={q.id}>
                    {isRtl ? q.nameAr : q.nameEn}
                  </option>
                ))}
              </select>
            </div>

            {/* Department Filter */}
            <div>
              <label className="font-bold text-slate-700 block mb-1.5 flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-emerald-600" />
                <span>{isRtl ? 'القسم / الفريق:' : 'Department Filter:'}</span>
              </label>
              <select
                aria-label={isRtl ? 'القسم' : 'Department'}
                value={selectedDepartment}
                onChange={(e) => setSelectedDepartment(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-white border border-slate-300 font-semibold text-slate-800 shadow-xs focus:ring-2 focus:ring-emerald-500"
              >
                {departmentsList.map((d) => (
                  <option key={d.id} value={d.id}>
                    {isRtl ? d.nameAr : d.nameEn}
                  </option>
                ))}
              </select>
            </div>

            {/* Format Structure */}
            <div>
              <label className="font-bold text-slate-700 block mb-1.5 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-purple-600" />
                <span>{isRtl ? 'تنسيق بنية البيانات:' : 'Dataset Layout:'}</span>
              </label>
              <select
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as 'matrix' | 'time_series')}
                className="w-full p-2.5 rounded-xl bg-white border border-slate-300 font-semibold text-slate-800 shadow-xs focus:ring-2 focus:ring-emerald-500"
              >
                <option value="matrix">
                  {isRtl ? 'مصفوفة عريضة (صف لكل موظف + الأعمدة الشهرية)' : 'Wide Matrix (1 row per employee + monthly columns)'}
                </option>
                <option value="time_series">
                  {isRtl ? 'سلسلة زمنية طولية (صف لكل موظف/شهر لنماذج BI)' : 'Time-Series Long Format (1 row per emp-month for BI)'}
                </option>
              </select>
            </div>
          </div>

          <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">
            {exportFormat === 'matrix'
              ? isRtl ? 'صف لكل ربع مكتمل للموظف. يشمل الترتيب ومتوسط محاور التقييم.' : 'One row per complete employee quarter with rank and pillar averages.'
              : isRtl ? 'صف لكل تقييم شهري منشور، حتى لو لم يكتمل الربع.' : 'One row per published employee month, including incomplete quarters.'}
            {' '}{isRtl ? 'تُحسب التكليفات بتاريخ البدء، والتسليمات بتاريخ الإنجاز.' : 'Assignments use start dates and deliveries use completion dates.'}
          </p>
          {previewItems.length ? (
            <div className="space-y-3">
              <h3 className="flex items-center gap-2 font-semibold">
                <Table className="size-4 text-emerald-600" />
                {isRtl ? 'معاينة التصدير' : 'Export preview'}
                <span className="ms-auto font-normal text-slate-500">
                  {isRtl ? `عرض ${previewItems.length} من ${previewData.length}` : `Showing ${previewItems.length} of ${previewData.length}`}
                </span>
              </h3>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full whitespace-nowrap text-start text-xs">
                  <thead className="bg-slate-100 text-slate-600">
                    <tr>
                      <th className="p-3 text-start">{isRtl ? 'الموظف' : 'Employee'}</th>
                      <th className="p-3">{isRtl ? 'الفترة' : 'Period'}</th>
                      <th className="p-3">{isRtl ? 'الدرجات الشهرية' : 'Monthly scores'}</th>
                      <th className="p-3">{isRtl ? 'النتيجة' : 'Score'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewItems.map(({ employee, quarter, scores, summary, total }) => (
                      <tr key={scores[0].id}>
                        <td className="flex items-center gap-2 p-3 font-semibold">
                          <UserAvatar src={employee.avatarUrl} name={isRtl ? employee.nameAr : employee.nameEn} size="xs" rounded="full" />
                          <div>
                            {isRtl ? employee.nameAr : employee.nameEn}
                            <div className="whitespace-normal font-normal text-slate-600">{departmentNames(employee, isRtl)}</div>
                          </div>
                        </td>
                        <td dir="ltr" className="p-3 text-center">{summary ? quarter : scores[0].month} / {year}</td>
                        <td dir="ltr" className="p-3 text-center tabular-nums">{scores.map(score => score.totalScore + '%').join(' · ')}</td>
                        <td className="p-3 text-center font-bold tabular-nums">{total}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-600" role="status">
              {exportFormat === 'matrix'
                ? isRtl ? 'لا توجد أرباع مكتملة. اختر العرض الشهري لمراجعة الشهور المنشورة.' : 'No complete quarters. Select the monthly format to review published months.'
                : isRtl ? 'لا توجد تقييمات منشورة في هذه الفترة.' : 'No published reviews in this period.'}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap gap-2 items-center justify-between shrink-0">
          <span className="text-xs text-slate-500 font-mono">
            {exportFormat === 'matrix' ? 'CSV Matrix Layout' : 'CSV Long Time-Series'} • UTF-8 BOM
          </span>
          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition shadow-xs"
            >
              {isRtl ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              onClick={handleDownload}
              disabled={isExporting || !previewItems.length}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm hover:shadow-md transition disabled:opacity-50"
            >
              <FileDown className="w-4 h-4" />
              <span>
                {isExporting
                  ? isRtl ? 'جارٍ التحميل...' : 'Downloading CSV...'
                  : isRtl ? 'تحميل بيانات الأداء الخام (CSV)' : 'Download Raw Performance CSV'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
