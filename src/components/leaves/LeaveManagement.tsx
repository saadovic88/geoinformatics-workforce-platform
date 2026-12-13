import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { LeaveType, LeaveRequest } from '../../types';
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
import { canSubmitOwnLeave, isLeaveExempt, isLeaveObserver } from '../../utils/leavePolicy';
import { supabase } from '../../lib/supabase';
import { companyDate, isCompanyDateRange } from '../../utils/companyDate';

interface LeaveManagementProps {
  initialTab?: 'requests' | 'balances' | 'dual_approval' | 'wfh_field';
}

type ProxyCandidate = {
  id: string;
  nameEn: string;
  nameAr: string;
  jobTitleEn: string;
  jobTitleAr: string;
};

export const LeaveManagement: React.FC<LeaveManagementProps> = ({ initialTab = 'requests' }) => {
  const { currentUser, users } = useAuth();
  const {
    leaveRequests,
    leaveBalances,
    createLeaveRequest,
    handleLeaveApproval,
    cancelLeaveRequest,
  } = useData();
  const { t, isRtl } = useLanguage();

  const [activeTab, setActiveTab] = useState<'requests' | 'balances' | 'dual_approval' | 'wfh_field'>(initialTab);
  const [showNewModal, setShowNewModal] = useState(false);

  // Form states
  const [leaveType, setLeaveType] = useState<LeaveType>('annual');
  const [startDate, setStartDate] = useState(companyDate);
  const [endDate, setEndDate] = useState(companyDate);
  const [durationUnits, setDurationUnits] = useState(1);
  const [reason, setReason] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [contactWhileAway, setContactWhileAway] = useState('');
  const [proxyEmployeeId, setProxyEmployeeId] = useState('');
  const [proxyCandidates, setProxyCandidates] = useState<ProxyCandidate[]>([]);
  const [isLoadingProxyCandidates, setIsLoadingProxyCandidates] = useState(Boolean(supabase));
  const [submissionError, setSubmissionError] = useState('');
  const [approvalError, setApprovalError] = useState('');
  // Field site specifics
  const [clientName, setClientName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [siteLocation, setSiteLocation] = useState('');

  // Rejection/Approval comment input
  const [approvalNotes, setApprovalNotes] = useState<Record<string, string>>({});

  const canRequestLeave = canSubmitOwnLeave(currentUser);

  // A proxy is a minimal, purpose-built directory: it exposes only the name
  // and job title needed to hand over work, never colleagues' private data.
  useEffect(() => {
    const localCandidates = users
      .filter((user) => user.id !== currentUser.id && user.status === 'active')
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
        setProxyCandidates(data.map((candidate) => ({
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
  const visibleLeaveRequests = leaveRequests.filter((request) =>
    request.employeeId === currentUser.id ||
    request.approvalSteps.some((step) => step.approverId === currentUser.id)
  );
  const canReviewLeave = leaveRequests.some((request) =>
    request.approvalSteps.some((step) => step.approverId === currentUser.id)
  );


  // Balances for current user
  const myBalances = leaveBalances.filter((b) => b.employeeId === currentUser.id);
  const selectedBalance = myBalances.find((b) => b.leaveType === leaveType);
  const availableBal = selectedBalance ? selectedBalance.remaining : 21;
  const balanceAfter = Math.max(0, availableBal - durationUnits);
  const isRemoteWork = leaveType === 'wfh';

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRequestLeave || !reason.trim() || (!isRemoteWork && !proxyEmployeeId)) {
      setSubmissionError(isRtl ? 'أكمل سبب الطلب واختر زميل تغطية المهام.' : 'Add a reason and select a work-cover colleague.');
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
    const result = await createLeaveRequest({
      employeeId: currentUser.id,
      leaveType,
      startDate,
      endDate,
      durationUnits: isRemoteWork ? Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400000) + 1 : Number(durationUnits),
      unit: ['late_arrival', 'early_leave', 'short_hourly'].includes(leaveType) ? 'hours' : 'days',
      reason,
      handoverNotes,
      contactWhileAway,
      proxyEmployeeId: isRemoteWork ? undefined : proxyEmployeeId,
      externalSiteDetails:
        leaveType === 'external_site'
          ? {
              clientName,
              projectName,
              siteLocation,
            }
          : undefined,
    });

    if (!result.ok) {
      setSubmissionError(isRtl ? `تعذر إرسال الطلب: ${result.message || 'حاول مرة أخرى.'}` : `Could not submit the request: ${result.message || 'Please try again.'}`);
      return;
    }

    setShowNewModal(false);
    setReason('');
    setHandoverNotes('');
    setContactWhileAway('');
    setProxyEmployeeId('');
  };

  const actOnLeave = async (requestId: string, approverId: string, decision: 'approved' | 'rejected', notes?: string) => {
    setApprovalError('');
    const result = await handleLeaveApproval(requestId, approverId, decision, notes);
    if (!result.ok) setApprovalError(result.message || (isRtl ? 'تعذر حفظ قرار الاعتماد.' : 'The approval decision could not be saved.'));
  };

  // Every routed decision remains available to its owner for amendment.
  const pendingDual = visibleLeaveRequests.filter(
    (r) => r.status !== 'cancelled' && r.approvalSteps.some((step) => step.approverId === currentUser.id)
  );
  const pendingForReview = pendingDual.filter((request) =>
    request.approvalSteps.some((step) => step.approverId === currentUser.id)
  );

  const approvalLabel = (status: LeaveRequest['approvalSteps'][number]['status']) => {
    if (status === 'approved') return isRtl ? 'موافق' : 'Approved';
    if (status === 'rejected') return isRtl ? 'رافض' : 'Rejected';
    return isRtl ? 'بانتظار التوقيع' : 'Awaiting signature';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <h1 className="text-xl font-bold text-slate-900">{activeTab === 'balances' ? t('navLeaveBalances') : activeTab === 'dual_approval' ? t('navDualApproval') : activeTab === 'wfh_field' ? t('navWfhField') : t('navLeaveRequests')}</h1>
          </div>
          <p className="text-xs text-slate-500">
            {isRtl
              ? 'إدارة الإجازات والأذونات مع مسار اعتماد تلقائي بحسب القسم وصلاحيات المسؤولين.'
              : 'Leave management with an approval route determined by department and authorized reviewers.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {canRequestLeave && <button
              onClick={() => setShowNewModal(true)}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-xs transition flex items-center gap-2"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{t('requestLeaveBtn')}</span>
            </button>}
        </div>
      </div>

      {/* Independent approval route */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-900 via-indigo-950 to-slate-900 text-white shadow-md flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-emerald-400 font-bold border border-white/10">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-0.5">
            <h3 className="font-bold text-sm">{isRtl ? 'مسار اعتماد الإجازات' : 'Leave approval route'}</h3>
            <p className="text-xs text-blue-200/80 max-w-2xl leading-relaxed">
              {isRtl
                ? 'يعتمد الطلب بعد موافقة محمد بدوي وعمرو وبدر ورئيس القسم المختص. تظهر حالة كل توقيع بوضوح؛ وإذا رُفض الطلب، يبقى مرفوضاً إلى أن يعدّل صاحب الرفض قراره.'
                : 'A request is approved only after Mohamed Badawy, Amr, Badr, and the relevant department head have each approved it. Every signature is visible; a rejection remains in effect until that reviewer changes it.'}
            </p>
          </div>
        </div>

        <span className="hidden sm:inline-flex px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-xs font-semibold">{isRtl ? 'توقيعات مستقلة' : 'Independent signatures'}</span>
      </div>

      {!canRequestLeave && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
          {isLeaveExempt(currentUser)
            ? (isRtl ? 'لا يتطلب دورك التنفيذي تقديم طلبات إجازة أو أذونات عبر المنصة.' : 'Your executive role is exempt from submitting leave or permission requests in this platform.')
            : isLeaveObserver(currentUser)
            ? (isRtl ? 'حسابك للمراقبة فقط: لا يمكنك تقديم أو اعتماد طلبات الإجازة.' : 'This is a monitoring-only account: leave requests and approvals are unavailable.')
            : null}
        </div>
      )}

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

      {/* TAB 1: ALL LEAVE REQUESTS */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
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
                  {visibleLeaveRequests.filter((req) => req.leaveType !== 'wfh' && req.leaveType !== 'external_site').map((req) => {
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
                                {isRtl ? `${approvedCount}/${req.approvalSteps.length} موافقات` : `${approvedCount}/${req.approvalSteps.length} approved`}
                              </span>
                              {rejectedCount > 0 && (
                                <span className="font-bold text-rose-600">{isRtl ? `${rejectedCount} رفض` : `${rejectedCount} rejected`}</span>
                              )}
                            </div>
                            {req.approvalSteps.map((s, i) => (
                              <div key={i} className="flex items-center gap-1.5">
                                <span className="font-medium text-slate-700 truncate max-w-[120px]">
                                  {s.approverName.split(' ')[0]}:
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
                          {isMyRequest && req.status !== 'cancelled' && req.status !== 'rejected' && (
                            <button
                              onClick={() => cancelLeaveRequest(req.id)}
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
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DUAL APPROVAL CENTER */}
      {canReviewLeave && activeTab === 'dual_approval' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-800 text-sm">
              {isRtl ? 'طلبات الإجازة والأذونات بانتظار التوقيع والاعتماد' : 'Pending Requests Requiring Signatures'}
            </h3>
            <span className="text-xs text-slate-500">
              {isRtl ? 'المستخدم الحالي: ' : 'Active User: '}<b>{isRtl ? currentUser.nameAr : currentUser.nameEn}</b> ({isRtl ? currentUser.jobTitleAr : currentUser.roleId})
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingForReview.length === 0 ? (
              <div className="col-span-2 p-12 bg-white rounded-2xl border border-slate-200 text-center text-slate-400 text-xs">
                {isRtl
                  ? 'لا توجد طلبات بانتظار اعتمادكم حالياً.'
                  : 'There are no requests awaiting your approval.'}
              </div>
            ) : (
              pendingForReview.map((req) => {
                const requester = users.find((u) => u.id === req.employeeId);

                // Permission rule: user cannot approve their own request!
                const isRequester = currentUser.id === req.employeeId;

                const currentApprovalStep = req.approvalSteps.find((step) => step.approverId === currentUser.id);

                const notes = approvalNotes[req.id] || '';
                const approvedCount = req.approvalSteps.filter((step) => step.status === 'approved').length;
                const rejectedCount = req.approvalSteps.filter((step) => step.status === 'rejected').length;
                const pendingCount = req.approvalSteps.length - approvedCount - rejectedCount;

                return (
                  <div
                    key={req.id}
                    className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-sm space-y-4 text-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          src={requester?.avatarUrl}
                          name={requester ? (isRtl ? requester.nameAr : requester.nameEn) : ''}
                          size="md"
                          rounded="xl"
                        />
                        <div>
                          <h4 className="font-bold text-slate-900 text-sm">
                            {requester ? (isRtl ? requester.nameAr : requester.nameEn) : 'Requester'}
                          </h4>
                          <p className="text-slate-400 text-[11px]">
                            {requester?.employeeCode} • {isRtl ? requester?.jobTitleAr : requester?.jobTitleEn}
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 font-bold uppercase text-[10px]">
                        {req.leaveType} ({req.durationUnits} {req.unit})
                      </span>
                    </div>

                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5 text-slate-700">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">{isRtl ? 'الفترة الزمنية:' : 'Duration Period:'}</span>
                        <span className="font-semibold text-slate-900">{req.startDate} to {req.endDate}</span>
                      </div>
                      <p className="text-xs pt-1 text-slate-800"><b>{isRtl ? 'السبب:' : 'Reason:'}</b> {req.reason}</p>
                      {req.handoverNotes && (
                        <p className="text-[11px] text-slate-500"><b>{isRtl ? 'تسليم المهام:' : 'Handover:'}</b> {req.handoverNotes}</p>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                      <span className="font-bold text-slate-700">
                        {isRtl ? `حالة التوقيعات: ${approvedCount}/${req.approvalSteps.length} موافق` : `Signature progress: ${approvedCount}/${req.approvalSteps.length} approved`}
                      </span>
                      <span className="text-emerald-700">{isRtl ? `${approvedCount} موافق` : `${approvedCount} approved`}</span>
                      <span className="text-amber-700">{isRtl ? `${pendingCount} بانتظار التوقيع` : `${pendingCount} awaiting`}</span>
                      {rejectedCount > 0 && <span className="font-bold text-rose-700">{isRtl ? `${rejectedCount} رافض` : `${rejectedCount} rejected`}</span>}
                    </div>

                    {/* Each required reviewer and their current decision. */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      {req.approvalSteps.map((step) => (
                        <div key={step.approverId} className={`p-2.5 rounded-xl border ${step.status === 'approved' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : step.status === 'rejected' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-amber-50/70 border-amber-200 text-amber-800'}`}>
                          <span className="font-bold block truncate">{step.approverName}</span>
                          <span className="text-[10px] block mt-0.5">{isRtl ? 'الحالة: ' : 'Status: '}<b>{approvalLabel(step.status)}</b></span>
                          {step.notes && <p className="text-[10px] text-slate-500 italic mt-1">"{step.notes}"</p>}
                        </div>
                      ))}
                    </div>

                    {/* Action Controls for Approvers */}
                    {!isRequester && currentApprovalStep ? (
                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        <input
                          type="text"
                          placeholder={isRtl ? 'ملاحظات الموافقة أو الرفض...' : 'Signatory remarks or reason...'}
                          value={notes}
                          onChange={(e) =>
                            setApprovalNotes({ ...approvalNotes, [req.id]: e.target.value })
                          }
                          className="w-full p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                        />

                        <div className="flex gap-2 mb-2">
                          <button onClick={() => void actOnLeave(req.id, currentApprovalStep.approverId, 'approved', notes)} className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-xs">
                            {currentApprovalStep.status === 'rejected'
                              ? (isRtl ? 'إلغاء الرفض والموافقة' : 'Reverse rejection and approve')
                              : (isRtl ? `اعتماد بصفتي ${currentApprovalStep.approverName}` : `Approve as ${currentApprovalStep.approverName}`)}
                          </button>
                          <button onClick={() => void actOnLeave(req.id, currentApprovalStep.approverId, 'rejected', notes)} className="px-3 py-2 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold text-[11px]">
                            {currentApprovalStep.status === 'approved' ? (isRtl ? 'سحب الموافقة ورفض' : 'Withdraw approval') : (isRtl ? 'رفض' : 'Reject')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg italic">
                        {isRtl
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {myBalances.map((bal, i) => (
              <div key={i} className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-2">
                <span className="text-xs text-slate-500 font-bold uppercase tracking-wider block">
                  {bal.leaveType} Leave
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-black text-slate-900">{bal.remaining}</span>
                  <span className="text-xs text-slate-400">/ {bal.entitlement} {bal.unit}</span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-blue-600 h-full rounded-full"
                    style={{ width: `${(bal.remaining / bal.entitlement) * 100}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-slate-500 pt-1">
                  <span>Used: {bal.used}</span>
                  <span>Pending: {bal.pending}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: WFH & FIELD PERMITS */}
      {activeTab === 'wfh_field' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">
                {isRtl ? 'تصاريح العمل عن بُعد والمهام الميدانية' : 'Remote Work & External Field Site Permissions'}
              </h3>
              <p className="text-slate-500 text-xs">
                {isRtl
                  ? 'التصاريح المعتمدة تمنع تلقائياً مخالفة النطاق الجغرافي (500م) وتسجل الحضور كنظامي.'
                  : 'Approved requests automatically permit check-in from outside office geofence without attendance penalty.'}
              </p>
            </div>
            {canRequestLeave && <button
              onClick={() => {
                setLeaveType('wfh');
                setShowNewModal(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs"
            >
              + {isRtl ? 'طلب تصريح جديد' : 'New Permit'}
            </button>}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleLeaveRequests
              .filter((r) => r.leaveType === 'wfh' || r.leaveType === 'external_site')
              .map((permit) => {
                const requester = users.find((u) => u.id === permit.employeeId);
                return (
                  <div key={permit.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">
                        {requester ? (isRtl ? requester.nameAr : requester.nameEn) : permit.employeeId}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                          permit.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {permit.status.toUpperCase()}
                      </span>
                    </div>
                    <span className="inline-block px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-bold text-[10px] uppercase">
                      {permit.leaveType.replace('_', ' ')}
                    </span>
                    <p className="text-slate-600 text-[11px]">{permit.reason}</p>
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
          <div role="dialog" aria-modal="true" aria-labelledby="remote-work-title" className="w-full max-w-lg overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl dark:bg-slate-900 dark:text-white">
            <div className="flex items-start justify-between bg-slate-900 p-5 text-white"><div><p className="text-xs font-semibold text-emerald-300">{isRtl ? 'تصريح عمل' : 'Work permit'}</p><h3 id="remote-work-title" className="mt-1 text-lg font-bold">{isRtl ? 'العمل عن بُعد' : 'Remote work'}</h3><p className="mt-1 text-xs text-slate-300">{isRtl ? 'يوم عمل عادي من خارج المقر.' : 'A regular working day outside the office.'}</p></div><button type="button" onClick={() => setShowNewModal(false)} aria-label={isRtl ? 'إغلاق' : 'Close'} className="rounded-lg p-2 text-slate-300 hover:bg-white/10">✕</button></div>
            <form onSubmit={handleSubmitLeave} className="space-y-4 p-5">
              {submissionError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{submissionError}</p>}
              <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{isRtl ? 'لا يُخصم هذا الطلب من رصيد إجازاتك.' : 'This request does not reduce your leave balance.'}</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">{isRtl ? 'من يوم' : 'From'}<input type="date" required value={startDate} onChange={(e) => { setStartDate(e.target.value); if (endDate < e.target.value) setEndDate(e.target.value); }} className="mt-1 w-full rounded-lg border border-slate-200 bg-transparent p-2" /></label><label className="text-sm font-semibold">{isRtl ? 'إلى يوم' : 'To'}<input type="date" required min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-transparent p-2" /></label></div>
              <label className="block text-sm font-semibold">{isRtl ? 'تفاصيل العمل وسبب الطلب' : 'Work details and reason'}<textarea required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={isRtl ? 'اكتب تفاصيل العمل أو مكانه...' : 'Describe the work or location...'} className="mt-1 w-full rounded-lg border border-slate-200 bg-transparent p-3 text-sm" /></label>
              <p className="text-xs text-slate-500">{isRtl ? 'يُرسل الطلب للمسؤولين عن الاعتماد حسب قسمك.' : 'Your request goes to your department approvers.'}</p>
              <div className="flex flex-wrap gap-2"><button type="submit" className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700">{isRtl ? 'إرسال الطلب' : 'Send request'}</button><button type="button" onClick={() => setShowNewModal(false)} className="rounded-lg px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-100">{isRtl ? 'إلغاء' : 'Cancel'}</button></div>
            </form>
          </div>
        </div>
      )}
      {showNewModal && !isRemoteWork && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in">
          <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-4 sm:p-6 border border-slate-200 space-y-4 text-xs text-slate-800 max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 text-base">{isRemoteWork ? (isRtl ? 'طلب عمل عن بُعد' : 'Remote work request') : t('requestLeaveBtn')}</h3>
              <button onClick={() => setShowNewModal(false)} className="text-slate-400 hover:text-slate-700">
                ✕
              </button>
            </div>

            {submissionError && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{submissionError}</div>}

            <form onSubmit={handleSubmitLeave} className="space-y-4">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('requestType')}</label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium"
                >
                  <option value="annual">Annual Leave (إجازة اعتيادية)</option>
                  <option value="casual">Casual / Daily Leave (إجازة عارضة)</option>
                  <option value="sick">Sick Leave (إجازة مرضية)</option>
                  <option value="emergency">Emergency Leave (إجازة طارئة)</option>
                  <option value="wfh">Work From Home (عمل عن بُعد - يمنع مخالفة السياج)</option>
                  <option value="external_site">External Site / Field Work (مهمة موقع ميداني)</option>
                  <option value="late_arrival">Late Arrival Permission (إذن تأخير رسمي)</option>
                  <option value="early_leave">Early Leave Permission (إذن انصراف مبكر)</option>
                  <option value="short_hourly">Short Hourly Permission (إذن ساعي)</option>
                </select>
              </div>

              {/* Dynamic Balance Indicator */}
              {isRemoteWork ? <div className="rounded-xl bg-emerald-50 p-3 text-emerald-800">{isRtl ? 'العمل عن بُعد يوم عمل عادي، ولا يُخصم من رصيد الإجازات.' : 'Remote work is a normal working day and does not reduce leave balances.'}</div> : <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl grid grid-cols-1 min-[420px]:grid-cols-3 gap-2 text-xs">
                <div>
                  <span className="text-slate-500 block">{isRtl ? 'الرصيد المتاح:' : 'Available Balance:'}</span>
                  <span className="font-bold text-blue-900">{availableBal} {isRtl ? 'يوم' : 'days'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">{isRtl ? 'المدة المطلوبة:' : 'Requested:'}</span>
                  <span className="font-bold text-slate-900">{durationUnits} {isRtl ? (['late_arrival', 'early_leave', 'short_hourly'].includes(leaveType) ? 'ساعة' : 'يوم') : (['late_arrival', 'early_leave', 'short_hourly'].includes(leaveType) ? 'hours' : 'days')}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">{isRtl ? 'الرصيد بعد الخصم:' : 'Balance After Approval:'}</span>
                  <span className="font-bold text-emerald-700">{balanceAfter} {isRtl ? 'يوم' : 'days'}</span>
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
                  Duration Units ({['late_arrival', 'early_leave', 'short_hourly'].includes(leaveType) ? 'Hours' : 'Days'})
                </label>
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  required
                  value={durationUnits}
                  onChange={(e) => setDurationUnits(parseFloat(e.target.value) || 1)}
                  className="w-full p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                />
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
                  {isRtl ? 'زميل تغطية المهام أثناء الغياب *' : 'Mandatory task-cover colleague *'}
                </label>
                <select
                  required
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
                    {isRtl ? 'لا توجد قائمة زملاء متاحة حالياً. يرجى تشغيل ترحيل دليل التغطية في Supabase.' : 'No colleagues are available yet. Run the proxy-directory migration in Supabase.'}
                  </p>
                )}
                <p className="text-[11px] leading-relaxed text-amber-800">
                  {isRtl ? 'سيصل للزميل إشعار تكليف تلقائي لتغطية مهامك. لا يتطلب هذا التكليف قبولاً أو رفضاً منه.' : 'The selected colleague receives an automatic work-cover notification. This assignment does not require their acceptance or refusal.'}
                </p>
              </div>}

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600">
                <b>{isRtl ? 'تنبيه مسار الاعتماد:' : 'Approval route notice:'}</b>{' '}
                {isRtl
                  ? 'سيتم تحويل هذا الطلب تلقائياً إلى المسؤولين المخوّلين حسب قسمك.'
                  : 'This request will be routed automatically to authorised reviewers for your department.'}
              </div>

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
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm"
                >
                  {isRtl ? 'إرسال طلب الاعتماد' : 'Submit request for approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
