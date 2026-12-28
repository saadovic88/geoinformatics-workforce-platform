import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  LayoutDashboard,
  BarChart3,
  Users,
  Clock,
  CalendarCheck,
  MapPin,
  Calendar,
  CheckSquare,
  ListTodo,
  Kanban,
  FileText,
  Wallet,
  ShieldCheck,
  Send,
  Award,
  Sliders,
  TrendingUp,
  FileSpreadsheet,
  Lock,
  History,
  Building,
  FileUser,
  Globe,
  X,
  ChevronDown,
} from 'lucide-react';
import { CompanyLogo } from '../common/CompanyLogo';
import { UserAvatar } from '../common/UserAvatar';
import type { accountNavigation } from '../../utils/accountNavigation';

export type ActivePage =
  | 'dashboard'
  | 'executive'
  | 'directory'
  | 'my_cv'
  | 'attendance_my'
  | 'attendance_team'
  | 'geofence_settings'
  | 'schedules'
  | 'tasks_my'
  | 'tasks_team'
  | 'tasks_kanban'
  | 'task_insights'
  | 'pm_room'
  | 'leaves_requests'
  | 'permissions_requests'
  | 'leaves_balances'
  | 'leaves_dual_approval'
  | 'leaves_wfh_field'
  | 'kpi_my'
  | 'kpi_team'
  | 'kpi_reports'
  | 'reports_center'
  | 'roles_matrix'
  | 'audit_logs'
  | 'company_settings'
  | 'notification_detail';

interface SidebarProps {
  pages: ReturnType<typeof accountNavigation>;
  activePage: ActivePage;
  onSelectPage: (page: ActivePage) => void;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onSelectPage,
  isOpenMobile,
  onCloseMobile,
  pages,
}) => {
  const { currentUser } = useAuth();
  const { t, isRtl, language, setLanguage } = useLanguage();

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isOpenMobile) return;
    const opener = document.getElementById('platform-nav-toggle');
    closeButton.current?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, [isOpenMobile]);

  const navGroups = [
    {
      titleEn: 'Dashboards',
      titleAr: 'لوحات القيادة',
      items: [
        { id: 'dashboard' as ActivePage, label: t('navDashboard'), icon: LayoutDashboard },
      ],
    },
    {
      titleEn: 'Workforce & Org',
      titleAr: 'الموظفون والهيكل',
      items: [
        { id: 'directory' as ActivePage, label: t('navEmployeeDir'), icon: Users },
        { id: 'my_cv' as ActivePage, label: isRtl ? 'سيرتي الذاتية' : 'My CV', icon: FileUser },
      ],
    },
    {
      titleEn: 'Attendance & GIS Zones',
      titleAr: 'الحضور والنطاقات الجغرافية',
      items: [
        { id: 'attendance_my' as ActivePage, label: t('navMyAttendance'), icon: Clock },
        { id: 'attendance_team' as ActivePage, label: t('navTeamAttendance'), icon: CalendarCheck },
        { id: 'geofence_settings' as ActivePage, label: t('navGeofenceSettings'), icon: MapPin },
        { id: 'schedules' as ActivePage, label: t('navSchedules'), icon: Calendar },
      ],
    },
    {
      titleEn: 'Tasks & GIS Projects',
      titleAr: 'المهام ومشاريع GIS',
      items: [
        { id: 'tasks_my' as ActivePage, label: t('navMyTasks'), icon: CheckSquare },
        { id: 'tasks_team' as ActivePage, label: t('navTeamTasks'), icon: ListTodo },
        { id: 'tasks_kanban' as ActivePage, label: t('navKanban'), icon: Kanban },
        { id: 'task_insights' as ActivePage, label: t('navTaskInsights'), icon: BarChart3 },
        { id: 'pm_room' as ActivePage, label: isRtl ? 'غرفة المشاريع PM' : 'PM project room', icon: Building },
      ],
    },
    {
      titleEn: pages.leaves_requests ? 'Leaves & Permissions' : 'Approvals',
      titleAr: pages.leaves_requests ? 'الإجازات والأذونات' : 'الاعتمادات',
      items: [
        { id: 'leaves_requests' as ActivePage, label: t('navLeaveRequests'), icon: FileText },
        { id: 'permissions_requests' as ActivePage, label: isRtl ? 'الأذونات' : 'Permissions', icon: Clock },
        { id: 'leaves_balances' as ActivePage, label: t('navLeaveBalances'), icon: Wallet },
        { id: 'leaves_dual_approval' as ActivePage, label: isRtl ? 'مركز اعتماد القسم' : 'Department Approval Center', icon: ShieldCheck },
        { id: 'leaves_wfh_field' as ActivePage, label: isRtl ? 'العمل عن بُعد' : 'Remote work', icon: Send },
      ],
    },
    {
      titleEn: 'KPI & Performance',
      titleAr: 'تقييم الأداء KPI',
      items: [
        { id: 'kpi_my' as ActivePage, label: t('navMyKPI'), icon: Award },
        { id: 'kpi_team' as ActivePage, label: t('navTeamKPI'), icon: Sliders },
        { id: 'kpi_reports' as ActivePage, label: t('navKPIReports'), icon: TrendingUp },
      ],
    },
    {
      titleEn: 'Reports & Governance',
      titleAr: 'التقارير والإدارة النظامية',
      items: [
        { id: 'reports_center' as ActivePage, label: t('navReports'), icon: FileSpreadsheet },
        { id: 'roles_matrix' as ActivePage, label: t('navRolesPerms'), icon: Lock },
        { id: 'audit_logs' as ActivePage, label: t('navAuditLogs'), icon: History },
      ],
    },
  ];

  return (
    <>
      {/* Mobile backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="platform-nav-shade fixed inset-0 bg-slate-950/55 z-[49] lg:hidden"
        />
      )}

      <aside
        id="platform-navigation"
        data-open={!!isOpenMobile}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && isOpenMobile) onCloseMobile?.();
        }}
        className={`platform-sidebar fixed top-0 bottom-0 ${
          isRtl ? 'right-0' : 'left-0'
        } z-50 w-[min(22rem,calc(100vw-1rem))] bg-slate-900 text-slate-300 flex flex-col shadow-2xl transition-transform duration-300 ease-out border-slate-800 lg:w-64 lg:shadow-none ${
          isRtl ? 'border-l' : 'border-r'
        } lg:static lg:translate-x-0 ${
          isOpenMobile ? 'translate-x-0' : isRtl ? 'translate-x-full' : '-translate-x-full'
        }`}
      >
        {/* Sidebar Header */}
        <div className="platform-sidebar-brand min-h-16 p-4 border-b border-slate-800 flex items-center justify-between">
          <CompanyLogo size="sm" showText={true} textClassName="text-white [&_span.font-black]:text-white [&_span.text-blue-600]:text-blue-400" />
          {isOpenMobile && (
            <button ref={closeButton} onClick={onCloseMobile} className="grid h-11 w-11 place-items-center rounded-xl text-slate-300 hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-blue-400 lg:hidden" aria-label={isRtl ? 'إغلاق القائمة' : 'Close navigation'}>
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Scrollable Nav Groups */}
        <nav aria-label={isRtl ? 'التنقل الرئيسي' : 'Main navigation'} className="platform-sidebar-nav flex-1 overflow-y-auto overscroll-contain p-3 pb-5 space-y-4">
          {navGroups.map((group, idx) => {
            const visibleItems = group.items.filter((item) => pages[item.id]);
            if (visibleItems.length === 0) return null;
            const isExpanded = expandedGroups[group.titleEn] !== false;

            return (
              <div key={idx} className="space-y-1">
                <button
                  type="button"
                  onClick={() => setExpandedGroups((previous) => ({ ...previous, [group.titleEn]: !isExpanded }))}
                  aria-expanded={isExpanded}
                  aria-controls={`platform-nav-group-${idx}`}
                  className="w-full min-h-9 px-3 text-[11px] font-bold text-slate-400 tracking-wide mb-1 flex items-center justify-between rounded-lg hover:bg-slate-800 hover:text-slate-200 transition focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-inset"
                >
                  <span>{isRtl ? group.titleAr : group.titleEn}</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? '' : isRtl ? 'rotate-90' : '-rotate-90'}`} />
                </button>
                <div id={`platform-nav-group-${idx}`} className="platform-nav-fold" inert={!isExpanded}>
                  <div className="min-h-0 space-y-1 overflow-hidden">
                    {visibleItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = activePage === item.id;
                      return (
                        <button
                          key={item.id}
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => {
                            onSelectPage(item.id);
                            onCloseMobile?.();
                          }}
                          className={`platform-nav-item min-h-11 w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition duration-150 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-inset ${
                            isActive
                              ? 'bg-blue-600 text-white shadow-sm ring-1 ring-blue-400/70 font-semibold'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </nav>

        {/* Language Switcher + User Mini Card in Footer */}
        <div className="p-3 border-t border-slate-800 bg-slate-950/60 space-y-2.5">
          <button
            onClick={() => setLanguage(language === 'en' ? 'ar' : 'en')}
            className="min-h-11 w-full flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-[11px] font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-400"
          >
            <div className="flex items-center gap-2">
              <Globe className="w-3.5 h-3.5 text-blue-400" />
              <span>{isRtl ? 'لغة المنظومة' : 'Language'}</span>
            </div>
            <span className="px-2 py-0.5 rounded-md bg-blue-600/30 text-blue-300 font-bold">
              {language === 'en' ? 'العربية' : 'English'}
            </span>
          </button>

          <div className="flex items-center gap-2.5 pt-1">
            <UserAvatar
              src={currentUser.avatarUrl}
              name={isRtl ? currentUser.nameAr : currentUser.nameEn}
              size="sm"
              rounded="full"
              className="border-slate-700"
            />
            <div className="truncate flex-1">
              <p className="text-xs font-bold text-white truncate">
                {isRtl ? currentUser.nameAr : currentUser.nameEn}
              </p>
              <p className="text-[10px] text-blue-400 truncate">
                {currentUser.employeeCode} • {isRtl ? currentUser.jobTitleAr : currentUser.jobTitleEn}
              </p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
