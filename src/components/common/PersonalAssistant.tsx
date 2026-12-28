import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CheckSquare, ChevronLeft, MessageCircle, Sparkles, Settings2, ChevronDown, Check, Coffee, Laptop, Smartphone, Hand, UserRound, WandSparkles, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { UserAvatar } from './UserAvatar';
import { CompanionCharacter, useCompanionSprite } from './CompanionCharacter';
import { companionKey, companionPoses, readCompanionSettings, cairoCompanionClock, shouldCheckIn } from '../../utils/personalCompanion';
import { isApprovedVacationOnDate } from '../../utils/leavePolicy';
import { isSystemAccount } from '../../utils/employeeEligibility';
import { newestFirst } from '../../utils/newestFirst';
import { notificationActionUrl } from '../../utils/notificationTarget';
import { isTaskArchived } from '../../utils/taskWorkflow';
import './personalCompanion.css';

const readLocal = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const writeLocal = (key: string, value: string) => { try { localStorage.setItem(key, value); return true; } catch { return false; } };

interface PersonalAssistantProps {
  onOpenNotification: (actionUrl?: string) => void;
  hidden?: boolean;
  dock?: HTMLElement | null;
}

/** A personal, in-app companion: it only uses the signed-in user's photo and notifications. */
const PersonalAssistantContent: React.FC<PersonalAssistantProps> = ({ onOpenNotification, hidden = false, dock }) => {
  const { currentUser, hasPermission } = useAuth();
  const { notifications, markNotificationRead, tasks, todayAttendance, leaveRequests } = useData();
  const { isRtl } = useLanguage();
  const sprite = useCompanionSprite(currentUser.id);
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [newNotice, setNewNotice] = useState(false);
  const [settings, setSettings] = useState(() => readCompanionSettings(readLocal(companionKey(currentUser.id, 'settings'))));
  const [checkInPrompt, setCheckInPrompt] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [draftDay] = useState(() => cairoCompanionClock(new Date()).date);
  const [draft, setDraft] = useState(() => readLocal(companionKey(currentUser.id, `draft:${draftDay}`)) || '');
  const [draftSaved, setDraftSaved] = useState<'saved' | 'failed' | ''>('');
  const lastPromptDay = useRef(readLocal(companionKey(currentUser.id, 'last-check-in')));
  const shell = useRef<HTMLElement>(null);
  useEffect(() => { writeLocal(companionKey(currentUser.id, 'settings'), JSON.stringify(settings)); }, [settings, currentUser.id]);
  useEffect(() => {
    const check = () => {
      const now = new Date();
      const day = cairoCompanionClock(now).date;
      const onLeave = leaveRequests.some(r => r.employeeId === currentUser.id && isApprovedVacationOnDate(r, day, true));
      const savedPromptDay = readLocal(companionKey(currentUser.id, 'last-check-in'));
      if (savedPromptDay) lastPromptDay.current = savedPromptDay;
      if (shouldCheckIn({ now, visible: document.visibilityState === 'visible' && !hidden, quiet: settings.quiet, exempt: isSystemAccount(currentUser), checkedIn: todayAttendance?.date === day && !!todayAttendance.checkInTime, checkedOut: !!todayAttendance?.checkOutTime, onLeave, lastDay: lastPromptDay.current })) {
        lastPromptDay.current = day;
        writeLocal(companionKey(currentUser.id, 'last-check-in'), day);
        setCheckInPrompt(true);
      }
    };
    check();
    const timer = window.setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [currentUser, hidden, settings.quiet, todayAttendance, leaveRequests]);
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => { if (event.target instanceof Node && !shell.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);
  const known = useRef<Set<string> | null>(null);
  const relevant = useMemo(() => notifications
    .filter((notification) => notification.userId === currentUser.id || notification.userId === 'all')
    .slice().sort(newestFirst), [notifications, currentUser.id]);
  const unread = relevant.filter((notification) => !notification.isRead);
  const activeTasks = useMemo(() => tasks.filter((task) => task.assigneeIds.includes(currentUser.id) && task.status !== 'completed' && !isTaskArchived(task)), [tasks, currentUser.id]);


  useEffect(() => { known.current = null; setOpen(false); setMinimized(false); setNewNotice(false); }, [currentUser.id]);
  useEffect(() => {
    const current = new Set(unread.map((notification) => notification.id));
    if (known.current && [...current].some((id) => !known.current!.has(id))) setNewNotice(true);
    known.current = current;
  }, [relevant]);
  useEffect(() => {
    if (!checkInPrompt) return;
    const timer = window.setTimeout(() => setCheckInPrompt(false), 25000);
    return () => window.clearTimeout(timer);
  }, [checkInPrompt]);
  useEffect(() => {
    if (!newNotice) return;
    const timer = window.setTimeout(() => setNewNotice(false), 8000);
    return () => window.clearTimeout(timer);
  }, [newNotice]);
  const closePanel = () => { setOpen(false); window.requestAnimationFrame(() => launcher.current?.focus()); };
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') closePanel(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) closeButton.current?.focus();
    else setSettingsOpen(false);
  }, [open]);

  if (hidden) return null;
  const name = isRtl ? currentUser.nameAr : currentUser.nameEn;
  const assistant = minimized ? <button ref={launcher} type="button" onClick={() => { setMinimized(false); setOpen(true); setNewNotice(false); setCheckInPrompt(false); }} className="personal-assistant fixed bottom-4 z-40 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 shadow-md dark:border-slate-700 dark:bg-slate-900 dark:text-blue-200" aria-label={isRtl ? 'فتح المساعد الشخصي' : 'Open personal assistant'}>{isRtl ? 'المساعد' : 'Assistant'}{unread.length ? ` (${unread.length})` : ''}</button> :
  <aside ref={shell} className="personal-assistant fixed bottom-4 z-40 flex flex-col items-start gap-3 sm:bottom-6" dir={isRtl ? 'rtl' : 'ltr'} aria-label={isRtl ? 'مساعدك الشخصي' : 'Personal assistant'}>
    {open && <section id="personal-assistant-panel" role="region" aria-label={isRtl ? 'رسائل مساعدك' : 'Your assistant messages'} className="assistant-panel w-[min(23rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_18px_60px_-20px_rgba(15,23,42,.35)] dark:border-slate-700 dark:bg-slate-900">
      <header className="gi-work-header">
        <div className="flex min-w-0 items-center gap-3"><UserAvatar src={currentUser.avatarUrl} name={name} size="md" rounded="full" /><div className="min-w-0"><h2 className="text-sm font-bold">{isRtl ? 'مساعد العمل' : 'Work assistant'}</h2><p className="mt-1 truncate text-xs opacity-75"><bdi>{name}</bdi></p></div></div>
        <div className="flex shrink-0 gap-1"><button type="button" className="gi-work-icon" aria-label={isRtl ? 'إعدادات المساعد' : 'Assistant settings'} aria-expanded={settingsOpen} aria-controls="companion-settings" onClick={() => setSettingsOpen(p => !p)}><Settings2 size={17} /></button><button ref={closeButton} type="button" className="gi-work-icon" onClick={closePanel} aria-label={isRtl ? 'إغلاق المساعد' : 'Close assistant'}><X size={18} /></button></div>
      </header>
      <div className="gi-work-content">
        {settingsOpen && <div id="companion-settings" className="gi-work-settings">
          <h3>{isRtl ? 'إعدادات المساعد' : 'Assistant settings'}</h3>
          <div className="gi-pose-grid" role="group" aria-label={isRtl ? 'اختيار الوضعية' : 'Choose pose'}>
            {companionPoses.map((pose, index) => { const Icon = [WandSparkles, UserRound, Hand, Laptop, Coffee, Smartphone][index]; const selected = (settings.pose || 'automatic') === pose; return <button key={pose} type="button" className="gi-pose-card" aria-pressed={selected} onClick={() => setSettings(p => ({...p, pose}))}>
              <span className="gi-pose-preview"><CompanionCharacter sprite={sprite} src={currentUser.avatarUrl} name={name} outfit={settings.outfit} pose={pose} />{!sprite.loaded && <Icon className="gi-pose-fallback-icon" size={16} />}</span>
              <span>{(isRtl ? ['تلقائي', 'وقوف', 'تحية', 'عمل', 'قهوة', 'هاتف'] : ['Auto', 'Standing', 'Wave', 'Working', 'Coffee', 'Phone'])[index]}</span>
              {selected && <span className="gi-pose-check"><Check size={11} /></span>}
            </button>; })}
          </div>
          <div className="gi-pose-outfit"><span>{isRtl ? 'مظهر الوقوف والتحية' : 'Standing & waving outfit'}</span><div role="group" aria-label={isRtl ? 'المظهر' : 'Outfit'}>{(['office', 'casual'] as const).map((outfit, i) => <button type="button" key={outfit} aria-pressed={settings.outfit === outfit} onClick={() => setSettings(p => ({...p, outfit}))}>{(isRtl ? ['رسمي', 'كاجوال'] : ['Office', 'Casual'])[i]}</button>)}</div></div>
          <label><span>{isRtl ? 'تذكير متابعة المهام' : 'Daily task reminder'}</span><input type="checkbox" checked={!settings.quiet} onChange={e => { setSettings(p => ({...p, quiet: !e.target.checked})); setCheckInPrompt(false); }} /></label>
        </div>}
        {!isSystemAccount(currentUser) && hasPermission('tasks', 'view') && <button type="button" onClick={() => { setOpen(false); onOpenNotification('tasks_my'); }} className="mb-4 flex w-full items-center gap-3 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-start transition hover:border-blue-300 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-blue-900 dark:bg-blue-950/40">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-blue-700 shadow-sm dark:bg-slate-800 dark:text-blue-300"><CheckSquare className="h-4 w-4" /></span><span className="min-w-0 flex-1"><span className="block text-xs font-bold text-slate-900 dark:text-white">{isRtl ? 'متابعة المهام' : 'Task overview'}</span><span className="mt-1 block text-[11px] text-slate-600 dark:text-slate-300">{activeTasks.length ? (isRtl ? `لديك ${activeTasks.length} مهمة غير مكتملة` : `${activeTasks.length} unfinished task${activeTasks.length === 1 ? '' : 's'}`) : (isRtl ? 'لا توجد مهام غير مكتملة' : 'No unfinished tasks')}</span></span><ChevronLeft className={`h-4 w-4 text-blue-500 ${isRtl ? '' : 'rotate-180'}`} />
        </button>}
        <div className="flex items-center justify-between gap-2"><p className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100"><Bell className="h-4 w-4 text-blue-600" />{isRtl ? 'آخر إشعاراتك' : 'Your latest notifications'}</p>{unread.length > 0 && <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-200">{unread.length} {isRtl ? 'جديد' : 'new'}</span>}</div>
        {relevant.length ? <div className="mt-3 space-y-2">{relevant.slice(0, 3).map((notification) => <button key={notification.id} type="button" dir="rtl" lang="ar" onClick={() => { if (!notification.isRead && notification.userId !== 'all') markNotificationRead(notification.id); setNewNotice(false); setOpen(false); onOpenNotification(notificationActionUrl(notification)); }} className="group w-full rounded-xl border border-slate-100 bg-slate-50 p-3 text-start transition hover:border-blue-200 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"><span className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-slate-800 dark:text-slate-100">{notification.titleAr || 'إشعار جديد'}</span>{notification.actionUrl && <ChevronLeft className={`h-3.5 w-3.5 shrink-0 text-slate-400 ${isRtl ? '' : 'rotate-180'}`} />}</span><span className="mt-1 line-clamp-2 block text-xs leading-5 text-slate-600 dark:text-slate-300">{notification.messageAr || 'لديك تحديث جديد. اضغط لعرض التفاصيل.'}</span><span className="mt-1.5 block text-[10px] text-slate-400">{new Date(notification.createdAt).toLocaleString(isRtl ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' })}</span></button>)}</div> : <p className="mt-3 rounded-xl bg-slate-50 p-4 text-xs leading-5 text-slate-500 dark:bg-slate-800 dark:text-slate-300">{isRtl ? 'لا توجد تحديثات جديدة حاليًا.' : 'No new updates at this time.'}</p>}
        <details className="gi-work-notes"><summary>{isRtl ? 'ملاحظاتي' : 'My notes'}<ChevronDown size={15} /></summary>
          <div className="pt-3"><label htmlFor="companion-private-draft" className="block text-xs text-slate-600 dark:text-slate-300">{isRtl ? 'ملاحظة خاصة على هذا الجهاز' : 'A private note on this device'} <bdi>({draftDay})</bdi></label>
          <textarea id="companion-private-draft" maxLength={1000} rows={3} value={draft} onChange={e => { setDraft(e.target.value); setDraftSaved(''); }} className="gi-companion-draft mt-2 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-800 dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
          <button type="button" className="gi-work-save" onClick={() => setDraftSaved(writeLocal(companionKey(currentUser.id, `draft:${draftDay}`), draft) ? 'saved' : 'failed')}>{isRtl ? 'حفظ الملاحظة' : 'Save note'}</button>
          {draftSaved && <p role="status" className="mt-2 text-xs">{draftSaved === 'saved' ? (isRtl ? 'تم حفظ الملاحظة على الجهاز' : 'Saved on this device') : (isRtl ? 'تعذر الحفظ؛ احتفظ بالنص أو انسخه' : 'Could not save; keep this open or copy the text')}</p>}</div>
        </details>
        <button type="button" onClick={() => { setOpen(false); setMinimized(true); window.requestAnimationFrame(() => launcher.current?.focus()); }} className="mt-3 rounded-md text-xs font-semibold text-slate-500 hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-slate-300">{isRtl ? 'تصغير المساعد' : 'Minimize assistant'}</button>
      </div>
    </section>}
    {((newNotice && !settings.quiet) || checkInPrompt) && !open && <div className="flex max-w-[min(18rem,calc(100vw-2rem))] items-start gap-1"><button type="button" onClick={() => { setOpen(true); setNewNotice(false); setCheckInPrompt(false); }} role="status" className="assistant-bubble max-w-[15rem] rounded-xl border border-blue-100 bg-white px-3 py-2 text-start text-xs font-semibold text-slate-700 shadow-lg dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">{newNotice ? (isRtl ? 'إشعار جديد — عرض التفاصيل' : 'New notification — view details') : (isRtl ? 'متابعة مهام اليوم' : 'Review today’s tasks')}</button><button type="button" onClick={() => { setCheckInPrompt(false); setNewNotice(false); }} aria-label={isRtl ? 'إخفاء الرسالة' : 'Dismiss message'} className="rounded-lg bg-white p-2 text-slate-600 shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:bg-slate-800 dark:text-slate-200"><X className="h-3 w-3" /></button></div>}
    <button ref={launcher} type="button" onClick={() => { setOpen((previous) => !previous); setNewNotice(false); setCheckInPrompt(false); }} aria-expanded={open} aria-controls="personal-assistant-panel" aria-label={open ? (isRtl ? 'إغلاق المساعد' : 'Close assistant') : (isRtl ? 'فتح مساعدك الشخصي' : 'Open your personal assistant')} className={`gi-companion-launcher assistant-launcher ${newNotice ? 'has-update' : ''} relative flex h-16 w-16 items-center justify-center rounded-full bg-white p-1 shadow-[0_8px_28px_-6px_rgba(15,46,93,.45)] ring-2 ring-blue-500/25 transition hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 dark:bg-slate-800`}>
      <CompanionCharacter sprite={sprite} pose={settings.pose} src={currentUser.avatarUrl} name={name} outfit={settings.outfit} wave={newNotice || open || checkInPrompt} />
      <span className="absolute -bottom-0.5 -right-0.5 grid h-6 w-6 place-items-center rounded-full border-2 border-white bg-blue-600 text-white dark:border-slate-800">{newNotice ? <Sparkles className="h-3 w-3" /> : <MessageCircle className="h-3 w-3" />}</span>
      {unread.length > 0 && <span className="absolute -top-1 -left-1 grid min-h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-rose-600 px-1 text-[10px] font-bold text-white dark:border-slate-800">{unread.length > 99 ? '99+' : unread.length}</span>}
    </button>
  </aside>;
  return dock ? createPortal(assistant, dock) : assistant;
};

// Remount every account-scoped state on account switches.
export const PersonalAssistant: React.FC<PersonalAssistantProps> = props => {
  const { currentUser } = useAuth();
  return <PersonalAssistantContent key={currentUser.id} {...props} />;
};
