import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { Clock, CheckCircle, AlertTriangle, LogOut, ShieldCheck, X } from 'lucide-react';

interface CheckOutSummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  isLogoutFlow?: boolean;
}

export const CheckOutSummaryModal: React.FC<CheckOutSummaryModalProps> = ({
  isOpen,
  onClose,
  isLogoutFlow = false,
}) => {
  const { currentUser, completeLogout, isFullAccessUser } = useAuth();
  const { todayAttendance, checkOut } = useData();
  const { t, isRtl } = useLanguage();
  const [isProcessing, setIsProcessing] = useState(false);
  const [summaryData, setSummaryData] = useState<any>(null);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handlePerformCheckOut = async () => {
    setIsProcessing(true);
    setError('');
    try {
      const updated = await checkOut();
      setSummaryData(updated || todayAttendance);
    } catch (e) {
      console.error(e);
      setError(isRtl ? 'تعذر حفظ الانصراف. تحقق من الاتصال وحاول مرة أخرى.' : 'Could not save check-out. Check your connection and try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFinish = () => {
    if (isLogoutFlow) {
      completeLogout();
    } else {
      onClose();
    }
  };

  // If session is already closed or just closed, show numbers
  const record = summaryData || todayAttendance;
  const isAlreadyCheckedOut = !!record?.checkOutTime;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-200">
      <div role="dialog" aria-modal="true" aria-labelledby="checkout-dialog-title" className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[calc(100dvh-1.5rem)] overflow-y-auto text-slate-800">
        {/* Header */}
        <div className="bg-slate-950 text-white px-5 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-blue-300">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h3 id="checkout-dialog-title" className="text-base font-bold">{t('dailySummary')}</h3>
                <p className="text-xs text-blue-200/80">
                  {isRtl ? currentUser.nameAr : currentUser.nameEn} ({currentUser.employeeCode})
                </p>
              </div>
            </div>
            <button type="button" onClick={onClose} aria-label={isRtl ? 'إغلاق' : 'Close'} className="grid h-9 w-9 place-items-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-white/70">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-5 sm:p-6 space-y-5">
          {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
          {!isAlreadyCheckedOut ? (
            <div className="text-center py-2 space-y-3">
              <div className="w-11 h-11 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h4 className="font-semibold text-slate-900">
                {isRtl ? 'هل تريد تسجيل الانصراف وحساب ساعات العمل الآن؟' : 'Ready to Check Out & Calculate Daily Hours?'}
              </h4>
              <p className="text-sm leading-6 text-slate-500 max-w-sm mx-auto">
                {isRtl
                  ? 'سيتم حساب صافي ساعات العمل، الساعات الأساسية، الإضافي (Overtime)، وفترة الاستراحة وفقاً لسياسة الشركة.'
                  : 'Total hours, break duration, regular working time and overtime will be computed automatically.'}
              </p>
              <div className="pt-2">
                <button type="button"
                  onClick={handlePerformCheckOut}
                  disabled={isProcessing}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-700 transition shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                >
                  {isProcessing ? t('loading') : t('checkOut')}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-3 text-emerald-800 text-sm">
                <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>
                  {isRtl
                    ? 'تم تسجيل الانصراف بنجاح واحتساب إجمالي ساعات العمل لليوم.'
                    : 'Attendance check-out successfully recorded with automated hour calculation.'}
                </span>
              </div>

              {/* Metrics Grid */}
              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 text-sm">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-xs text-slate-500 block mb-1">{t('checkedInAt')}</span>
                  <span className="font-bold text-slate-800 text-base">{record?.checkInTime || '--:--'}</span>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-xs text-slate-500 block mb-1">{t('checkedOutAt')}</span>
                  <span className="font-bold text-slate-800 text-base">{record?.checkOutTime || '--:--'}</span>
                </div>
                <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-100">
                  <span className="text-xs text-blue-700 font-medium block mb-1">{t('netHours')}</span>
                  <span className="font-bold text-blue-900 text-lg">
                    {record?.netWorkedHours ?? 0} <span className="text-xs font-normal">{isRtl ? 'ساعة' : 'hrs'}</span>
                  </span>
                </div>
                <div className="p-3 bg-emerald-50/60 rounded-xl border border-emerald-100">
                  <span className="text-xs text-emerald-700 font-medium block mb-1">{t('overtimeHours')}</span>
                  <span className="font-bold text-emerald-900 text-lg">
                    {record?.overtimeHours ?? 0} <span className="text-xs font-normal">{isRtl ? 'ساعة' : 'hrs'}</span>
                  </span>
                </div>
              </div>

              {/* Secondary details */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 space-y-2 text-xs text-slate-600">
                <div className="flex justify-between items-center">
                  <span>{t('breakTime')}:</span>
                  <span className="font-medium text-slate-800">{record?.breakDurationMinutes ?? 60} mins</span>
                </div>
                <div className="flex justify-between items-center">
                  <span>{t('lateMinutes')}:</span>
                  <span className={`font-medium ${record?.lateMinutes > 0 ? 'text-amber-600' : 'text-slate-800'}`}>
                    {record?.lateMinutes ?? 0} mins
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span>{t('earlyMinutes')}:</span>
                  <span className={`font-medium ${record?.earlyLeaveMinutes > 0 ? 'text-amber-600' : 'text-slate-800'}`}>
                    {record?.earlyLeaveMinutes ?? 0} mins
                  </span>
                </div>
                {(isFullAccessUser || record?.status !== 'outside_review') && <div className="flex justify-between items-center pt-1 border-t border-slate-200">
                  <span>{t('geofenceStatus')}:</span>
                  <span className="font-medium text-emerald-700 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    {record?.status ? t(record.status as any) : t('withinZone')}
                  </span>
                </div>}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 bg-slate-50/80 flex items-center justify-between gap-3">
          <button type="button" onClick={onClose} className="px-2 py-2 text-sm font-medium text-slate-500 transition hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 rounded-lg">
            {isRtl ? 'رجوع' : 'Back'}
          </button>
          {isAlreadyCheckedOut && (
            <button
              onClick={handleFinish}
              className="px-5 py-2.5 rounded-xl bg-slate-900 text-white font-medium hover:bg-slate-800 transition flex items-center gap-2 text-sm shadow-sm"
            >
              {isLogoutFlow ? (
                <>
                  <LogOut className="w-4 h-4" />
                  <span>{t('signOut')}</span>
                </>
              ) : (
                <span>{t('confirm')}</span>
              )}
            </button>
          )}

          {!isAlreadyCheckedOut && isLogoutFlow && (
            <button
              onClick={() => {
                completeLogout();
              }}
              className="px-4 py-2 text-sm text-slate-500 hover:text-slate-800 transition"
            >
              {isRtl ? 'تسجيل خروج دون انصراف' : 'Sign Out Without Checkout'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
