import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { Clock, CheckCircle, LogOut, ShieldCheck, X, MessageSquareText, ChevronDown, ArrowLeft, LoaderCircle } from 'lucide-react';
import type { AttendanceRecord } from '../../types';
import { tracksPersonalAttendance } from '../../utils/accountNavigation';

interface CheckOutSummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  isLogoutFlow?: boolean;
}

export const CheckOutSummaryModal: React.FC<CheckOutSummaryModalProps> = ({ isOpen, onClose, isLogoutFlow = false }) => {
  const { currentUser, completeLogout, isFullAccessUser } = useAuth();
  const { todayAttendance, checkOut } = useData();
  const { t, isRtl } = useLanguage();
  const reducedMotion = useReducedMotion();
  const [isProcessing, setIsProcessing] = useState(false);
  const [summaryData, setSummaryData] = useState<AttendanceRecord | null>(null);
  const [error, setError] = useState('');
  const [noteExpanded, setNoteExpanded] = useState(false);
  const [noteText, setNoteText] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const processingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  const tr = (ar: string, en: string) => isRtl ? ar : en;

  // A mounted dialog must not carry yesterday's summary into a new day.
  // While open, background record refreshes do not replace the employee's draft.
  useEffect(() => {
    if (!isOpen) return;
    setSummaryData(null); setError(''); setNoteExpanded(false);
    setNoteText(todayAttendance?.employeeNote || '');
  }, [isOpen, todayAttendance?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => dialogRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !processingRef.current) { event.preventDefault(); onCloseRef.current(); }
      if (event.key !== 'Tab') return;
      const controls = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), textarea:not(:disabled), [href], [tabindex="0"]');
      if (!controls?.length) return;
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialogRef.current)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => { cancelAnimationFrame(frame); document.removeEventListener('keydown', onKeyDown); previousFocus?.focus(); };
  }, [isOpen]);

  const handlePerformCheckOut = async (includeNote: boolean) => {
    if (processingRef.current) return;
    processingRef.current = true; setIsProcessing(true); setError('');
    try {
      const note = includeNote && noteExpanded && noteText.trim() ? noteText.trim() : undefined;
      const updated = await checkOut(undefined, note);
      if (!updated && !todayAttendance) throw new Error('Attendance is unavailable.');
      setSummaryData(updated || todayAttendance || null);
    } catch {
      setError(tr('تعذر حفظ الانصراف. ملاحظتك ما زالت موجودة، حاول مرة أخرى.', 'Check-out could not be saved. Your note is still here. Please try again.'));
    } finally { processingRef.current = false; setIsProcessing(false); }
  };
  const handleFinish = () => { if (isLogoutFlow) completeLogout(); else onClose(); };
  const signOutOnly = isLogoutFlow && (!tracksPersonalAttendance(currentUser) || !todayAttendance);
  const record = summaryData || todayAttendance;
  const isAlreadyCheckedOut = !!record?.checkOutTime;
  const transition = { duration: reducedMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] as const };

  return <AnimatePresence>{isOpen && <motion.div key="checkout-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-slate-950/65 p-3 backdrop-blur-sm sm:p-5">
    <motion.div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="checkout-dialog-title" dir={isRtl ? 'rtl' : 'ltr'} initial={{ opacity: 0, y: reducedMotion ? 0 : 18, scale: reducedMotion ? 1 : 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: reducedMotion ? 0 : 8 }} transition={transition} className="checkout-dialog my-auto w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 max-h-[calc(100dvh-1.5rem)]">
      {signOutOnly ? (
        <div className="space-y-6 p-5 sm:p-6">
          <header className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200">
              <LogOut aria-hidden="true" className={`h-5 w-5 ${isRtl ? 'rotate-180' : ''}`} />
            </span>
            <h2 id="checkout-dialog-title" className="flex-1 text-lg font-bold">
              {tr('هل تريد تسجيل الخروج؟', 'Sign out of your account?')}
            </h2>
            <button type="button" onClick={onClose} aria-label={tr('إغلاق', 'Close')} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </header>
          <footer className="flex items-center justify-end gap-3">
            <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-slate-300 px-5 text-sm font-semibold hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800">
              {tr('إلغاء', 'Cancel')}
            </button>
            <button type="button" onClick={completeLogout} className="min-h-11 rounded-lg bg-blue-600 px-5 text-sm font-bold text-white hover:bg-blue-700">
              {t('signOut')}
            </button>
          </footer>
        </div>
      ) : <>
      <header className="checkout-dialog-header flex items-start justify-between gap-4 px-5 py-5 text-white sm:px-6">
        <div className="flex items-center gap-3"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/15 bg-white/10"><Clock className="h-5 w-5" /></div><div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-blue-100">{tr('ختام يوم العمل', 'END OF WORKDAY')}</p><h2 id="checkout-dialog-title" className="mt-1 text-lg font-bold">{isAlreadyCheckedOut ? tr('ملخص يومك', 'Your day summary') : tr('إنهاء يوم العمل', 'Finish your workday')}</h2><p className="mt-1 text-xs text-blue-100">{isRtl ? currentUser.nameAr : currentUser.nameEn} · {currentUser.employeeCode}</p></div></div>
        <button type="button" disabled={isProcessing} onClick={onClose} aria-label={tr('إغلاق', 'Close')} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-blue-50 transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-40"><X className="h-5 w-5" /></button>
      </header>
      <div className="space-y-5 p-5 sm:p-6">
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm leading-6 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">{error}</p>}
        {!isAlreadyCheckedOut ? <>
          <div><h3 className="text-base font-bold">{tr('جاهز لإنهاء يومك؟', 'Ready to finish your day?')}</h3><p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{tr('سنسجّل وقت الانصراف ونحسب ساعات العمل لليوم.', 'We will record your check-out time and calculate today’s working hours.')}</p></div>
          <section className="checkout-note rounded-xl border border-blue-200 bg-blue-50/60 dark:border-blue-800/70 dark:bg-blue-950/30" aria-labelledby="checkout-note-title">
            <button type="button" disabled={isProcessing} aria-expanded={noteExpanded} aria-controls="checkout-note-editor" onClick={() => { setNoteExpanded(value => !value); if (!noteExpanded) requestAnimationFrame(() => noteRef.current?.focus()); }} className="flex w-full items-center gap-3 rounded-xl p-4 text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white text-blue-700 shadow-sm dark:bg-blue-900/50 dark:text-blue-200"><MessageSquareText className="h-5 w-5" /></span><span className="min-w-0 flex-1"><span id="checkout-note-title" className="block text-sm font-bold text-slate-900 dark:text-white">{tr('هل ترغب في إضافة ملاحظة لليوم؟', 'Would you like to add a note for today?')}</span><span className="mt-1 block text-xs leading-5 text-slate-600 dark:text-slate-300">{tr('اختياري · تظهر مع تفاصيل يومك في التقارير', 'Optional · included with your day in reports')}</span></span><motion.span animate={{ rotate: noteExpanded ? 180 : 0 }} transition={transition}><ChevronDown className="h-4 w-4 text-blue-700 dark:text-blue-200" /></motion.span></button>
            <AnimatePresence initial={false}>{noteExpanded && <motion.div id="checkout-note-editor" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={transition} className="overflow-hidden"><div className="px-4 pb-4"><label htmlFor="checkout-daily-note" className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-200">{tr('ملاحظتك (اختياري)', 'Your note (optional)')}</label><textarea ref={noteRef} id="checkout-daily-note" maxLength={2000} value={noteText} disabled={isProcessing} onChange={event => setNoteText(event.target.value)} rows={3} placeholder={tr('أي تفاصيل تحب إضافتها عن يومك…', 'Anything you would like to add about your day…')} aria-describedby="checkout-note-counter" className="block w-full resize-y rounded-lg border border-blue-200 bg-white p-3 text-sm leading-6 text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-950 dark:text-white dark:focus:border-blue-400 dark:focus:ring-blue-400/20" /><p id="checkout-note-counter" dir="ltr" className="mt-2 text-end text-[11px] tabular-nums text-slate-500 dark:text-slate-400">{noteText.length} / 2000</p></div></motion.div>}</AnimatePresence>
          </section>
          <div className="flex flex-col gap-2"><button type="button" onClick={() => void handlePerformCheckOut(true)} disabled={isProcessing || !todayAttendance} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-wait disabled:opacity-50">{isProcessing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}{isProcessing ? tr('جارٍ حفظ الانصراف…', 'Saving check-out…') : noteExpanded && noteText.trim() ? tr('حفظ الملاحظة وتسجيل الانصراف', 'Save note & check out') : tr('تسجيل الانصراف', 'Check out')}</button>{noteExpanded && <button type="button" disabled={isProcessing || !todayAttendance} onClick={() => void handlePerformCheckOut(false)} className="min-h-10 rounded-lg px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white">{tr('تخطي الملاحظة وتسجيل الانصراف', 'Skip the note & check out')}</button>}</div>
        </> : <>
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"><CheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-300" /><span>{tr('تم تسجيل الانصراف وحفظ تفاصيل يومك.', 'Your check-out and day details have been saved.')}</span></div>
          <dl className="grid grid-cols-2 gap-3">{[
            [t('checkedInAt'), record?.checkInTime || '--:--'], [t('checkedOutAt'), record?.checkOutTime || '--:--'],
            [t('netHours'), `${record?.netWorkedHours ?? 0} ${tr('ساعة', 'hrs')}`], [t('overtimeHours'), `${record?.overtimeHours ?? 0} ${tr('ساعة', 'hrs')}`],
          ].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70"><dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt><dd className="mt-2 text-base font-bold tabular-nums text-slate-900 dark:text-white">{value}</dd></div>)}</dl>
          {record?.employeeNote && <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-800 dark:bg-blue-950/30"><p className="flex items-center gap-2 text-xs font-semibold text-blue-800 dark:text-blue-200"><MessageSquareText className="h-4 w-4" />{tr('ملاحظتك لليوم', 'Your daily note')}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 dark:text-slate-200">{record.employeeNote}</p></div>}
          <dl className="space-y-2 text-xs text-slate-600 dark:text-slate-300"><div className="flex justify-between gap-3"><dt>{t('lateMinutes')}</dt><dd className="font-semibold tabular-nums">{record?.lateMinutes ?? 0} {tr('دقيقة', 'mins')}</dd></div><div className="flex justify-between gap-3"><dt>{t('earlyMinutes')}</dt><dd className="font-semibold tabular-nums">{record?.earlyLeaveMinutes ?? 0} {tr('دقيقة', 'mins')}</dd></div>{(isFullAccessUser || record?.status !== 'outside_review') && <div className="flex justify-between gap-3"><dt>{t('geofenceStatus')}</dt><dd className="flex items-center gap-1.5 font-semibold"><ShieldCheck className="h-3.5 w-3.5" />{record?.status ? t(record.status as any) : t('withinZone')}</dd></div>}</dl>
        </>}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-700 dark:bg-slate-900 sm:px-6"><button type="button" disabled={isProcessing} onClick={onClose} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"><ArrowLeft className={`h-3.5 w-3.5 ${isRtl ? 'rotate-180' : ''}`} />{tr('رجوع', 'Back')}</button>{isAlreadyCheckedOut ? <button type="button" onClick={handleFinish} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">{isLogoutFlow && <LogOut className="h-4 w-4" />}{isLogoutFlow ? t('signOut') : t('confirm')}</button> : isLogoutFlow && <button type="button" disabled={isProcessing} onClick={completeLogout} className="min-h-10 rounded-lg px-3 text-xs text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200">{tr('تسجيل خروج دون انصراف', 'Sign out without check-out')}</button>}</footer>
      </>}
    </motion.div>
  </motion.div>}</AnimatePresence>;
};
