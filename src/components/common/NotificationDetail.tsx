import React from 'react';
import { Bell, CalendarClock, Info } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';

interface NotificationDetailProps {
  notificationId?: string;
}

/** An exact, recipient-scoped view. Never substitutes an unrelated notification. */
export const NotificationDetail: React.FC<NotificationDetailProps> = ({ notificationId }) => {
  const { notifications } = useData();
  const { currentUser } = useAuth();
  const { isRtl } = useLanguage();
  const notification = notifications.find(
    (item) => item.id === notificationId && (item.userId === currentUser.id || item.userId === 'all')
  );
  const date = notification ? new Date(notification.createdAt) : undefined;
  const validDate = date && Number.isFinite(date.getTime());

  return (
    <section className="mx-auto w-full max-w-3xl space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      <header className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#2e6186]/10 text-[#2e6186] dark:bg-blue-900/40 dark:text-blue-200">
          <Bell size={21} aria-hidden="true" />
        </span>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          {isRtl ? 'تفاصيل الإشعار' : 'Notification details'}
        </h1>
      </header>
      {notification ? (
        <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="h-1 bg-[#2e6186]" />
          <div className="space-y-5 p-5 sm:p-7">
            <h2 className="break-words text-lg font-bold leading-8 text-slate-900 dark:text-white">
              {(isRtl ? notification.titleAr : notification.titleEn) || (isRtl ? 'إشعار' : 'Notification')}
            </h2>
            <p className="whitespace-pre-wrap break-words text-sm leading-8 text-slate-700 dark:text-slate-200">
              {(isRtl ? notification.messageAr : notification.messageEn) || (isRtl ? 'لا يحتوي هذا الإشعار على نص إضافي.' : 'This notification has no additional text.')}
            </p>
            {validDate && (
              <div className="flex items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <CalendarClock size={15} aria-hidden="true" />
                <time dateTime={date.toISOString()}>{date.toLocaleString(isRtl ? 'ar-EG' : 'en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Cairo' })}</time>
              </div>
            )}
          </div>
        </article>
      ) : (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-sm leading-7 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
          <Info className="mt-1 shrink-0 text-[#2e6186] dark:text-blue-200" size={20} aria-hidden="true" />
          <p>{isRtl ? 'هذا الإشعار غير متاح حاليًا أو ليس لديك صلاحية عرضه. سيظهر هنا إذا تم تحميله لحسابك.' : 'This notification is currently unavailable or you do not have permission to view it. It will appear here if loaded for your account.'}</p>
        </div>
      )}
    </section>
  );
};
