import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { companyDateTimeToEpoch } from '../../utils/companyDate';

export const DailyAttendanceCard: React.FC<{ onOpenCheckOutModal: () => void }> = ({ onOpenCheckOutModal }) => {
  const { todayAttendance: record, checkIn } = useData();
  const { isRtl } = useLanguage();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!record || record.checkOutTime) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [record?.id, record?.checkOutTime]);
  const elapsed = (() => {
    if (!record) return null;
    const start = record.checkInAt ? Date.parse(record.checkInAt) : companyDateTimeToEpoch(record.date, record.checkInTime);
    const end = record.checkOutAt ? Date.parse(record.checkOutAt) : record.checkOutTime ? companyDateTimeToEpoch(record.date, record.checkOutTime) : now;
    if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
    const total = Math.max(0, Math.floor((end - start) / 1000));
    return [Math.floor(total / 3600), Math.floor(total % 3600 / 60), total % 60].map((value) => String(value).padStart(2, '0')).join(':');
  })();
  return <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900 sm:p-6">
    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-700"><h2 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100"><Clock className="h-4 w-4 text-blue-600" />{isRtl ? 'حضوري وانصرافي' : 'My attendance'}</h2><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{!record ? (isRtl ? 'لم يبدأ اليوم' : 'Not started') : record.checkOutTime ? (isRtl ? 'انتهى اليوم' : 'Day completed') : (isRtl ? 'اليوم جارٍ' : 'Day in progress')}</span></div>
    <div className="grid grid-cols-2 gap-3 text-xs"><div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><span className="block text-slate-500">{isRtl ? 'وقت الحضور' : 'Check-in'}</span><b className="mt-1 block text-sm text-slate-900 dark:text-white" dir="ltr">{record?.checkInTime || '--:--'}</b></div><div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><span className="block text-slate-500">{isRtl ? 'وقت الانصراف' : 'Check-out'}</span><b className="mt-1 block text-sm text-slate-900 dark:text-white" dir="ltr">{record?.checkOutTime || '--:--'}</b></div></div>
    <div className="border-y border-slate-100 py-5 dark:border-slate-700"><p className="text-xs font-medium text-slate-500 dark:text-slate-400">{isRtl ? 'الوقت منذ تسجيل الحضور' : 'Time since check-in'}</p><p dir="ltr" className="mt-2 text-start font-mono text-4xl font-semibold tabular-nums tracking-tight text-slate-900 dark:text-white">{elapsed || '00:00:00'}</p></div>
    {!record ? <button type="button" disabled={pending} onClick={async () => { if (pending) return; setPending(true); setError(''); try { await checkIn(); } catch { setError(isRtl ? 'تعذر تسجيل الحضور. تحقق من الموقع والاتصال وحاول مرة أخرى.' : 'Could not check in. Check location and connection, then try again.'); } finally { setPending(false); } }} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-base font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"><Clock className="h-5 w-5" />{pending ? (isRtl ? 'جارٍ تسجيل الحضور…' : 'Checking in…') : (isRtl ? 'تسجيل الحضور وبدء اليوم' : 'Check in and start the day')}</button> : !record.checkOutTime ? <button type="button" onClick={onOpenCheckOutModal} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-700"><Clock className="h-4 w-4" />{isRtl ? 'تسجيل الانصراف وعرض الملخص' : 'Check out and view summary'}</button> : <p className="rounded-xl bg-emerald-50 p-3 text-center text-xs font-semibold text-emerald-800">{isRtl ? 'تم إنهاء ساعات العمل لليوم' : 'Today’s attendance is complete'}</p>}
    {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
  </section>;
};
