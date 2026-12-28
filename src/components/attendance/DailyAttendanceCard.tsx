import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, LogIn, LogOut } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { companyDateTimeToEpoch } from '../../utils/companyDate';

interface DailyAttendanceCardProps {
  onOpenCheckOutModal: () => void;
  /** The executive strip links to personal records independently of clocking in. */
  onOpenAttendance: () => void;
}

export const DailyAttendanceCard: React.FC<DailyAttendanceCardProps> = ({ onOpenCheckOutModal, onOpenAttendance }) => {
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
  const handleCheckIn = async () => {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await checkIn();
    } catch {
      setError(isRtl ? 'تعذر تسجيل الحضور. تحقق من الموقع والاتصال وحاول مرة أخرى.' : 'Could not check in. Check location and connection, then try again.');
    } finally {
      setPending(false);
    }
  };
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const completed = Boolean(record?.checkOutTime);
  const ActionIcon = record ? LogOut : LogIn;
  return (
    <section className="@container rounded-2xl border border-blue-800 bg-[#153752] text-white shadow-sm dark:border-blue-700 dark:bg-[#10314b]">
      <div className="flex flex-col gap-3 p-3 @[47rem]:flex-row @[47rem]:items-center @[47rem]:pe-5">
        <button type="button" onClick={onOpenAttendance} className="group grid min-w-0 flex-1 grid-cols-2 items-center gap-y-3 rounded-xl px-2 py-2 text-start hover:bg-white/5 focus-visible:bg-white/5 @[32rem]:grid-cols-[1.5fr_1.4fr_1fr_1fr] @[55rem]:px-4">
          <span>
            <span className="flex items-center gap-1.5 text-sm font-bold">
              {tr('حضوري وانصرافي', 'My attendance')}
              <ArrowRight size={15} className="text-blue-200 group-hover:text-white rtl:rotate-180" />
            </span>
            <span className="mt-1 flex items-center gap-2 text-xs text-blue-100">
              <span className={`size-2 rounded-full ${record && !completed ? 'bg-emerald-300' : 'bg-blue-300'}`} />
              {!record ? tr('لم يبدأ اليوم', 'Not started') : completed ? tr('انتهى اليوم', 'Day complete') : tr('اليوم جارٍ', 'In progress')}
            </span>
          </span>
          <span className="border-s border-white/20 text-center">
            <span className="block text-xs text-blue-100">{tr('الوقت المنقضي', 'Elapsed time')}</span>
            <b dir="ltr" className="block font-mono text-[clamp(1.3rem,5cqw,1.85rem)] font-semibold leading-tight tracking-tight tabular-nums">{elapsed || '00:00:00'}</b>
          </span>
          {[[tr('وقت الحضور', 'Check-in'), record?.checkInTime], [tr('وقت الانصراف', 'Check-out'), record?.checkOutTime]].map(([label, time]) => (
            <span key={label} className="border-white/20 text-center last:border-s @[32rem]:border-s">
              <span className="block text-xs text-blue-100">{label}</span>
              <b dir="ltr" className="mt-1 block font-mono text-base font-medium tabular-nums">{time || '--:--'}</b>
            </span>
          ))}
        </button>
        {completed ? (
          <p className="flex min-h-12 items-center justify-center gap-2 px-3 text-sm font-bold text-emerald-200"><CheckCircle2 size={18} />{tr('تم تسجيل الانصراف', 'Checked out')}</p>
        ) : (
          <button type="button" disabled={pending} onClick={record ? onOpenCheckOutModal : handleCheckIn}
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#eef8ff] px-5 text-sm font-bold text-[#153752] hover:bg-[#cce8f8] disabled:opacity-70">
            <ActionIcon size={18} className="rtl:-scale-x-100" />
            {record ? tr('تسجيل الانصراف', 'Check out') : pending ? tr('جارٍ التسجيل…', 'Checking in…') : tr('تسجيل الحضور وبدء اليوم', 'Check in and start the day')}
          </button>
        )}
      </div>
      {error && <p role="alert" className="px-5 pb-4 text-sm text-rose-100">{error}</p>}
    </section>
  );
};
