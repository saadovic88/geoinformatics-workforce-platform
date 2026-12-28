import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { User } from '../../types';
import {
  Search,
  Filter,
  Users,
  Building,
  Phone,
  Mail,
  ExternalLink,
  Download,
  Camera,
  ShieldAlert,
  ScanSearch,
  X,
} from 'lucide-react';
import { EmployeeProfileModal } from './EmployeeProfileModal';
import { exportToExcel, exportIndividualEmployeeDossierWord } from '../../utils/exportUtils';
import { UserAvatar } from '../common/UserAvatar';
import { approvedVacationEmployeeIds, isActiveStaff } from '../../utils/executiveSummary';

interface EmployeeDirectoryProps {
  initialDepartmentId?: string;
  initialVacationDate?: string;
}

export const EmployeeDirectory: React.FC<EmployeeDirectoryProps> = ({ initialDepartmentId, initialVacationDate }) => {
  const { users, uploadAvatar, isFullAccessUser } = useAuth();
  const { attendanceRecords, kpiRecords, leaveBalances, leaveRequests, tasks, geofenceZones } = useData();
  const { t, isRtl } = useLanguage();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState(initialDepartmentId ?? 'all');
  const [vacationDate, setVacationDate] = useState(initialVacationDate);
  const [selectedUserForModal, setSelectedUserForModal] = useState<User | null>(null);
  const [uploadingEmpId, setUploadingEmpId] = useState<string | null>(null);
  const cardFileInputRef = React.useRef<HTMLInputElement>(null);

  // This is deliberately a second UI boundary in addition to routing and RLS.
  // Only the named full-access leaders can inspect another employee's dossier.
  if (!isFullAccessUser) {
    return (
      <section className="max-w-xl mx-auto mt-12 bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-xs">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">{isRtl ? 'وصول مقيّد' : 'Restricted workspace'}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          {isRtl ? 'عرض ملف الموظف متاح للمسؤولين المخولين فقط.' : 'Employee files are available only to authorised administrators.'}
        </p>
      </section>
    );
  }

  const handleCardPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file && uploadingEmpId) {
      const targetUser = users.find((u) => u.id === uploadingEmpId);
      if (targetUser) await uploadAvatar(file, targetUser);
      setUploadingEmpId(null);
    }
  };

  const vacationers = vacationDate ? approvedVacationEmployeeIds(leaveRequests, vacationDate) : undefined;
  const filteredUsers = users.filter((u) => {
    if (!isActiveStaff(u) || (vacationers && !vacationers.has(u.id))) return false;
    const matchesSearch =
      u.nameEn.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.nameAr.includes(searchQuery) ||
      u.employeeCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.jobTitleEn.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesDept = selectedDept === 'all' || u.departmentId === selectedDept;
    return matchesSearch && matchesDept;
  });

  const handleExportDirectory = () => {
    const headers = ['Code', 'Name EN', 'Name AR', 'Job Title', 'Department', 'Email', 'Phone', 'Joining Date'];
    const rows = filteredUsers.map((u) => [
      u.employeeCode,
      u.nameEn,
      u.nameAr,
      u.jobTitleEn,
      u.departmentId,
      u.email,
      u.phone,
      u.joiningDate,
    ]);
    exportToExcel('Geoinformatics_Employee_Directory', headers, rows, 'Employees');
  };

  const departments = [
    { id: 'all', label: t('all') },
    { id: 'executive', label: isRtl ? 'الإدارة التنفيذية' : 'Executive' },
    { id: 'gis', label: isRtl ? 'نظم المعلومات الجغرافية' : 'GIS' },
    { id: 'remote_sensing', label: isRtl ? 'الاستشعار عن بعد' : 'Remote Sensing' },
    { id: 'technical', label: isRtl ? 'التقنية' : 'Technical' },
    { id: 'training', label: isRtl ? 'التدريب' : 'Training' },
    { id: 'administrative', label: isRtl ? 'الإدارية' : 'Administrative' },
    { id: 'management', label: isRtl ? 'الإدارة' : 'Management' },
    { id: 'hr', label: isRtl ? 'الموارد البشرية' : 'Human resources' },
  ].filter(dept => !['management', 'hr'].includes(dept.id) || users.some(user => isActiveStaff(user) && user.departmentId === dept.id));
  const currentDepartment = departments.find(dept => dept.id === selectedDept);

  return (
    <div className="space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Top Controls */}
      <div className="flex flex-col gap-5 border-b border-slate-200 pb-5 dark:border-slate-700 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">{isRtl ? 'دليل الموظفين' : 'Employee directory'}</h1>
            <span className="border-s border-slate-300 ps-3 text-sm tabular-nums text-slate-600 dark:border-slate-600 dark:text-slate-300">
              {filteredUsers.length} {isRtl ? 'موظفاً' : 'Employees'}
            </span>
          </div>
          {vacationDate || selectedDept !== 'all' ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-blue-800 dark:text-blue-200">
              <Filter aria-hidden="true" className="h-4 w-4" />
              {vacationDate && (
                <button
                  type="button"
                  onClick={() => setVacationDate(undefined)}
                  aria-label={isRtl ? 'إزالة فلتر الإجازات' : 'Remove vacation filter'}
                  className="flex min-h-10 items-center gap-2 rounded-lg bg-blue-50 px-3 hover:bg-blue-100 dark:bg-blue-950 dark:hover:bg-blue-900"
                >
                  {isRtl ? 'في إجازة معتمدة' : 'On approved leave'}
                  <bdi className="tabular-nums">{vacationDate}</bdi>
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              )}
              {selectedDept !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedDept('all')}
                  aria-label={isRtl ? 'إزالة فلتر القسم' : 'Remove department filter'}
                  className="flex min-h-10 items-center gap-2 rounded-lg bg-blue-50 px-3 hover:bg-blue-100 dark:bg-blue-950 dark:hover:bg-blue-900"
                >
                  {currentDepartment?.label ?? selectedDept}
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              )}
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              {isRtl
                ? 'ابحث عن زميل، بيانات الاتصال، أو ملف الموظف.'
                : 'Find a colleague, contact details, or an employee record.'}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 lg:w-auto">
          <div className="relative flex-1 md:w-64">
            <Search className={`w-4 h-4 text-slate-400 absolute top-2.5 ${isRtl ? 'right-3' : 'left-3'}`} />
            <input
              type="text"
              placeholder={t('search')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={isRtl ? 'البحث في دليل الموظفين' : 'Search employee directory'}
              className={`min-h-11 w-full py-2 ${
                isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'
              } rounded-lg bg-white border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-blue-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100`}
            />
          </div>

          <button
            onClick={handleExportDirectory}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:border-blue-400 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-blue-300 flex items-center gap-2"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('exportCsv')}</span>
          </button>
        </div>
      </div>

      {/* Department Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 pb-2 dark:border-slate-700" aria-label={isRtl ? 'الأقسام' : 'Departments'}>
        {departments.map((d) => (
          <button
            key={d.id}
            onClick={() => setSelectedDept(d.id)}
            aria-pressed={selectedDept === d.id}
            className={`min-h-10 px-3 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
              selectedDept === d.id
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {d.label}
          </button>
        ))}
      </div>

      {/* Employee Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredUsers.map((employee) => {
          const kpi = kpiRecords
            .filter((k) => k.employeeId === employee.id)
            .sort((a, b) => (b.year - a.year) || (b.month - a.month))[0];
          const att = attendanceRecords.find((a) => a.employeeId === employee.id);

          return (
            <div
              key={employee.id}
              className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-700 flex flex-col justify-between space-y-4"
            >
              <div className="flex items-start gap-3.5">
                <div className="relative group shrink-0">
                  <UserAvatar
                    src={employee.avatarUrl}
                    name={isRtl ? employee.nameAr : employee.nameEn}
                    size="lg"
                    rounded="xl"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setUploadingEmpId(employee.id);
                      cardFileInputRef.current?.click();
                    }}
                    title={isRtl ? 'رفع أو تغيير صورة الموظف' : 'Change employee photo'}
                    className="absolute -bottom-1 -right-1 p-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white shadow-md border border-white transition flex items-center justify-center cursor-pointer opacity-80 group-hover:opacity-100 hover:scale-110"
                  >
                    <Camera className="w-2.5 h-2.5" />
                  </button>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-mono font-bold text-blue-700">
                      {employee.employeeCode}
                    </span>
                  </div>
                  <h3 className="mt-1 break-words text-base font-bold leading-6 text-slate-900 dark:text-slate-50">
                    {isRtl ? employee.nameAr : employee.nameEn}
                  </h3>
                  <p className="mt-1 break-words text-sm leading-5 text-slate-600 dark:text-slate-300">
                    {isRtl ? employee.jobTitleAr : employee.jobTitleEn}
                  </p>
                </div>
              </div>

              {/* Contact info mini */}
              <div className="space-y-2 text-xs text-slate-600 pt-3 border-t border-slate-100 dark:border-slate-700 dark:text-slate-300">
                <div className="flex items-center gap-2 truncate">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate" dir="ltr" title={employee.email}>{employee.email}</span>
                </div>
                <div className="flex items-center gap-2 truncate">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono">{employee.phone}</span>
                </div>
              </div>

              {/* Metrics Pills */}
              <div className="grid grid-cols-[0.7fr_1.3fr] gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-700">
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 block">{isRtl ? 'أحدث KPI' : 'Latest KPI'}</span>
                  <span className={kpi ? 'font-bold text-blue-900' : 'font-semibold text-slate-400'}>
                    {kpi ? `${kpi.totalScore}%` : (isRtl ? 'غير متاح' : 'No KPI')}
                  </span>
                  {kpi && <span className="block text-[9px] text-slate-400">{kpi.month}/{kpi.year}</span>}
                </div>
                <div className="border-s border-slate-200 ps-3 dark:border-slate-700">
                  <span className="text-xs text-slate-500 dark:text-slate-400 block">{isRtl ? 'القسم' : 'Department'}</span>
                  <span className="mt-1 block break-words text-xs font-semibold leading-5 text-slate-700 dark:text-slate-200">
                    {isRtl ? t(`dept_${employee.departmentId}` as any) : employee.departmentId}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-1.5 pt-1">
                <button
                  onClick={() => setSelectedUserForModal(employee)}
                  className="min-h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-400 hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <span className="inline-flex items-center justify-center gap-1.5"><ScanSearch className="w-3.5 h-3.5" />{isRtl ? 'تفاصيل الموظف' : 'Employee details'}</span>
                </button>
                <button
                  onClick={() => {
                    const empAtt = attendanceRecords.filter((r) => r.employeeId === employee.id);
                    const empLeaves = leaveRequests.filter((l) => l.employeeId === employee.id);
                    const empBalances = leaveBalances.filter((b) => b.employeeId === employee.id);
                    const empTasks = tasks.filter((t) => t.assigneeIds.includes(employee.id));
                    const empKpi = kpiRecords.filter((k) => k.employeeId === employee.id).sort((a, b) => (b.year - a.year) || (b.month - a.month));
                    void exportIndividualEmployeeDossierWord(employee, empAtt, empLeaves, empBalances, empTasks, empKpi, isFullAccessUser ? geofenceZones : undefined);
                  }}
                  title={isRtl ? 'تنزيل ملف الموظف Word' : 'Download employee Word file'}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'Word' : 'Word'}</span>
                </button>
                <button
                  onClick={() => undefined}
                  title="Switch to this user session"
                  className="hidden px-2.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="text-[10px] hidden sm:inline">{isRtl ? 'دخول' : 'Act As'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {filteredUsers.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center dark:border-slate-600"><Search className="mx-auto h-7 w-7 text-slate-400" /><h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">{isRtl ? 'لا توجد نتائج' : 'No matching employees'}</h2><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{isRtl ? 'جرّب اسمًا آخر أو اختر قسمًا مختلفًا.' : 'Try a different name or department.'}</p></div>}

      {/* Full Profile Modal */}
      <EmployeeProfileModal
        user={selectedUserForModal}
        onClose={() => setSelectedUserForModal(null)}
      />

      <input
        ref={cardFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
                onChange={(event) => { void handleCardPhotoUpload(event); }}
      />
    </div>
  );
};
