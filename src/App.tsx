import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider, useData } from './context/DataContext';

import { Navbar } from './components/layout/Navbar';
import { DashboardLoading } from './components/dashboards/DashboardElements';
import { Sidebar, ActivePage } from './components/layout/Sidebar';
import { LoginView } from './components/auth/LoginView';
import { WelcomeOverlay } from './components/auth/WelcomeOverlay';
import { PwaInstallPrompt } from './components/common/PwaInstallPrompt';
import { getCurrentCoordinates } from './utils/geoUtils';
import { COMPANY_TIME_ZONE } from './utils/companyDate';
import { PersonalAssistant } from './components/common/PersonalAssistant';
import { NotificationDetail } from './components/common/NotificationDetail';
import { resolveNotificationTarget } from './utils/notificationTarget';
import type { DashboardTarget } from './utils/executiveSummary';
import { accountDestination, accountNavigation } from './utils/accountNavigation';
import { useAutomaticPushNotifications } from './hooks/useAutomaticPushNotifications';

const CheckOutSummaryModal = React.lazy(() => import('./components/attendance/CheckOutSummaryModal').then((module) => ({ default: module.CheckOutSummaryModal })));
const EmployeeDashboard = React.lazy(() => import('./components/dashboards/EmployeeDashboard').then((module) => ({ default: module.EmployeeDashboard })));
const ExecutiveDashboard = React.lazy(() => import('./components/dashboards/ExecutiveDashboard').then((module) => ({ default: module.ExecutiveDashboard })));
const EmployeeDirectory = React.lazy(() => import('./components/directory/EmployeeDirectory').then((module) => ({ default: module.EmployeeDirectory })));
const DepartmentDetails = React.lazy(() => import('./components/dashboards/DepartmentDetails').then((module) => ({ default: module.DepartmentDetails })));
const MyCVView = React.lazy(() => import('./components/profile/MyCVView').then((module) => ({ default: module.MyCVView })));
const AttendanceDashboard = React.lazy(() => import('./components/attendance/AttendanceDashboard').then((module) => ({ default: module.AttendanceDashboard })));
const GeofenceSettingsView = React.lazy(() => import('./components/admin/GeofenceSettingsView').then((module) => ({ default: module.GeofenceSettingsView })));
const SchedulesHolidaysView = React.lazy(() => import('./components/admin/SchedulesHolidaysView').then((module) => ({ default: module.SchedulesHolidaysView })));
const TasksView = React.lazy(() => import('./components/tasks/TasksView').then((module) => ({ default: module.TasksView })));
const TaskPerformanceInsights = React.lazy(() => import('./components/tasks/TaskPerformanceInsights').then((module) => ({ default: module.TaskPerformanceInsights })));
const PMRoom = React.lazy(() => import('./components/pm/PMRoom').then((module) => ({ default: module.PMRoom })));
const LeaveManagement = React.lazy(() => import('./components/leaves/LeaveManagement').then((module) => ({ default: module.LeaveManagement })));
const KPIDashboard = React.lazy(() => import('./components/kpi/KPIDashboard').then((module) => ({ default: module.KPIDashboard })));
const ReportsCenter = React.lazy(() => import('./components/reports/ReportsCenter').then((module) => ({ default: module.ReportsCenter })));
const RolesPermissionsView = React.lazy(() => import('./components/admin/RolesPermissionsView').then((module) => ({ default: module.RolesPermissionsView })));
const CompanySettingsView = React.lazy(() => import('./components/admin/CompanySettingsView').then((module) => ({ default: module.CompanySettingsView })));

const MainAppContent: React.FC = () => {
  const { isAuthenticated, pendingLogoutSummary, setPendingLogoutSummary, currentUser, isFullAccessUser, hasPermission, welcomeUser, dismissWelcome } = useAuth();
  useAutomaticPushNotifications(isAuthenticated ? currentUser?.id : undefined);
  const { leaveRequests, attendanceRecords, kpiRecords, dataReady, recordsStale, balancesStale,
    lastSyncedAt, isSyncing, refreshCompanyData, saveError } = useData();
  const [requestedPage, setActivePage] = useState<ActivePage>('dashboard');
  const [dashboardTarget, setDashboardTarget] = useState<DashboardTarget | null>(null);
  const [assistantDock, setAssistantDock] = useState<HTMLDivElement | null>(null);
  const [isSidebarOpenMobile, setIsSidebarOpenMobile] = useState(false);
  useEffect(() => {
    if (!isSidebarOpenMobile) return;
    const wideScreen = window.matchMedia('(min-width: 64rem)');
    const closeOnDesktop = () => {
      if (wideScreen.matches) setIsSidebarOpenMobile(false);
    };
    closeOnDesktop();
    wideScreen.addEventListener('change', closeOnDesktop);
    return () => wideScreen.removeEventListener('change', closeOnDesktop);
  }, [isSidebarOpenMobile]);
  const [manualCheckoutModal, setManualCheckoutModal] = useState(false);
  const [notificationAction, setNotificationAction] = useState<{ actionUrl: string; sequence: number } | null>(null);
  const notificationSequence = useRef(0);
  const pages = currentUser && accountNavigation(currentUser, isFullAccessUser, hasPermission('tasks', 'view'), leaveRequests);
  const canOpenDepartmentApproval = !!pages?.leaves_dual_approval;
  const notificationTarget = useMemo(() => notificationAction && currentUser ? resolveNotificationTarget(notificationAction.actionUrl, {
    userId: currentUser.id, isFullAccessUser, canReviewLeave: canOpenDepartmentApproval, leaveRequests, attendanceRecords, kpiRecords,
  }) : null, [notificationAction, currentUser?.id, isFullAccessUser, canOpenDepartmentApproval, leaveRequests, attendanceRecords, kpiRecords]);
  const navigateTo = useCallback((page: ActivePage) => {
    setNotificationAction(null);
    setDashboardTarget(null);
    setActivePage(page);
  }, []);
  const openDashboardTarget = useCallback((target: DashboardTarget) => {
    setNotificationAction(null);
    setDashboardTarget(target);
    setActivePage(target.page);
  }, []);
  const destination = notificationTarget?.page ?? requestedPage;
  const activePage = pages ? accountDestination(destination, pages) : 'dashboard';
  const mainViewportRef = useRef<HTMLElement>(null);
  const { isRtl } = useLanguage();
  const [locationMissing, setLocationMissing] = useState(false);
  const [locationNoticeDismissed, setLocationNoticeDismissed] = useState(false);
  const [checkingLocation, setCheckingLocation] = useState(false);
  const isNassar = currentUser?.email?.toLowerCase() === 'abdelrahman.nassar@geoinformatics.com';

  const requestLocation = useCallback(async () => {
    setCheckingLocation(true);
    try {
      await getCurrentCoordinates();
      setLocationMissing(false);
    } catch {
      setLocationMissing(true);
    } finally {
      setCheckingLocation(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) { setLocationNoticeDismissed(false); void requestLocation(); }
    else setLocationMissing(false);
  }, [isAuthenticated, currentUser?.id, requestLocation]);

  const handleNotificationAction = useCallback((actionUrl?: string) => {
    setDashboardTarget(null);
    notificationSequence.current += 1;
    setNotificationAction({ actionUrl: actionUrl || '', sequence: notificationSequence.current });
    setIsSidebarOpenMobile(false);
  }, []);

  // A system notification may launch a fresh PWA window or focus an existing
  // one. In both cases, navigate directly to the corresponding work item.
  useEffect(() => {
    if (!isAuthenticated || !currentUser) return;
    const openedFromPush = new URLSearchParams(window.location.search).get('notification');
    if (openedFromPush) {
      handleNotificationAction(openedFromPush);
      const remainingUrl = new URL(window.location.href);
      remainingUrl.searchParams.delete('notification');
      window.history.replaceState({}, '', `${remainingUrl.pathname}${remainingUrl.search}${remainingUrl.hash}`);
    }
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent<{ type?: string; actionUrl?: string }>) => {
      if (event.data?.type === 'OPEN_NOTIFICATION_ACTION') handleNotificationAction(event.data.actionUrl);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [handleNotificationAction, isAuthenticated, currentUser?.id]);

  // A navigation action should always reveal the new page header. Without this,
  // an administrator who navigates while scrolled down can appear to remain on
  // the previous page even though React has rendered the destination.
  useEffect(() => {
    mainViewportRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [activePage, dashboardTarget, notificationAction?.sequence]);

  if (!isAuthenticated || !currentUser || !pages) {
    return <LoginView />;
  }

  const dashboard = dashboardTarget?.page === activePage ? dashboardTarget : null;
  const directory = dashboard?.page === 'directory' ? dashboard : undefined;

  const renderActiveView = () => {
    switch (activePage) {
      case 'notification_detail':
        return <NotificationDetail notificationId={notificationTarget?.itemId} />;
      case 'executive':
      case 'dashboard':
        return pages.executive
          ? <ExecutiveDashboard assistantDockRef={setAssistantDock} onNavigate={openDashboardTarget} onOpenCheckOutModal={() => setManualCheckoutModal(true)} />
          : <EmployeeDashboard
              assistantDockRef={setAssistantDock}
              pages={pages}
              onNavigate={navigateTo}
              onOpenCheckOutModal={() => setManualCheckoutModal(true)}
              onRequestLeave={() => openDashboardTarget({ page: 'leaves_requests', action: 'create' })}
              onCreateTask={() => openDashboardTarget({ page: 'tasks_my', action: 'create' })}
              onOpenTasks={() => openDashboardTarget({ page: 'tasks_my', action: 'open' })}
              onOpenTask={(id) => handleNotificationAction(`task:${id}`)}
              onOpenKpi={(id) => handleNotificationAction(`kpi:${id}`)}
            />;
      case 'directory': {
        const departmentId = directory?.detailsFor;
        if (departmentId && isFullAccessUser) {
          return <DepartmentDetails
            departmentId={departmentId}
            assistantDockRef={setAssistantDock}
            onBack={() => navigateTo('dashboard')}
            onDirectory={() => openDashboardTarget({ page: 'directory', departmentId })}
            onOpenTask={pages.tasks_team ? taskId => openDashboardTarget({ page: 'tasks_team', taskId }) : undefined}
          />;
        }
        return <EmployeeDirectory assistantDockRef={setAssistantDock} initialDepartmentId={directory?.departmentId} initialVacationDate={directory?.vacationDate} initialMissingDate={directory?.missingDate} />;
      }
      case 'my_cv':
        return <MyCVView />;
      case 'attendance_my':
        return <AttendanceDashboard key={`${activePage}-${notificationAction?.sequence || 0}`} scope="my" initialRecordId={notificationTarget?.itemId} />;
      case 'attendance_team':
        return <AttendanceDashboard key={`${activePage}-${notificationAction?.sequence || 0}`} scope="team" initialDashboardFilter={dashboard?.page === 'attendance_team' ? dashboard : undefined} initialRecordId={notificationTarget?.itemId} />;
      case 'geofence_settings':
        return <GeofenceSettingsView />;
      case 'schedules':
        return <SchedulesHolidaysView />;
      case 'tasks_my':
        return <TasksView key={`${activePage}-${notificationAction?.sequence || 0}`} filterScope="my" initialViewMode="list" initialAction={dashboard?.page === 'tasks_my' ? dashboard.action : undefined} initialTaskId={notificationTarget?.itemId} />;
      case 'tasks_team':
        return <TasksView key={`${activePage}-${notificationAction?.sequence || 0}`} filterScope="team" initialViewMode="list" initialTaskId={dashboard?.page === 'tasks_team' ? dashboard.taskId : notificationTarget?.itemId} />;
      case 'tasks_kanban':
        return <TasksView key={`${activePage}-${notificationAction?.sequence || 0}`} filterScope={pages.tasks_my ? 'my' : 'team'} initialViewMode="kanban" initialTaskId={notificationTarget?.itemId} />;
      case 'task_insights':
        return <TaskPerformanceInsights allowExport assistantDockRef={setAssistantDock} />;
      case 'pm_room':
        return <PMRoom key={notificationAction?.sequence || 0} initialProjectId={notificationTarget?.itemId} />;
      case 'leaves_requests':
        return <LeaveManagement key={`${activePage}-${notificationAction?.sequence || 0}`} initialTab="requests" initialCreate={dashboard?.page === 'leaves_requests'} initialRequestId={notificationTarget?.itemId} />;
      case 'permissions_requests':
        return <LeaveManagement key={`${activePage}-${notificationAction?.sequence || 0}`} initialTab="permissions" initialRequestId={notificationTarget?.itemId} />;
      case 'leaves_balances':
        return <LeaveManagement key={`${activePage}-${notificationAction?.sequence || 0}`} initialTab="balances" initialRequestId={notificationTarget?.itemId} />;
      case 'leaves_dual_approval':
        return <LeaveManagement key={`${activePage}-${notificationAction?.sequence || 0}`} assistantDockRef={setAssistantDock} initialTab="dual_approval" initialRequestId={dashboard?.page === 'leaves_dual_approval' ? dashboard.requestId : notificationTarget?.itemId} />;
      case 'leaves_wfh_field':
        return <LeaveManagement key={`${activePage}-${notificationAction?.sequence || 0}`} initialTab="wfh_field" initialRequestId={notificationTarget?.itemId} />;
      case 'kpi_my':
        return <KPIDashboard key={`${activePage}-${notificationAction?.sequence || 0}`} initialMode="my" initialRecordId={notificationTarget?.itemId} />;
      case 'kpi_team':
        return <KPIDashboard key={`${activePage}-${notificationAction?.sequence || 0}`} initialMode="team" initialRecordId={notificationTarget?.itemId} />;
      case 'kpi_reports':
        return <KPIDashboard key={`${activePage}-${notificationAction?.sequence || 0}`} initialMode="reports" initialRecordId={notificationTarget?.itemId} />;
      case 'reports_center':
        return <ReportsCenter key={activePage} assistantDockRef={setAssistantDock} />;
      case 'audit_logs':
        return <ReportsCenter key={activePage} initialReport="audit" assistantDockRef={setAssistantDock} />;
      case 'roles_matrix':
        return <RolesPermissionsView />;
      case 'company_settings':
        return <CompanySettingsView />;
      default: {
        const unhandled: never = activePage;
        return unhandled;
      }
    }
  };

  return (
    <div className="platform-shell flex h-[100dvh] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden font-sans">
      {locationMissing && isNassar && !locationNoticeDismissed && <div role="status" className="fixed bottom-4 right-4 z-[70] w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-amber-200 bg-white p-4 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-white">
        <p className="text-sm font-bold">{isRtl ? 'تعذر تحديد الموقع' : 'Location unavailable'}</p>
        <p className="mt-2 text-xs leading-5 text-slate-600 dark:text-slate-300">{isRtl ? 'يمكنك استخدام المنصة. لتسجيل الحضور، فعّل الموقع في Windows والمتصفح ثم أعد المحاولة.' : 'You can use the platform. To check in, enable location in Windows and your browser, then try again.'}</p>
        <div className="mt-3 flex gap-2"><button type="button" onClick={() => void requestLocation()} disabled={checkingLocation} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{checkingLocation ? (isRtl ? 'جارٍ التحقق…' : 'Checking…') : (isRtl ? 'إعادة المحاولة' : 'Try again')}</button><button type="button" onClick={() => setLocationNoticeDismissed(true)} className="rounded-lg px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300">{isRtl ? 'إغلاق' : 'Dismiss'}</button></div>
      </div>}
      {locationMissing && !isNassar && <div role="alertdialog" aria-modal="true" aria-labelledby="location-required-title" className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/70 p-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 text-slate-900 shadow-2xl dark:bg-slate-900 dark:text-white">
          <h2 id="location-required-title" className="text-lg font-bold">{isRtl ? 'تفعيل الموقع مطلوب' : 'Location access required'}</h2>
          <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">{isRtl ? 'فعّل الموقع على جهازك واسمح للبرنامج بالوصول إليه من إعدادات المتصفح، ثم حاول مرة أخرى.' : 'Enable device location and allow this app to access it in your browser settings, then try again.'}</p>
          <button type="button" onClick={() => void requestLocation()} disabled={checkingLocation} className="mt-5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{checkingLocation ? (isRtl ? 'جارٍ التحقق…' : 'Checking…') : (isRtl ? 'إعادة المحاولة' : 'Try again')}</button>
        </div>
      </div>}
      {/* Sidebar */}
      <Sidebar
        pages={pages}
        activePage={activePage}
        onSelectPage={navigateTo}
        isOpenMobile={isSidebarOpenMobile}
        onCloseMobile={() => setIsSidebarOpenMobile(false)}
      />

      {/* Main Content Area */}
      <div inert={isSidebarOpenMobile} className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Navbar */}
        <Navbar
          sidebarOpen={isSidebarOpenMobile}
          onToggleSidebar={() => setIsSidebarOpenMobile(!isSidebarOpenMobile)}
          onOpenCheckOutModal={() => setManualCheckoutModal(true)}
          onNotificationAction={handleNotificationAction}
        />

        {/* Scrollable Viewport */}
        <main ref={mainViewportRef} className="flex-1 overflow-x-hidden overflow-y-auto p-3 sm:p-5 lg:p-8">
          {dataReady && !saveError && (recordsStale || balancesStale) && (
            <aside role="status" className="mx-auto mb-4 flex max-w-7xl flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
              <span>
                {recordsStale ? (isRtl ? 'تعذّر تحديث البيانات.' : 'Could not refresh records.')
                  : (isRtl ? 'تعذّر تحديث أرصدة الإجازات.' : 'Could not refresh leave balances.')}
                {recordsStale && lastSyncedAt && <> {isRtl ? 'آخر مزامنة للسجلات' : 'Last record sync'}{' '}
                  <time dateTime={lastSyncedAt}>{new Date(lastSyncedAt).toLocaleString(isRtl ? 'ar-EG' : 'en-GB',
                    { timeZone: COMPANY_TIME_ZONE, dateStyle: 'medium', timeStyle: 'short' })}</time>
                </>}
              </span>
              <button type="button" disabled={isSyncing} onClick={() => void refreshCompanyData()} className="min-h-10 px-2 font-bold underline underline-offset-4 disabled:opacity-60">
                {isSyncing ? (isRtl ? 'جارٍ التحديث…' : 'Refreshing…') : (isRtl ? 'إعادة المحاولة' : 'Try again')}
              </button>
            </aside>
          )}
          <div key={dashboard ? `dashboard-${activePage}` : activePage} data-page={activePage} className="platform-view max-w-7xl mx-auto">
            <React.Suspense fallback={
              <div role="status" className="platform-loading flex min-h-64 items-center justify-center gap-3 text-sm font-semibold text-slate-600 dark:text-slate-300">
                {isRtl ? 'جارٍ تحميل الصفحة…' : 'Loading page…'}
              </div>
            }>
              {dataReady ? renderActiveView() : <DashboardLoading />}
            </React.Suspense>
          </div>
        </main>
      </div>

      {/* Daily Summary & Check-out Modal (Sign-out automated trigger) */}
      <React.Suspense fallback={null}>
        <CheckOutSummaryModal
          isOpen={pendingLogoutSummary}
          onClose={() => setPendingLogoutSummary(false)}
          isLogoutFlow={true}
        />

        {/* Manual Check-out Modal */}
        <CheckOutSummaryModal
          isOpen={manualCheckoutModal}
          onClose={() => setManualCheckoutModal(false)}
          isLogoutFlow={false}
        />
      </React.Suspense>
      {welcomeUser && <WelcomeOverlay user={welcomeUser} onContinue={dismissWelcome} />}
      <PersonalAssistant dock={assistantDock} hidden={!!welcomeUser || pendingLogoutSummary || manualCheckoutModal || (locationMissing && !isNassar) || isSidebarOpenMobile} onOpenNotification={handleNotificationAction} />
    </div>
  );
};

// Keep loaded company records, open dialogs and navigation scoped to the
// identity that loaded them, even when two people use the same browser.
function AccountWorkspace() {
  const { currentUser, isAuthenticated } = useAuth();
  if (!isAuthenticated || !currentUser) return <LoginView />;
  return (
    <DataProvider key={currentUser.id}>
      <MainAppContent />
      <PwaInstallPrompt />
    </DataProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <AccountWorkspace />
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
