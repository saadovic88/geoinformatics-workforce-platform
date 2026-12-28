import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { LeaveType, LeaveRequest } from '../../types';
import { newestFirst } from '../../utils/newestFirst';
import { isSystemAccount } from '../../utils/employeeEligibility';
import {
  ShieldCheck,
  Send,
  Wallet,
  Clock,
  CheckCircle,
  XCircle,
  AlertTriangle,
  UserCheck,
  FileText,
  MapPin,
  Calendar,
  Building,
} from 'lucide-react';
import { UserAvatar } from '../common/UserAvatar';
import { type ApprovalFilter, canSubmitOwnLeave, filterApprovalRequests, requiredLeaveApprovals } from '../../utils/leavePolicy';
import { supabase } from '../../lib/supabase';
import { companyDate, isCompanyDateRange } from '../../utils/companyDate';

interface LeaveManagementProps {
  assistantDockRef?: React.Ref<HTMLDivElement>;
  initialRequestId?: string;
  initialCreate?: boolean;
  initialTab?: 'requests' | 'permissions' | 'balances' | 'dual_approval' | 'wfh_field';
}

type ProxyCandidate = {
  id: string;
  nameEn: string;
  nameAr: string;
  jobTitleEn: string;
  jobTitleAr: string;
};

const approvalFilters = [
  ['all', 'الكل', 'All'],
  ['permission', 'الأذونات', 'Permissions'],
  ['leave', 'الإجازات', 'Vacations'],
  ['remote', 'العمل عن بُعد', 'Remote work'],
] as const;

function durationFormatters(locale: string) {
  const make = (unit: string) => new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' });
  return { hours: make('hour'), days: make('day') };
}
const durations = { ar: durationFormatters('ar-EG-u-nu-latn'), en: durationFormatters('en') };

export const LeaveManagement: React.FC<LeaveManagementProps> = ({ initialTab = 'requests', initialRequestId, initialCreate, assistantDockRef }) => {
  const { currentUser, users, isFullAccessUser } = useAuth();
  const {
    leaveRequests,
    leaveBalances,
    createLeaveRequest,
    handleLeaveApproval,
    cancelLeaveRequest,
  } = useData();
  const { t, isRtl } = useLanguage();

  const [activeTab, setActiveTab] = useState<'requests' | 'permissions' | 'balances' | 'dual_approval' | 'wfh_field'>(initialTab);
  const [focusedRequestId, setFocusedRequestId] = useState(initialRequestId);
  const [approvalFilter, setApprovalFilter] = useState<ApprovalFilter>('all');
  const focusNotice = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const [savedDecisions, setSavedDecisions] = useState<Record<string, 'approved' | 'rejected'>>({});
  const [showNewModal, setShowNewModal] = useState(() => !!initialCreate && initialTab === 'requests' && canSubmitOwnLeave(currentUser));

  // Form states
  const [leaveType, setLeaveType] = useState<LeaveType>(initialTab === 'permissions' ? 'late_arrival' : 'annual');
  const [startDate, setStartDate] = useState(companyDate);
  const [endDate, setEndDate] = useState(companyDate);
  const [durationUnits, setDurationUnits] = useState(0);
  const [reason, setReason] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [contactWhileAway, setContactWhileAway] = useState('');
  const [proxyEmployeeId, setProxyEmployeeId] = useState('');
  const [proxyCandidates, setProxyCandidates] = useState<ProxyCandidate[]>([]);
  const [isLoadingProxyCandidates, setIsLoadingProxyCandidates] = useState(Boolean(supabase));
  const [submissionError, setSubmissionError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [approvalError, setApprovalError] = useState('');
  // Field site specifics
  const [clientName, setClientName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [siteLocation, setSiteLocation] = useState('');

  // Rejection/Approval comment input
  const [approvalNotes, setApprovalNotes] = useState<Record<string, string>>({});
  const [approvingRequestIds, setApprovingRequestIds] = useState<string[]>([]);
  const approvalLocks = useRef(new Set<string>());

  const canRequestLeave = canSubmitOwnLeave(currentUser);

  // A proxy is a minimal, purpose-built directory: it exposes only the name
  // and job title needed to hand over work, never colleagues' private data.
  useEffect(() => {
    const localCandidates = users
      .filter((user) => user.id !== currentUser.id && user.status === 'active' && !isSystemAccount(user))
      .map((user) => ({
        id: user.id,
        nameEn: user.nameEn,
        nameAr: user.nameAr,
        jobTitleEn: user.jobTitleEn,
        jobTitleAr: user.jobTitleAr,
      }));

    if (!supabase) {
      setProxyCandidates(localCandidates);
      setIsLoadingProxyCandidates(false);
      return;
    }

    let isCurrent = true;
    setIsLoadingProxyCandidates(true);
    void supabase.rpc('list_active_proxy_candidates').then(({ data, error }) => {
      if (!isCurrent) return;
      if (!error && Array.isArray(data)) {
        setProxyCandidates(data.filter(candidate => !isSystemAccount({id:candidate.id})).map((candidate) => ({
          id: candidate.id,
          nameEn: candidate.name_en,
          nameAr: candidate.name_ar,
          jobTitleEn: candidate.job_title_en,
          jobTitleAr: candidate.job_title_ar,
        })));
      } else {
        // Managers may already have their team loaded through normal RLS.
        setProxyCandidates(localCandidates);
      }
      setIsLoadingProxyCandidates(false);
    });

    return () => { isCurrent = false; };
  }, [currentUser.id, users]);
  const authorizedLeaveRequests = leaveRequests.filter((request) =>
    isFullAccessUser || request.employeeId === currentUser.id ||
    request.approvalSteps.some((step) => step.approverId === currentUser.id)
  ).sort(newestFirst);
  const focusedRequest = focusedRequestId ? authorizedLeaveRequests.find(request => request.id === focusedRequestId) : undefined;
  const monitoring = focusedRequest && isFullAccessUser && focusedRequest.employeeId !== currentUser.id &&
    !focusedRequest.approvalSteps.some(step => step.approverId === currentUser.id);
  const visibleLeaveRequests = focusedRequestId ? authorizedLeaveRequests.filter(request => request.id === focusedRequestId) : authorizedLeaveRequests;
  useEffect(() => {
    if (!focusedRequestId || !focusedRequest) return;
    const own = focusedRequest.employeeId === currentUser.id;
    setActiveTab(!own || focusedRequest.leaveType === 'external_site' ? 'dual_approval' : focusedRequest.leaveType === 'wfh' ? 'wfh_field' : ['late_arrival', 'early_leave', 'short_hourly'].includes(focusedRequest.leaveType) ? 'permissions' : 'requests');
    focusNotice.current?.focus();
    focusNotice.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [focusedRequestId, focusedRequest?.id, currentUser.id]);
  const canReviewLeave = leaveRequests.some((request) =>
    request.approvalSteps.some((step) => step.approverId === currentUser.id)
  );


  // Balances for current user
  const myBalances = leaveBalances.filter((b) => b.employeeId === currentUser.id && !['wfh', 'external_site', 'late_arrival', 'early_leave', 'short_hourly'].includes(b.leaveType));
  const selectedBalance = myBalances.find((b) => b.leaveType === leaveType);
  const availableBal = selectedBalance?.remaining ?? 0;
  const isRemoteWork = leaveType === 'wfh';
  const isHourlyPermission = ['late_arrival', 'early_leave', 'short_hourly'].includes(leaveType);
  const calendarDays = isCompanyDateRange(startDate, endDate)
    ? Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400000) + 1
    : 0;
  const requestedDuration = isHourlyPermission ? durationUnits : calendarDays;
  const balanceAfter = Math.max(0, availableBal - requestedDuration);

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!canRequestLeave || !reason.trim()) {
      setSubmissionError(isRtl ? 'أدخل سبب الطلب.' : 'Add a reason for your request.');
      return;
    }
    if (!isRemoteWork && (!Number.isFinite(requestedDuration) || requestedDuration <= 0)) {
      setSubmissionError(isRtl ? 'أدخل مدة أكبر من صفر.' : 'Enter a duration greater than zero.');
      return;
    }
    if (!isCompanyDateRange(startDate, endDate)) {
      setSubmissionError(isRtl ? 'تحقق من تاريخ البداية والنهاية؛ لا يمكن أن يسبق تاريخ النهاية تاريخ البداية.' : 'Check the requested dates: the end date cannot be before the start date.');
      return;
    }
    if (['late_arrival', 'early_leave', 'short_hourly'].includes(leaveType) && startDate !== endDate) {
      setSubmissionError(isRtl ? 'الأذونات بالساعات يجب أن تبدأ وتنتهي في اليوم نفسه.' : 'Hourly permissions must start and end on the same day.');
      return;
    }

    setSubmissionError('');
    setSubmitting(true);
    let result: { ok: boolean; message?: string };
    try { result = await createLeaveRequest({
      employeeId: currentUser.id,
      leaveType,
      startDate,
      endDate,
      durationUnits: requestedDuration,
      unit: ['late_arrival', 'early_leave', 'short_hourly'].includes(leaveType) ? 'hours' : 'days',
      reason,
      handoverNotes,
      contactWhileAway,
      proxyEmployeeId: isRemoteWork ? undefined : (proxyEmployeeId || undefined),
      externalSiteDetails:
        leaveType === 'external_site'
          ? {
              clientName,
              projectName,
              siteLocation,
            }
          : undefined,
    }); } catch { setSubmissionError(isRtl ? 'تعذر إرسال الطلب. حاول مرة أخرى.' : 'Could not submit the request. Please try again.'); return; } finally { setSubmitting(false); }

    if (!result.ok) {
      setSubmissionError(isRtl ? `تعذر إرسال الطلب: ${result.message || 'حاول مرة أخرى.'}` : `Could not submit the request: ${result.message || 'Please try again.'}`);
      return;
    }

    setShowNewModal(false);
    setDurationUnits(0);
    setReason('');
    setHandoverNotes('');
    setContactWhileAway('');
    setProxyEmployeeId('');
  };

  const actOnLeave = async (requestId: string, approverId: string, decision: 'approved' | 'rejected', notes?: string) => {
    if (approvalLocks.current.has(requestId)) return;
    setApprovalError('');
    setSavedDecisions(previous => { const next = { ...previous }; delete next[requestId]; return next; });
    const comment = notes?.trim() || '';
    if (decision === 'rejected' && !comment) {
      setApprovalError(isRtl ? 'اكتب سبب الرفض ليظهر للموظف مع القرار.' : 'Add a rejection reason to share with the employee.');
      document.getElementById(`approval-note-${requestId}`)?.focus();
      return;
    }
    approvalLocks.current.add(requestId);
    setApprovingRequestIds((previous) => [...previous, requestId]);
    try {
      const result = await handleLeaveApproval(requestId, approverId, decision, comment);
      if (!result.ok) {
        setApprovalError(result.message || (isRtl ? 'تعذر حفظ قرار الاعتماد.' : 'The approval decision could not be saved.'));
        return;
      }
      setSavedDecisions(previous => ({ ...previous, [requestId]: decision }));
      setApprovalNotes((previous) => { const next = { ...previous }; delete next[requestId]; return next; });
    } catch {
      setApprovalError(isRtl ? 'تعذر حفظ القرار. تعليقك محفوظ هنا؛ حاول مرة أخرى.' : 'Could not save the decision. Your comment is kept here; please try again.');
    } finally {
      approvalLocks.current.delete(requestId);
      setApprovingRequestIds((previous) => previous.filter((id) => id !== requestId));
    }
  };

  const renderRejectionNotes = (request: LeaveRequest) => {
    const rejections = request.approvalSteps.filter((step) => step.status === 'rejected' && step.notes?.trim());
    if (!rejections.length) return null;
    return <div className="mt-3 space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-start dark:border-rose-900 dark:bg-rose-950/40">
      <p className="text-xs font-bold text-rose-800 dark:text-rose-200">{isRtl ? 'سبب الرفض' : 'Rejection reason'}</p>
      {rejections.map((step) => { const approver = users.find((user) => user.id === step.approverId); return <div key={step.approverId} className="text-xs leading-5"><p className="font-semibold text-rose-900 dark:text-rose-100">{approver ? (isRtl ? approver.nameAr : approver.nameEn) : step.approverName}</p><p className="whitespace-pre-wrap break-words text-slate-700 dark:text-slate-200">{step.notes}</p></div>; })}
    </div>;
  };

  // Every routed decision remains available to its owner for amendment.
  const { rows: pendingForReview, counts, pending } = filterApprovalRequests(
    visibleLeaveRequests, approvalFilter, currentUser.id, focusedRequestId
  );

  const approvalLabel = (status: LeaveRequest['approvalSteps'][number]['status']) => {
    if (status === 'approved') return isRtl ? 'موافق' : 'Approved';
    if (status === 'rejected') return isRtl ? 'رافض' : 'Rejected';
    return isRtl ? 'بانتظار التوقيع' : 'Awaiting signature';
  };

  const permissionTypes: Record<string, [string, string]> = {
    late_arrival: ['إذن تأخير', 'Late arrival'], early_leave: ['إذن انصراف مبكر', 'Early departure'], short_hourly: ['إذن ساعي', 'Hourly permission'],
  };
  const approvalBadge = ({ leaveType, durationUnits, unit }: LeaveRequest) => {
    const label = permissionTypes[leaveType]?.[isRtl ? 0 : 1]
      ?? (leaveType === 'unpaid' ? (isRtl ? 'إجازة بدون أجر' : 'Unpaid leave') : t(`leave_${leaveType}`));
    if (!Number.isFinite(durationUnits) || (unit !== 'hours' && unit !== 'days')) return label;
    const duration = isRtl && durationUnits === 1
      ? (unit === 'hours' ? 'ساعة واحدة' : 'يوم واحد')
      : durations[isRtl ? 'ar' : 'en'][unit].format(durationUnits);
    return `${label} · ${duration}`;
  };
  const requestStatus = (status: LeaveRequest['status']) => ({
    pending_approval: isRtl ? 'بانتظار الموافقة' : 'Awaiting approval',
    partially_approved: isRtl ? 'موافقات جزئية' : 'Partially approved',
    approved: isRtl ? 'معتمد' : 'Approved', rejected: isRtl ? 'مرفوض' : 'Rejected', cancelled: isRtl ? 'ملغي' : 'Cancelled',
  }[status] || status);
  const myPermissions = visibleLeaveRequests.filter((r) => r.employeeId === currentUser.id && (r.status !== 'cancelled' || Boolean(focusedRequestId)) && Object.hasOwn(permissionTypes, r.leaveType));
  const myVacations = visibleLeaveRequests.filter((r) => r.employeeId === currentUser.id && (r.status !== 'cancelled' || Boolean(focusedRequestId)) && !['wfh', 'external_site', 'late_arrival', 'early_leave', 'short_hourly'].includes(r.leaveType));
  const myRemoteRequests = visibleLeaveRequests.filter((r) => r.employeeId === currentUser.id && (r.status !== 'cancelled' || Boolean(focusedRequestId)) && r.leaveType === 'wfh');
  const cancelRequest = async (id: string) => {
    setApprovalError('');
    const result = await cancelLeaveRequest(id);
    if (!result.ok) setApprovalError(isRtl ? 'تعذر إلغاء الطلب، تأكد من تحديث قاعدة البيانات وحاول مرة أخرى.' : (result.message || 'Could not cancel the request.'));
  };
  const sectionCount = activeTab === 'requests' ? myVacations.length : activeTab === 'permissions' ? myPermissions.length : activeTab === 'balances' ? myBalances.length : myRemoteRequests.length;

  return (
    <div className="space-y-6">
      {focusedRequestId && <div ref={focusNotice} tabIndex={-1} role="status" className="rounded-xl border-2 border-[#2e6186] bg-blue-50 p-4 text-sm text-slate-800 outline-none dark:bg-slate-900 dark:text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="font-semibold">{focusedRequest ? (isRtl ? 'تفاصيل الطلب' : 'Request details') : (isRtl ? 'الطلب غير متاح حاليًا أو ليس لديك صلاحية عرضه. سيظهر هنا عند تحميله.' : 'This request is currently unavailable or you do not have access. It will appear here when loaded.')}</p><button type="button" onClick={() => { setApprovalFilter('all'); setFocusedRequestId(undefined); }} className="rounded-lg border border-[#2e6186] px-3 py-2 font-semibold text-[#2e6186] dark:text-blue-200">{isRtl ? 'عرض جميع الطلبات' : 'Show all requests'}</button></div>
      </div>}
      {/* Header */}
      <header className={`flex justify-between border-b pb-5 ${activeTab === 'dual_approval' ? 'items-center gap-3' : 'flex-col items-stretch gap-5 md:flex-row md:items-center'} ${activeTab === 'permissions' ? 'border-amber-200 dark:border-amber-900' : activeTab === 'balances' ? 'border-emerald-200 dark:border-emerald-900' : activeTab === 'wfh_field' ? 'border-cyan-200 dark:border-cyan-900' : 'border-slate-200 dark:border-slate-700'}`}>
        <div className="min-w-0">
          <div className="flex items-center gap-3 mb-1">
            {activeTab === 'permissions' ? <Clock className="h-6 w-6 text-amber-700 dark:text-amber-300" /> : activeTab === 'balances' ? <Wallet className="h-6 w-6 text-emerald-700 dark:text-emerald-300" /> : activeTab === 'dual_approval' ? <ShieldCheck className="h-6 w-6 text-blue-700 dark:text-blue-300" /> : activeTab === 'wfh_field' ? <Building className="h-6 w-6 text-cyan-700 dark:text-cyan-300" /> : <Calendar className="h-6 w-6 text-blue-700 dark:text-blue-300" />}
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-white">{monitoring ? (isRtl ? 'متابعة طلب الفريق' : 'Team request') : activeTab === 'permissions' ? (isRtl ? 'الأذونات' : 'Permissions') : activeTab === 'balances' ? t('navLeaveBalances') : activeTab === 'dual_approval' ? t('navDualApproval') : activeTab === 'wfh_field' ? (isRtl ? 'العمل عن بُعد' : 'Remote work') : t('navLeaveRequests')}</h1>
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
            {monitoring ? (isRtl ? 'للمتابعة فقط، لا يلزم منك قرار.' : 'For information only. No decision required.') : isRtl
              ? (activeTab === 'permissions' ? 'تابع أذونات العمل.' : activeTab === 'balances' ? 'تابع رصيد إجازاتك.' : activeTab === 'dual_approval' ? 'راجع الطلبات المرسلة لاعتمادك.' : activeTab === 'wfh_field' ? 'تابع طلبات العمل عن بُعد.' : 'تابع طلبات إجازاتك.')
              : (activeTab === 'permissions' ? 'View your work permissions.' : activeTab === 'balances' ? 'View your vacation balances.' : activeTab === 'dual_approval' ? 'Review requests assigned to you.' : activeTab === 'wfh_field' ? 'View your remote work requests.' : 'View your vacation requests.')}
          </p>
        </div>

        {activeTab === 'dual_approval' && assistantDockRef && <div ref={assistantDockRef} className="executive-assistant-dock ms-auto min-w-0" />}
        {activeTab !== 'dual_approval' && <div className="flex flex-wrap items-center gap-3">
          {!monitoring && <span className="inline-flex min-h-10 items-center gap-2 px-2 text-xs font-semibold text-slate-600 dark:text-slate-300"><b className="text-2xl tabular-nums text-slate-900 dark:text-white">{sectionCount}</b>{activeTab === 'balances' ? (isRtl ? 'أنواع' : 'types') : (isRtl ? 'طلب' : 'requests')}</span>}
          {canRequestLeave && (activeTab === 'requests' || activeTab === 'permissions') && <button
              onClick={() => { setSubmissionError(''); setDurationUnits(0); setLeaveType(activeTab === 'permissions' ? 'late_arrival' : 'annual'); setShowNewModal(true); }}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{activeTab === 'permissions' ? (isRtl ? 'طلب إذن' : 'Request permission') : (isRtl ? 'طلب إجازة' : 'Request vacation')}</span>
            </button>}
        </div>}
      </header>

      {/* Tabs */}
      <div hidden className="flex items-center gap-2 border-b border-slate-200">
        <button
          onClick={() => setActiveTab('requests')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition ${
            activeTab === 'requests'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          {t('navLeaveRequests')} ({visibleLeaveRequests.length})
        </button>
        {canReviewLeave && <button
          onClick={() => setActiveTab('dual_approval')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 ${
            activeTab === 'dual_approval'
              ? 'border-emerald-600 text-emerald-700 font-black'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span>{t('navDualApproval')}</span>
          {pendingForReview.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px]">
              {pendingForReview.length}
            </span>
          )}
        </button>}
        <button
          onClick={() => setActiveTab('balances')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition ${
            activeTab === 'balances'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          {t('navLeaveBalances')}
        </button>
        <button
          onClick={() => setActiveTab('wfh_field')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition ${
            activeTab === 'wfh_field'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          {t('navWfhField')}
        </button>
      </div>
      {approvalError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">{approvalError}</div>}

      {activeTab === 'permissions' && <section aria-label={isRtl ? 'أذوناتي' : 'My permissions'} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-base font-bold text-slate-900">{isRtl ? 'أذوناتي' : 'My permissions'}</h2><p className="mt-1 text-xs text-slate-500">{isRtl ? 'تابع حالة الأذونات بالساعات.' : 'Track your hourly permission requests.'}</p></div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">{myPermissions.length} {isRtl ? 'طلب' : 'requests'}</span></div>
        {myPermissions.length ? <div className="grid gap-4 lg:grid-cols-2">{myPermissions.map((req) => <article key={req.id} className="rounded-xl border border-slate-200 border-s-4 border-s-amber-500 bg-white p-5 dark:border-slate-700 dark:border-s-amber-500 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-2"><div className="flex gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700"><Clock className="h-5 w-5" /></span><div><h3 className="text-sm font-bold text-slate-900">{permissionTypes[req.leaveType][isRtl ? 0 : 1]}</h3><p className="mt-1 text-xs text-slate-500" dir="ltr">{req.startDate}</p></div></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${req.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : req.status === 'rejected' ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-700'}`}>{requestStatus(req.status)}</span></div>
          <div className="mt-4 flex items-baseline gap-1 rounded-xl bg-slate-50 px-4 py-3"><span className="text-xl font-bold text-slate-900">{req.durationUnits}</span><span className="text-xs text-slate-500">{isRtl ? 'ساعة' : 'hours'}</span></div><p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-600">{req.reason}</p><div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3"><span className="text-xs text-slate-500">{req.approvalSteps.filter((s) => s.status === 'approved').length}/{req.approvalSteps.length} {isRtl ? 'موافقات' : 'approved'}</span>{req.status !== 'cancelled' && req.status !== 'approved' && <button type="button" onClick={() => void cancelRequest(req.id)} className="rounded-lg px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50">{t('cancel')}</button>}</div>
          {renderRejectionNotes(req)}
        </article>)}</div> : <div className="rounded-2xl border border-dashed border-amber-200 bg-white px-5 py-12 text-center"><Clock className="mx-auto h-7 w-7 text-amber-400" /><p className="mt-3 text-sm font-semibold text-slate-700">{isRtl ? 'لا توجد أذونات حتى الآن' : 'No permissions yet'}</p></div>}
      </section>}

      {/* TAB 1: ALL LEAVE REQUESTS */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            {!myVacations.length ? <div className="px-5 py-12 text-center text-sm text-slate-500">{isRtl ? 'لا توجد طلبات إجازة حتى الآن.' : 'No vacation requests yet.'}</div> :
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                  <tr>
                    <th className="p-3 text-start">{isRtl ? 'الموظف' : 'Employee'}</th>
                    <th className="p-3 text-start">{t('requestType')}</th>
                    <th className="p-3 text-start">{isRtl ? 'المدة' : 'Duration'}</th>
                    <th className="p-3 text-start">{isRtl ? 'التواريخ' : 'Dates'}</th>
                    <th className="p-3 text-start">{t('reason')}</th>
                    <th className="p-3 text-start">{isRtl ? 'سجل الاعتمادات' : 'Approval record'}</th>
                    <th className="p-3 text-start">{t('status')}</th>
                    <th className="p-3 text-start">{t('actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myVacations.map((req) => {
                    const requester = users.find((u) => u.id === req.employeeId);
                    const isMyRequest = req.employeeId === currentUser.id;
                    const approvedCount = req.approvalSteps.filter((step) => step.status === 'approved').length;
                    const rejectedCount = req.approvalSteps.filter((step) => step.status === 'rejected').length;

                    return (
                      <tr key={req.id} className="hover:bg-slate-50/70 transition">
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <UserAvatar
                              src={requester?.avatarUrl}
                              name={requester ? (isRtl ? requester.nameAr : requester.nameEn) : ''}
                              size="sm"
                              rounded="full"
                            />
                            <div>
                              <span className="font-bold text-slate-900 block truncate">
                                {requester ? (isRtl ? requester.nameAr : requester.nameEn) : req.employeeId}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {requester?.employeeCode}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 font-semibold uppercase text-slate-800">
                          {req.leaveType.replace('_', ' ')}
                        </td>
                        <td className="p-3 font-bold text-blue-700">
                          {req.durationUnits} {req.unit}
                        </td>
                        <td className="p-3 whitespace-nowrap text-slate-600">
                          {req.startDate} {req.startDate !== req.endDate ? `→ ${req.endDate}` : ''}
                        </td>
                        <td className="p-3 max-w-xs truncate text-slate-600" title={req.reason}>
                          {req.reason}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <div className="space-y-1 text-[11px] min-w-[172px]">
                            <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100 text-[10px]">
                              <span className="font-bold text-slate-700">
                                {isRtl ? `${approvedCount} موافق — المطلوب ${requiredLeaveApprovals(req, users.find(user => user.id === req.employeeId))}` : `${approvedCount} approved — ${requiredLeaveApprovals(req, users.find(user => user.id === req.employeeId))} required`}
                              </span>
                              {rejectedCount > 0 && (
                                <span className="font-bold text-rose-600">{isRtl ? `${rejectedCount} رفض` : `${rejectedCount} rejected`}</span>
                              )}
                            </div>
                            {req.approvalSteps.map((s, i) => (
                              <div key={i} className="flex items-center gap-1.5">
                                <span className="font-medium text-slate-700 truncate max-w-[120px]">
                                  {users.find((user) => user.id === s.approverId)?.nameEn || s.approverName}:
                                </span>
                                <span
                                  className={`font-bold ${
                                    s.status === 'approved'
                                      ? 'text-emerald-600'
                                      : s.status === 'rejected'
                                      ? 'text-rose-600'
                                      : 'text-amber-600'
                                  }`}
                                >
                                  {approvalLabel(s.status)}
                                </span>
                              </div>
                            ))}
                          </div>
                          {renderRejectionNotes(req)}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                              req.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : req.status === 'partially_approved'
                                ? 'bg-blue-100 text-blue-800'
                                : req.status === 'rejected'
                                ? 'bg-rose-100 text-rose-800'
                                : req.status === 'cancelled'
                                ? 'bg-slate-100 text-slate-600'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {req.status === 'partially_approved'
                              ? t('partiallyApprovedMsg')
                              : req.status === 'approved'
                              ? t('fullyApprovedMsg')
                              : req.status === 'rejected'
                              ? t('rejectedMsg')
                              : req.status.replace('_', ' ').toUpperCase()}
                          </span>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          {isMyRequest && req.status !== 'cancelled' && req.status !== 'approved' && (
                            <button
                              onClick={() => void cancelRequest(req.id)}
                              className="px-2 py-1 rounded-lg text-rose-600 hover:bg-rose-50 text-[11px] font-semibold transition"
                            >
                              {t('cancel')}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>}
          </div>
        </div>
      )}

      {/* TAB 2: DUAL APPROVAL CENTER */}
      {activeTab === 'dual_approval' && (
        <div className="space-y-4">
          {!focusedRequestId && <>
            <div role="group" aria-label={isRtl ? 'تصفية حسب نوع الطلب' : 'Filter by request type'}
              className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1 sm:w-fit sm:grid-cols-4 dark:border-slate-700 dark:bg-slate-900">
              {approvalFilters.map(([key, ar, en]) => {
                const selected = key === approvalFilter;
                return (
                  <button key={key} type="button" aria-pressed={selected} onClick={() => setApprovalFilter(key)}
                    className={`flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold sm:px-4 sm:text-sm ${selected
                      ? 'bg-blue-700 text-white dark:bg-blue-600'
                      : 'text-slate-700 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-slate-800'}`}>
                    {isRtl ? ar : en}
                    <bdi dir="ltr" className={`min-w-6 rounded-md px-1.5 py-0.5 text-xs tabular-nums ${selected ? 'bg-white/15' : 'bg-slate-100 dark:bg-slate-700'}`}>{counts[key]}</bdi>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-slate-800 text-sm">
                {isRtl ? 'الطلبات المسندة إليك' : 'Requests assigned to you'}
              </h2>
              <span role="status" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                <b className="tabular-nums text-blue-700 dark:text-blue-200">{pending}</b> {isRtl ? 'بانتظار قرارك' : 'awaiting your decision'}
              </span>
            </div>
          </>}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingForReview.length === 0 ? (
              !focusedRequestId && <div role="status" className="col-span-full rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                {counts.all === 0 ? (isRtl ? 'لا توجد طلبات مسندة إليك حاليًا.' : 'No requests are assigned to you yet.') : <>
                  <p>{isRtl ? 'لا توجد طلبات من هذا النوع.' : 'No requests in this category.'}</p>
                  <button type="button" onClick={() => setApprovalFilter('all')} className="mt-2 min-h-11 px-3 font-semibold text-blue-700 hover:underline dark:text-blue-200">
                    {isRtl ? 'عرض جميع الطلبات' : 'Show all requests'}
                  </button>
                </>}
              </div>
            ) : (
              pendingForReview.map((req) => {
                const requester = users.find((u) => u.id === req.employeeId);

                // Permission rule: user cannot approve their own request!
                const isRequester = currentUser.id === req.employeeId;

                const currentApprovalStep = req.approvalSteps.find((step) => step.approverId === currentUser.id);

                const notes = approvalNotes[req.id] || '';
                const savingDecision = approvingRequestIds.includes(req.id);
                const approvedCount = req.approvalSteps.filter((step) => step.status === 'approved').length;
                const rejectedCount = req.approvalSteps.filter((step) => step.status === 'rejected').length;
                const pendingCount = req.approvalSteps.length - approvedCount - rejectedCount;

                return (
                  <div
                    key={req.id}
                    className="min-w-0 bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-sm space-y-4 text-xs [overflow-wrap:anywhere] dark:border-slate-700 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 flex-[1_1_13rem] items-center gap-3">
                        <UserAvatar
                          src={requester?.avatarUrl}
                          name={requester ? (isRtl ? requester.nameAr : requester.nameEn) : ''}
                          size="md"
                          rounded="xl"
                        />
                        <div className="min-w-0">
                          <h4 className="font-bold text-slate-900 text-sm">
                            <bdi>{requester ? (isRtl ? requester.nameAr : requester.nameEn) : (isRtl ? 'صاحب الطلب' : 'Requester')}</bdi>
                          </h4>
                          <p className="text-slate-600 text-[11px] dark:text-slate-300">
                            {requester?.employeeCode} • {isRtl ? requester?.jobTitleAr : requester?.jobTitleEn}
                          </p>
                        </div>
                      </div>
                      <span className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-800 dark:bg-blue-900/50 dark:text-blue-200">
                        {approvalBadge(req)}
                      </span>
                    </div>

                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5 text-slate-700">
                      <div className="flex flex-wrap justify-between gap-1 text-[11px]">
                        <span className="text-slate-600">{isRtl ? 'التاريخ' : 'Date'}</span>
                        <bdi dir="ltr" className="font-semibold tabular-nums text-slate-900">{req.startDate}{req.endDate !== req.startDate && ` – ${req.endDate}`}</bdi>
                      </div>
                      <p className="text-xs pt-1 text-slate-800"><b>{isRtl ? 'السبب:' : 'Reason:'}</b> {req.reason}</p>
                      {req.handoverNotes && (
                        <p className="text-[11px] text-slate-500"><b>{isRtl ? 'تسليم المهام:' : 'Handover:'}</b> {req.handoverNotes}</p>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                      <span className="font-bold text-slate-700">
                        {isRtl ? `حالة التوقيعات: ${approvedCount} موافق — المطلوب ${requiredLeaveApprovals(req, users.find(user => user.id === req.employeeId))}` : `Signature progress: ${approvedCount} approved — ${requiredLeaveApprovals(req, users.find(user => user.id === req.employeeId))} required`}
                      </span>
                      <span className="text-emerald-700">{isRtl ? `${approvedCount} موافق` : `${approvedCount} approved`}</span>
                      <span className="text-amber-700">{isRtl ? `${pendingCount} بانتظار التوقيع` : `${pendingCount} awaiting`}</span>
                      {rejectedCount > 0 && <span className="font-bold text-rose-700">{isRtl ? `${rejectedCount} رافض` : `${rejectedCount} rejected`}</span>}
                    </div>

                    {/* Each required reviewer and their current decision. */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      {req.approvalSteps.map((step) => (
                        <div key={step.approverId} className={`p-2.5 rounded-xl border ${step.status === 'approved' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : step.status === 'rejected' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-amber-50/70 border-amber-200 text-amber-800'}`}>
                          <span className="font-bold block truncate">{users.find((user) => user.id === step.approverId)?.nameEn || step.approverName}</span>
                          <span className="text-[10px] block mt-0.5">{isRtl ? 'الحالة: ' : 'Status: '}<b>{approvalLabel(step.status)}</b></span>
                          {step.notes && <p className="text-[10px] text-slate-500 italic mt-1">"{step.notes}"</p>}
                        </div>
                      ))}
                    </div>

                    {/* Action Controls for Approvers */}
                    {!isRequester && currentApprovalStep && req.status !== 'cancelled' ? (
                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        <AnimatePresence mode="wait">{savedDecisions[req.id] && <motion.div key={savedDecisions[req.id]} role="status" initial={reduceMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2 rounded-xl border border-[#2e6186]/25 bg-blue-50 px-3 py-3 text-[#2e6186] dark:bg-blue-950 dark:text-blue-200"><CheckCircle size={18} /><span className="font-semibold">{isRtl ? 'تم حفظ قرارك بنجاح' : 'Your decision was saved successfully'}</span></motion.div>}</AnimatePresence>
                        {currentApprovalStep.status !== 'pending' && <p role="status" className="text-xs font-semibold">{approvalLabel(currentApprovalStep.status)}</p>}
                        <label htmlFor={`approval-note-${req.id}`} className="block text-xs font-semibold text-slate-700 dark:text-slate-200">{isRtl ? 'تعليق للموظف — مطلوب عند الرفض' : 'Comment for the employee — required when rejecting'}</label>
                        <textarea
                          id={`approval-note-${req.id}`}
                          rows={3}
                          maxLength={1000}
                          disabled={savingDecision}
                          placeholder={isRtl ? 'اكتب سبب الرفض أو ملاحظتك على الطلب…' : 'Add the rejection reason or your comments…'}
                          value={notes}
                          onChange={(e) =>
                            setApprovalNotes({ ...approvalNotes, [req.id]: e.target.value })
                          }
                          className="w-full resize-y p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm leading-6 text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />

                        <div className="flex gap-2 mb-2">
                          {currentApprovalStep.status !== 'approved' && <button disabled={savingDecision} onClick={() => void actOnLeave(req.id, currentApprovalStep.approverId, 'approved', notes)} className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-xs disabled:cursor-wait disabled:opacity-60">
                            {savingDecision ? (isRtl ? 'جارٍ حفظ القرار…' : 'Saving decision…') : currentApprovalStep.status === 'rejected'
                              ? (isRtl ? 'إلغاء الرفض والموافقة' : 'Reverse rejection and approve')
                              : (isRtl ? `اعتماد بصفتي ${users.find((user) => user.id === currentApprovalStep.approverId)?.nameEn || currentApprovalStep.approverName}` : `Approve as ${users.find((user) => user.id === currentApprovalStep.approverId)?.nameEn || currentApprovalStep.approverName}`)}
                          </button>}
                          {currentApprovalStep.status !== 'rejected' && <button disabled={savingDecision} onClick={() => void actOnLeave(req.id, currentApprovalStep.approverId, 'rejected', notes)} className="px-3 py-2 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold text-[11px] disabled:cursor-wait disabled:opacity-60">
                            {currentApprovalStep.status === 'approved' ? (isRtl ? 'سحب الموافقة ورفض' : 'Withdraw approval and reject') : (isRtl ? 'رفض' : 'Reject')}
                          </button>}
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg italic">
                        {!isRequester ? (isRtl ? 'للعرض فقط' : 'Read only') : isRtl
                          ? 'لا يمكنك اعتماد طلبك الخاص؛ بانتظار مراجعة المسؤولين المخوّلين.'
                          : 'You cannot sign off on your own leave request.'}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: LEAVE BALANCES */}
      {activeTab === 'balances' && (
        <div className="space-y-4">
          <div><h2 className="text-base font-bold text-slate-900">{isRtl ? 'أرصدتي' : 'My balances'}</h2><p className="mt-1 text-xs text-slate-500">{isRtl ? 'الأرصدة المسجلة لحسابك.' : 'Balances recorded for your account.'}</p></div>
          {!myBalances.length && <div className="rounded-2xl border border-dashed border-emerald-200 bg-white px-5 py-12 text-center dark:border-emerald-900 dark:bg-slate-900"><Wallet className="mx-auto h-8 w-8 text-emerald-600" /><p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">{isRtl ? 'لا توجد أرصدة متاحة للعرض حاليًا.' : 'No balances are currently available.'}</p></div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {myBalances.map((bal, i) => (
              <div key={i} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
                <span className="block text-sm font-semibold text-slate-600 dark:text-slate-300">
                  {t(`leave_${bal.leaveType}` as any)}
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-bold tabular-nums text-slate-900 dark:text-white">{bal.remaining}</span>
                  <span className="text-xs text-slate-400">/ {bal.entitlement} {bal.unit}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="bg-blue-600 h-full rounded-full"
                    style={{ width: `${bal.entitlement > 0 ? Math.min(100, Math.max(0, (bal.remaining / bal.entitlement) * 100)) : 0}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-slate-500 pt-1">
                  <span>{isRtl ? 'المستخدم' : 'Used'}: {bal.used}</span>
                  <span>{isRtl ? 'قيد الانتظار' : 'Pending'}: {bal.pending}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: WFH & FIELD PERMITS */}
      {activeTab === 'wfh_field' && (
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 text-xs sm:p-6 dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">
                {isRtl ? 'طلبات العمل عن بُعد' : 'Remote work requests'}
              </h3>
            </div>
            {canRequestLeave && <button
              onClick={() => {
                setLeaveType('wfh');
                setSubmissionError('');
                setShowNewModal(true);
              }}
              className="min-h-10 px-4 py-2 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white font-semibold text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600"
            >
              + {isRtl ? 'طلب تصريح جديد' : 'New Permit'}
            </button>}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {myRemoteRequests
              .map((permit) => {
                const requester = users.find((u) => u.id === permit.employeeId);
                return (
                  <div key={permit.id} className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/50 p-5 dark:border-slate-700 dark:bg-slate-800/50">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {requester ? (isRtl ? requester.nameAr : requester.nameEn) : permit.employeeId}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                          permit.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {requestStatus(permit.status)}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300" dir="ltr">{permit.startDate} {permit.endDate !== permit.startDate ? `→ ${permit.endDate}` : ''}</p>
                    <p className="text-slate-700 dark:text-slate-200 text-xs leading-5">{permit.reason}</p>
                    {renderRejectionNotes(permit)}
                    {permit.externalSiteDetails && (
                      <div className="p-2 bg-white rounded-lg border border-slate-200 text-[11px] space-y-0.5">
                        <p><b>Client:</b> {permit.externalSiteDetails.clientName}</p>
                        <p><b>Site:</b> {permit.externalSiteDetails.siteLocation}</p>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* REQUEST LEAVE MODAL */}
      {showNewModal && isRemoteWork && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="remote-work-title" className="w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white text-slate-900 shadow-2xl dark:bg-slate-900 dark:text-white">
            <div className="flex items-start justify-between bg-slate-900 p-5 text-white"><div><p className="text-xs font-semibold text-emerald-300">{isRtl ? 'تصريح عمل' : 'Work permit'}</p><h3 id="remote-work-title" className="mt-1 text-lg font-bold">{isRtl ? 'العمل عن بُعد' : 'Remote work'}</h3><p className="mt-1 text-xs text-slate-300">{isRtl ? 'يوم عمل عادي من خارج المقر.' : 'A regular working day outside the office.'}</p></div><button type="button" onClick={() => setShowNewModal(false)} aria-label={isRtl ? 'إغلاق' : 'Close'} className="rounded-lg p-2 text-slate-300 hover:bg-white/10">✕</button></div>
            <form onSubmit={handleSubmitLeave} className="space-y-4 p-5">
              {submissionError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{submissionError}</p>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">{isRtl ? 'من يوم' : 'From'}<input type="date" required value={startDate} onChange={(e) => { setStartDate(e.target.value); if (endDate < e.target.value) setEndDate(e.target.value); }} className="mt-1 w-full rounded-lg border border-slate-200 bg-transparent p-2" /></label><label className="text-sm font-semibold">{isRtl ? 'إلى يوم' : 'To'}<input type="date" required min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-transparent p-2" /></label></div>
              <label className="block text-sm font-semibold">{isRtl ? 'تفاصيل العمل وسبب الطلب' : 'Work details and reason'}<textarea required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={isRtl ? 'اكتب تفاصيل العمل أو مكانه...' : 'Describe the work or location...'} className="mt-1 w-full rounded-lg border border-slate-200 bg-transparent p-3 text-sm" /></label>
              <div className="flex flex-wrap gap-2"><button type="submit" disabled={submitting} className="min-h-11 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50">{submitting ? (isRtl ? 'جارٍ الإرسال…' : 'Sending…') : (isRtl ? 'إرسال الطلب' : 'Send request')}</button><button type="button" onClick={() => setShowNewModal(false)} className="min-h-11 rounded-lg px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-100">{isRtl ? 'إلغاء' : 'Cancel'}</button></div>
            </form>
          </div>
        </div>
      )}
      {showNewModal && !isRemoteWork && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in">
          <div role="dialog" aria-modal="true" aria-labelledby="leave-request-title" className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-4 sm:p-6 border border-slate-200 space-y-4 text-xs text-slate-800 max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 id="leave-request-title" className="font-bold text-slate-900 text-base">{isHourlyPermission ? (isRtl ? 'طلب إذن' : 'Request permission') : (isRtl ? 'طلب إجازة' : 'Request vacation')}</h3>
              <button type="button" aria-label={isRtl ? 'إغلاق' : 'Close'} onClick={() => setShowNewModal(false)} className="grid h-10 w-10 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
                ✕
              </button>
            </div>

            {submissionError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{submissionError}</div>}

            <form onSubmit={handleSubmitLeave} className="space-y-4">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('requestType')}</label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium"
                >
                  {activeTab !== 'permissions' && <><option value="annual">Annual Leave (إجازة اعتيادية)</option>
                  <option value="casual">Casual / Daily Leave (إجازة عارضة)</option>
                  <option value="sick">Sick Leave (إجازة مرضية)</option>
                  <option value="emergency">Emergency Leave (إجازة طارئة)</option>
                  </>}
                  {activeTab === 'permissions' && <><option value="late_arrival">Late Arrival Permission (إذن تأخير رسمي)</option>
                  <option value="early_leave">Early Leave Permission (إذن انصراف مبكر)</option>
                  <option value="short_hourly">Short Hourly Permission (إذن ساعي)</option>
                  </>}
                </select>
              </div>

              {/* Dynamic Balance Indicator */}
              {!isHourlyPermission && !isRemoteWork && <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl grid grid-cols-1 min-[420px]:grid-cols-3 gap-2 text-xs">
                <div>
                  <span className="text-slate-500 block">{isRtl ? 'الرصيد المتاح:' : 'Available Balance:'}</span>
                  <span className="font-bold text-blue-900">{selectedBalance ? `${availableBal} ${isRtl ? 'يوم' : 'days'}` : (isRtl ? 'غير متاح' : 'Not available')}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">{isRtl ? 'المدة المطلوبة:' : 'Requested:'}</span>
                  <span className="font-bold text-slate-900">{requestedDuration} {isRtl ? (isHourlyPermission ? 'ساعة' : 'يوم') : (isHourlyPermission ? 'hours' : 'days')}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">{isRtl ? 'الرصيد بعد الخصم:' : 'Balance After Approval:'}</span>
                  <span className="font-bold text-emerald-700">{selectedBalance ? `${balanceAfter} ${isRtl ? 'يوم' : 'days'}` : (isRtl ? 'غير متاح' : 'Not available')}</span>
                </div>
              </div>}

              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('startDate')}</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setStartDate(nextStart);
                      if (endDate < nextStart) setEndDate(nextStart);
                    }}
                    className="w-full p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('endDate')}</label>
                  <input
                    type="date"
                    required
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  {isRtl ? (isHourlyPermission ? 'المدة بالساعات' : 'عدد الأيام') : (isHourlyPermission ? 'Duration (hours)' : 'Number of days')}
                </label>
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  required
                  value={requestedDuration}
                  readOnly={!isHourlyPermission}
                  onChange={(e) => setDurationUnits(Number(e.target.value) || 0)}
                  className="w-full p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                />
                {!isHourlyPermission && <p className="mt-1 text-xs text-slate-500">{isRtl ? 'تُحسب الأيام من تاريخ البداية إلى النهاية شاملًا اليومين.' : 'Calendar days, including the start and end dates.'}</p>}
              </div>

              {leaveType === 'external_site' && (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <span className="font-bold text-slate-800 block">External Field Work Specifics</span>
                  <input
                    type="text"
                    placeholder="Client Name (e.g. Survey Authority)"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full p-2 rounded-lg bg-white border border-slate-200 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Project Name (e.g. Cadastral Boundary Survey)"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    className="w-full p-2 rounded-lg bg-white border border-slate-200 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Site Location / Coordinates"
                    value={siteLocation}
                    onChange={(e) => setSiteLocation(e.target.value)}
                    className="w-full p-2 rounded-lg bg-white border border-slate-200 text-xs"
                  />
                </div>
              )}

              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('reason')}</label>
                <textarea
                  rows={2}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explain justification for leave or permit..."
                  className="w-full p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                />
              </div>

              {!isRemoteWork && <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('handoverPlan')}</label>
                <input
                  type="text"
                  value={handoverNotes}
                  onChange={(e) => setHandoverNotes(e.target.value)}
                  placeholder="Task handover details during absence..."
                  className="w-full p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                />
              </div>}

              {!isRemoteWork && <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-2">
                <label className="font-bold text-amber-900 block">
                  {isRtl ? 'زميل تغطية المهام أثناء الغياب (اختياري)' : 'Task-cover colleague (optional)'}
                </label>
                <select
                  value={proxyEmployeeId}
                  onChange={(event) => setProxyEmployeeId(event.target.value)}
                  className="w-full rounded-lg border border-amber-200 bg-white p-2 text-xs text-slate-800"
                >
                  <option value="">
                    {isLoadingProxyCandidates
                      ? (isRtl ? 'جارٍ تحميل الزملاء...' : 'Loading colleagues...')
                      : (isRtl ? 'اختر الزميل المسؤول عن تغطية المهام' : 'Select the colleague covering your work')}
                  </option>
                  {proxyCandidates.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {isRtl ? candidate.nameAr : candidate.nameEn} — {isRtl ? candidate.jobTitleAr : candidate.jobTitleEn}
                    </option>
                  ))}
                </select>
                {!isLoadingProxyCandidates && proxyCandidates.length === 0 && (
                  <p className="text-[11px] text-rose-700">
                    {isRtl ? 'لا توجد قائمة زملاء متاحة حالياً. تواصل مع الإدارة.' : 'No colleagues are available right now. Please contact your administrator.'}
                  </p>
                )}
              </div>}


              <div className="flex flex-col-reverse min-[420px]:flex-row items-stretch min-[420px]:items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-semibold"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-11 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm disabled:opacity-50"
                >
                  {submitting ? (isRtl ? 'جارٍ الإرسال…' : 'Sending…') : (isRtl ? 'إرسال طلب الاعتماد' : 'Submit request for approval')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
