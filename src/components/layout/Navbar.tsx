import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  Bell,
  Globe,
  LogOut,
  MapPin,
  Clock,
  CheckCircle2,
  ChevronDown,
  UserCheck,
  Building2,
  AlertCircle,
  Menu,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  BellRing,
  RefreshCw,
  Camera,
  LoaderCircle,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { CompanyLogo } from '../common/CompanyLogo';
import { UserAvatar } from '../common/UserAvatar';
import { enablePushNotifications, getPushPermission, isPushSupported, isDevicePushEnabled } from '../../lib/pushNotifications';
import { ChangePasswordModal } from '../auth/ChangePasswordModal';
import { companyDateTimeToEpoch } from '../../utils/companyDate';

interface NavbarProps {
  onToggleSidebar?: () => void;
  onOpenCheckOutModal?: () => void;
  onNotificationAction?: (actionUrl?: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onToggleSidebar, onOpenCheckOutModal, onNotificationAction }) => {
  const { currentUser, users, logout, uploadAvatar, isPasswordRecovery, finishPasswordRecovery, isFullAccessUser } = useAuth();
  const { todayAttendance, checkIn, notifications, markNotificationRead, markAllNotificationsRead, refreshCompanyData, isSyncing, lastSyncedAt, geofenceZones, saveError, exportUnsavedAndReload } = useData();
  const { language, setLanguage, t, isRtl } = useLanguage();
  const { isDark, toggleTheme } = useTheme();

  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [showSwitchMenu, setShowSwitchMenu] = useState(false);
  const [notificationSoundEnabled, setNotificationSoundEnabled] = useState(() => localStorage.getItem('geo_notification_sound') !== 'off');
  const [pushPermission, setPushPermission] = useState(getPushPermission);
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [devicePushEnabled, setDevicePushEnabled] = useState<boolean | null>(null);
  const [enablingPush, setEnablingPush] = useState(false);
  const enablingPushLock = useRef(false);
  useEffect(() => {
    if (!showNotifMenu) return;
    let active = true;
    setDevicePushEnabled(null);
    void isDevicePushEnabled(currentUser.id).then((enabled) => { if (active) setDevicePushEnabled(enabled); }).catch(() => { if (active) setDevicePushEnabled(false); });
    return () => { active = false; };
  }, [showNotifMenu, currentUser.id]);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkInError, setCheckInError] = useState('');
  const [avatarNotice, setAvatarNotice] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const knownUnreadIds = useRef<Set<string> | null>(null);
  const notificationAudioContext = useRef<AudioContext | null>(null);
  const notificationAudioUnlocked = useRef(false);

  const handleAvatarSelection = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || isUploadingAvatar) return;
    setIsUploadingAvatar(true);
    setAvatarNotice(null);
    const result = await uploadAvatar(file);
    setIsUploadingAvatar(false);
    setAvatarNotice(result.ok
      ? (isRtl ? 'تم تحديث الصورة الشخصية.' : 'Profile photo updated.')
      : (result.message || (isRtl ? 'تعذر تحديث الصورة.' : 'Could not update photo.')));
    window.setTimeout(() => setAvatarNotice(null), 3500);
  };

  useEffect(() => {
    if (isPasswordRecovery) setShowPasswordModal(true);
  }, [isPasswordRecovery]);

  // Notifications are private to the intended recipient (or company-wide).
  const visibleNotifications = notifications
    .filter((n) => n.userId === currentUser.id || n.userId === 'all')
    .sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt));
  const unreadNotifs = visibleNotifications.filter((n) => !n.isRead);

  const getNotificationAudioContext = () => {
    if (!notificationAudioContext.current) {
      notificationAudioContext.current = new AudioContext();
    }
    return notificationAudioContext.current;
  };

  // Chrome/Edge intentionally block audio created outside a user gesture.
  // Unlock it once when the employee first touches the application so every
  // later workflow alert can sound even while the notification menu is shut.
  const unlockNotificationAudio = async () => {
    try {
      const context = getNotificationAudioContext();
      if (context.state === 'suspended') await context.resume();
      notificationAudioUnlocked.current = context.state === 'running';
    } catch {
      notificationAudioUnlocked.current = false;
    }
  };

  useEffect(() => {
    const unlock = () => { void unlockNotificationAudio(); };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const playNotificationTone = () => {
    try {
      if (!notificationAudioUnlocked.current) return;
      const context = getNotificationAudioContext();
      if (context.state !== 'running') return;
      const now = context.currentTime;
      [880, 1174].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, now + index * 0.12);
        gain.gain.setValueAtTime(0.0001, now + index * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.075, now + index * 0.12 + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.12 + 0.35);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(now + index * 0.12);
        oscillator.stop(now + index * 0.12 + 0.37);
      });
    } catch {
      // Browsers may defer audio until an interaction; notifications still work normally.
    }
  };

  const toggleNotificationSound = () => {
    const nextValue = !notificationSoundEnabled;
    setNotificationSoundEnabled(nextValue);
    localStorage.setItem('geo_notification_sound', nextValue ? 'on' : 'off');
    if (nextValue) void unlockNotificationAudio().then(playNotificationTone);
  };

  const enableDeviceNotifications = async () => {
    if (enablingPushLock.current) return;
    enablingPushLock.current = true;
    setEnablingPush(true);
    try {
    const result = await enablePushNotifications(currentUser.id);
    setPushPermission(getPushPermission());
    setDevicePushEnabled(result.ok);
    setPushStatus(result.ok ? (isRtl ? 'تم تفعيل إشعارات هذا الجهاز.' : result.message) : (isRtl ? (result.message.includes('not configured') ? 'خدمة إشعارات الجهاز تحتاج إعدادًا من الإدارة.' : 'تعذر التفعيل. راجع إذن الإشعارات والاتصال ثم أعد المحاولة.') : result.message));
    } finally { enablingPushLock.current = false; setEnablingPush(false); }
  };

  const syncNow = async () => {
    const result = await refreshCompanyData();
    setSyncStatus(result.ok
      ? (isRtl ? 'تم تحديث البيانات الآن' : 'Data is up to date')
      : (isRtl ? `تعذر التحديث: ${result.message || 'حاول مرة أخرى'}` : `Sync failed: ${result.message || 'Please try again'}`));
    window.setTimeout(() => setSyncStatus(null), 3200);
  };

  useEffect(() => {
    const currentUnreadIds = new Set(unreadNotifs.map((notification) => notification.id));
    const previousUnreadIds = knownUnreadIds.current;
    if (previousUnreadIds) {
      const hasNewNotification = [...currentUnreadIds].some((id) => !previousUnreadIds.has(id));
      if (hasNewNotification && notificationSoundEnabled) playNotificationTone();
    }
    knownUnreadIds.current = currentUnreadIds;
  }, [notificationSoundEnabled, unreadNotifs]);

  const isCheckedIn = !!todayAttendance;
  const isCheckedOut = !!todayAttendance?.checkOutTime;
  const tracksAttendance = currentUser.roleId !== 'co_founder' && !['m.badawy@geoinformatics.com', 'platform.admin@geoinformatics.invalid'].includes(currentUser.email.toLowerCase());
  const canViewGeofenceTelemetry = isFullAccessUser;
  const [timerNow, setTimerNow] = useState(() => Date.now());

  // The start time lives in the attendance record (and therefore in local
  // storage). Rebuilding the elapsed time from that timestamp means closing
  // the browser, a power cut, or a refresh never pauses the work clock.
  useEffect(() => {
    if (!isCheckedIn || isCheckedOut) return undefined;
    setTimerNow(Date.now());
    const interval = window.setInterval(() => setTimerNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [isCheckedIn, isCheckedOut, todayAttendance?.checkInTime, todayAttendance?.date]);

  const elapsedWorkTime = useMemo(() => {
    if (!todayAttendance || isCheckedOut) return null;
    const startedAt = todayAttendance.checkInAt ? Date.parse(todayAttendance.checkInAt) : companyDateTimeToEpoch(todayAttendance.date, todayAttendance.checkInTime);
    if (!Number.isFinite(startedAt)) return null;
    const elapsedSeconds = Math.max(0, Math.floor((timerNow - startedAt) / 1000));
    const hours = Math.floor(elapsedSeconds / 3600);
    const minutes = Math.floor((elapsedSeconds % 3600) / 60);
    const seconds = elapsedSeconds % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }, [todayAttendance, isCheckedOut, timerNow]);

  const toggleLanguage = () => {
    setLanguage(language === 'en' ? 'ar' : 'en');
  };

  return (
    <header className="platform-topbar sticky top-0 z-40 bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 px-3 sm:px-6 py-2 transition-colors">
      <div className="flex min-w-0 items-center justify-between gap-1.5 sm:gap-4">
        {/* Left: Mobile Toggle & Brand */}
        <div className="flex shrink-0 items-center gap-3">
          <button
            onClick={onToggleSidebar}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 lg:hidden"
            aria-label="Toggle Navigation"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="hidden whitespace-nowrap sm:block"><CompanyLogo size="md" showText={true} /></div>
          <div className="sm:hidden"><CompanyLogo size="sm" showText={false} /></div>
        </div>

        {/* Center: Live Attendance Chip & Quick Actions */}
        <div className="hidden md:flex items-center gap-2">
          {tracksAttendance && (isCheckedIn && !isCheckedOut ? (
            <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs shadow-2xs">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span className="font-medium">
                {t('checkedInAt')} {todayAttendance.checkInTime}
              </span>
              <span className="font-mono font-bold tabular-nums text-emerald-900" title={isRtl ? 'مدة العمل المستمرة' : 'Live work duration'}>
                {elapsedWorkTime}
              </span>
              <span className="text-emerald-400">|</span>
              <button
                onClick={onOpenCheckOutModal}
                className="font-bold text-emerald-700 hover:text-emerald-900 underline underline-offset-2 transition"
              >
                {t('checkOut')}
              </button>
            </div>
          ) : isCheckedOut ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-xs">
              <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
              <span>{t('checkedOutAt')} {todayAttendance.checkOutTime}</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1"><button
              disabled={checkingIn}
              onClick={async () => { setCheckingIn(true); setCheckInError(''); try { await checkIn(); } catch { setCheckInError(isRtl ? 'تعذر تسجيل الحضور. تحقق من الموقع والاتصال.' : 'Check-in failed. Check location and connection.'); } finally { setCheckingIn(false); } }}
              className="flex min-h-10 items-center gap-2 px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition disabled:opacity-60"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{checkingIn ? (isRtl ? 'جارٍ التسجيل…' : 'Checking in…') : t('checkIn')}</span>
            </button>{checkInError && <span role="alert" className="text-xs text-rose-700">{checkInError}</span>}</div>
          ))}

          {/* Office Geofence Status Pill */}
          {canViewGeofenceTelemetry && <div className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium border border-slate-200 lg:flex">
            <MapPin className="w-3 h-3 text-blue-600" />
            <span>{isRtl ? `نطاق ${geofenceZones.find(zone => zone.isPrimary && zone.isActive)?.radiusMeters ?? 300}م نشط` : `${geofenceZones.find(zone => zone.isPrimary && zone.isActive)?.radiusMeters ?? 300}m Geofence Active`}</span>
          </div>}
        </div>

        {/* Right: personal controls only. Account switching is deliberately disabled. */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2.5">
          {/* Quick Demo Role Switcher Dropdown */}
          {false && <div className="relative hidden md:block">
            <button
              onClick={() => setShowSwitchMenu(!showSwitchMenu)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 transition"
              title="Switch user to test any of the 16 roles"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{t('quickDemoSwitch')}</span>
              <span className="font-bold">{isRtl ? currentUser.nameAr.split(' ').slice(0, 2).join(' ') : currentUser.nameEn.split(' ')[0]}</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>

            {showSwitchMenu && (
              <div
                className={`absolute ${
                  isRtl ? 'left-0' : 'right-0'
                } mt-2 w-72 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 py-2 z-50 max-h-96 overflow-y-auto animate-in fade-in`}
              >
                <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    {isRtl ? 'اختر مستخدم للتجربة (16 موظفاً):' : 'Select Team Member to Demo:'}
                  </p>
                </div>
                <div className="divide-y divide-slate-50 dark:divide-slate-800">
                  {users.map((u) => (
                    <button
                      key={u.id}
                      onClick={() => {
                        void u;
                        setShowSwitchMenu(false);
                      }}
                      className={`w-full px-3 py-2 text-start flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition text-xs ${
                        u.id === currentUser.id ? 'bg-blue-50/70 dark:bg-blue-950/60 font-semibold text-blue-900 dark:text-blue-300' : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <UserAvatar
                        src={u.avatarUrl}
                        name={isRtl ? u.nameAr : u.nameEn}
                        size="sm"
                        rounded="full"
                      />
                      <div className="truncate flex-1">
                        <div className="truncate font-medium">{isRtl ? u.nameAr : u.nameEn}</div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-400 truncate">{isRtl ? u.jobTitleAr : u.jobTitleEn}</div>
                      </div>
                      {u.id === currentUser.id && (
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400"></span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>}

          {/* Theme Toggle Button */}
          <button
            onClick={toggleTheme}
            className="grid h-10 w-10 place-items-center rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition focus:outline-none focus:ring-2 focus:ring-blue-500"
            title={isDark ? (isRtl ? 'التبديل إلى الوضع الفاتح' : 'Switch to Light Mode') : (isRtl ? 'التبديل إلى الوضع الداكن' : 'Switch to Dark Mode')}
            aria-label="Toggle Theme"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-600 dark:text-slate-300" />
            )}
          </button>

          {/* Language Switcher */}
          <button
            onClick={toggleLanguage}
            className="flex h-10 w-10 items-center justify-center gap-1 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition focus:outline-none focus:ring-2 focus:ring-blue-500 sm:h-auto sm:w-auto sm:px-2.5 sm:py-1.5"
            title="Switch Language (English / العربية)"
          >
            <Globe className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span className="hidden font-semibold sm:inline">{language === 'en' ? 'العربية' : 'English'}</span>
          </button>

          {/* Notifications Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                void unlockNotificationAudio();
                setShowNotifMenu(!showNotifMenu);
              }}
              className="relative grid h-10 w-10 place-items-center rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition focus:outline-none focus:ring-2 focus:ring-blue-500"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifs.length > 0 && (
                <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[9px] font-bold text-white shadow-xs">
                  {unreadNotifs.length}
                </span>
              )}
            </button>

            {showNotifMenu && (
              <div
                className={`fixed inset-x-3 top-16 max-h-[calc(100dvh-5rem)] overflow-hidden bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 py-3 z-50 animate-in fade-in sm:absolute sm:inset-x-auto sm:top-full sm:mt-2 sm:max-h-[min(32rem,calc(100dvh-5rem))] sm:w-96 ${isRtl ? 'sm:left-0' : 'sm:right-0'}`}
              >
                <div className="px-4 pb-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">{t('navNotifications')}</h4>
                    {unreadNotifs.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-bold text-[10px]">
                        {unreadNotifs.length} {isRtl ? 'جديد' : 'new'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {isPushSupported() && !devicePushEnabled && (
                      <button
                        type="button"
                        onClick={() => { void enableDeviceNotifications(); }}
                        disabled={enablingPush}
                        className="grid h-7 w-7 place-items-center rounded-lg text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-300 transition"
                        title={isRtl ? 'تفعيل إشعارات الجهاز' : 'Enable device notifications'}
                        aria-label="Enable device notifications"
                      >
                        <BellRing className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={toggleNotificationSound}
                      className="grid h-7 w-7 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-300 transition"
                      title={notificationSoundEnabled ? (isRtl ? 'إيقاف صوت الإشعارات' : 'Turn notification sound off') : (isRtl ? 'تشغيل صوت الإشعارات' : 'Turn notification sound on')}
                      aria-label="Toggle notification sound"
                    >
                      {notificationSoundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                    </button>
                    {unreadNotifs.length > 0 && (
                      <button
                        onClick={markAllNotificationsRead}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
                      >
                        {t('markAllRead')}
                      </button>
                    )}
                  </div>
                </div>

                <div className="mx-4 my-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800"><p className="text-xs font-bold text-slate-900 dark:text-white">{isRtl ? 'إشعارات الموبايل والكمبيوتر' : 'Phone & desktop notifications'}</p><p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">{devicePushEnabled ? (isRtl ? 'مفعّلة على هذا الجهاز' : 'Enabled on this device') : !isPushSupported() ? (isRtl ? 'إشعارات الجهاز غير مدعومة في هذا المتصفح.' : 'Device notifications are unavailable in this browser.') : pushPermission === 'denied' ? (isRtl ? 'اسمح بالإشعارات من إعدادات الموقع في المتصفح، ثم أعد التفعيل.' : 'Allow notifications in browser site settings, then enable again.') : (isRtl ? 'فعّل الإشعارات مرة واحدة لكل جهاز.' : 'Enable notifications once on each device.')}</p>{isPushSupported() && <button type="button" disabled={enablingPush} onClick={() => void enableDeviceNotifications()} className="mt-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50">{enablingPush ? (isRtl ? 'جارٍ التفعيل…' : 'Enabling…') : devicePushEnabled ? (isRtl ? 'تحديث ربط الجهاز' : 'Refresh device registration') : (isRtl ? 'تفعيل إشعارات الجهاز' : 'Enable device notifications')}</button>}</div>
                {pushStatus && <p role="status" className="mx-4 mt-2 rounded-lg bg-blue-50 px-2.5 py-2 text-[11px] font-medium text-blue-800 dark:bg-blue-950/40 dark:text-blue-200">{pushStatus}</p>}

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleNotifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400 dark:text-slate-400">
                      {t('noNotifications')}
                    </div>
                  ) : (
                    visibleNotifications.map((notif) => (
                      <div
                        key={notif.id}
                        onClick={() => {
                          markNotificationRead(notif.id);
                          setShowNotifMenu(false);
                          onNotificationAction?.(notif.actionUrl || `${notif.type}:`);
                        }}
                        className={`p-3.5 text-xs hover:bg-blue-50 dark:hover:bg-slate-800/80 transition cursor-pointer flex gap-3 ${
                          !notif.isRead ? 'bg-blue-50/40 dark:bg-blue-950/30' : ''
                        }`}
                      >
                        <div
                          className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                            !notif.isRead ? 'bg-blue-600 dark:bg-blue-400' : 'bg-transparent'
                          }`}
                        />
                        <div className="space-y-1 flex-1">
                          <p className="font-bold text-slate-900 dark:text-slate-100">
                            {isRtl ? notif.titleAr : notif.titleEn}
                          </p>
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                            {isRtl ? notif.messageAr : notif.messageEn}
                          </p>
                          <span className="text-[10px] text-slate-400 dark:text-slate-400 block">
                            {new Date(notif.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => { void syncNow(); }}
              disabled={isSyncing}
              className="grid h-10 w-10 place-items-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-blue-700 disabled:cursor-wait disabled:opacity-60 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
              title={isRtl ? 'تحديث البيانات الآن' : 'Sync latest data'}
              aria-label={isRtl ? 'تحديث البيانات الآن' : 'Sync latest data'}
            >
              <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''} ${saveError ? 'text-rose-600 dark:text-rose-300' : ''}`} />
            </button>
            {saveError && <div role="alert" className={`absolute top-12 z-[61] w-64 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs leading-6 text-rose-900 shadow-lg dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100 ${isRtl ? 'left-0 text-right' : 'right-0 text-left'}`}><strong>{isRtl ? 'تغييرات لم تُحفظ بعد' : 'Unsaved changes'}</strong><p>{isRtl ? 'احتفظ بالصفحة مفتوحة واضغط إعادة المحاولة لحفظ التعديلات.' : 'Keep this page open and retry saving your changes.'}</p><button type="button" onClick={() => void syncNow()} disabled={isSyncing} className="mt-2 rounded-lg bg-rose-700 px-3 py-1 font-bold text-white disabled:opacity-50">{isRtl ? 'إعادة المحاولة' : 'Retry'}</button><button type="button" onClick={() => void exportUnsavedAndReload()} className="mt-2 block underline underline-offset-4">{isRtl ? 'تنزيل التعديلات وتحميل النسخة المحفوظة' : 'Download drafts and reload saved version'}</button></div>}
            {!saveError && syncStatus && <div className={`absolute top-12 z-[60] w-56 rounded-xl border px-3 py-2 text-[11px] font-medium shadow-lg ${isRtl ? 'left-0 text-right' : 'right-0 text-left'} ${syncStatus.startsWith('Sync failed') || syncStatus.startsWith('تعذر') ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>{syncStatus}{lastSyncedAt && !isSyncing && <span className="mt-0.5 block text-[10px] opacity-70">{new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}</div>}
          </div>

          {/* User Profile Pill & Signout */}
          <div className="relative">
            <button
              onClick={() => setShowUserMenu(!showUserMenu)}
              className="flex h-10 items-center gap-2 p-1 pl-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <UserAvatar
                src={currentUser.avatarUrl}
                name={isRtl ? currentUser.nameAr : currentUser.nameEn}
                alt=""
                size="sm"
                rounded="full"
              />
              <span className="hidden md:block text-xs font-semibold text-slate-800 dark:text-slate-200 pr-1">
                {isRtl ? currentUser.nameAr : currentUser.nameEn}
              </span>
              <ChevronDown className="w-3 h-3 text-slate-400 mr-1" />
            </button>

            {showUserMenu && (
              <div
                className={`fixed inset-x-3 top-16 max-h-[calc(100dvh-5rem)] overflow-y-auto sm:absolute sm:inset-x-auto sm:top-full sm:mt-2 sm:w-64 ${
                  isRtl ? 'sm:left-0' : 'sm:right-0'
                } bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 py-2 z-50 animate-in fade-in`}
              >
                <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <div className="relative shrink-0">
                      <UserAvatar src={currentUser.avatarUrl} name={isRtl ? currentUser.nameAr : currentUser.nameEn} size="md" rounded="full" />
                      <button type="button" onClick={() => avatarInputRef.current?.click()} disabled={isUploadingAvatar} className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full border-2 border-white bg-blue-600 text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60 dark:border-slate-900" title={isRtl ? 'تغيير الصورة الشخصية' : 'Change profile photo'}>
                        {isUploadingAvatar ? <LoaderCircle className="h-3 w-3 animate-spin" /> : <Camera className="h-3 w-3" />}
                      </button>
                      <input ref={avatarInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { void handleAvatarSelection(event); }} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-slate-100 text-xs truncate">{isRtl ? currentUser.nameAr : currentUser.nameEn}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{currentUser.email}</p>
                      <span className="inline-block mt-1.5 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-semibold">{isRtl ? currentUser.jobTitleAr : currentUser.jobTitleEn}</span>
                    </div>
                  </div>
                </div>

                <div className="p-1">
                  <button type="button" onClick={() => avatarInputRef.current?.click()} disabled={isUploadingAvatar} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:text-slate-200 dark:hover:bg-slate-800">
                    {isUploadingAvatar ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />} {isRtl ? 'تغيير صورتي الشخصية' : 'Change my profile photo'}
                  </button>
                  <button type="button" onClick={() => { setShowUserMenu(false); setShowPasswordModal(true); }} className="w-full rounded-lg px-3 py-2 text-start text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800">
                    {isRtl ? 'تغيير كلمة المرور' : 'Change password'}
                  </button>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      logout();
                    }}
                    className="w-full px-3 py-2 text-start rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-2 transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('signOut')}</span>
                  </button>
                </div>
                {avatarNotice && <p role="status" className="mx-3 mb-2 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">{avatarNotice}</p>}
              </div>
            )}
          </div>
        </div>
      </div>
      {showPasswordModal && <ChangePasswordModal recovery={isPasswordRecovery} onClose={() => { setShowPasswordModal(false); finishPasswordRecovery(); }} />}
    </header>
  );
};
