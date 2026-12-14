import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CheckSquare, ChevronLeft, MessageCircle, Sparkles, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { UserAvatar } from './UserAvatar';

interface PersonalAssistantProps {
  onOpenNotification: (actionUrl?: string) => void;
  hidden?: boolean;
}

/** A personal, in-app companion: it only uses the signed-in user's photo and notifications. */
export const PersonalAssistant: React.FC<PersonalAssistantProps> = ({ onOpenNotification, hidden = false }) => {
  const { currentUser, hasPermission } = useAuth();
  const { notifications, markNotificationRead, tasks } = useData();
  const { isRtl } = useLanguage();
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [newNotice, setNewNotice] = useState(false);
  const known = useRef<Set<string> | null>(null);
  const relevant = useMemo(() => notifications
    .filter((notification) => notification.userId === currentUser.id || notification.userId === 'all')
    .slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)), [notifications, currentUser.id]);
  const unread = relevant.filter((notification) => !notification.isRead);
  const activeTasks = useMemo(() => tasks.filter((task) => task.assigneeIds.includes(currentUser.id) && !['completed', 'cancelled'].includes(task.status)), [tasks, currentUser.id]);
  const firstName = (isRtl ? currentUser.nameAr : currentUser.nameEn).replace(/^(?:Eng\.|Dr\.|Mr[./]?|م\.|د\.)\s*/i, '').trim().split(/\s+/)[0];

  useEffect(() => { known.current = null; setOpen(false); setMinimized(false); setNewNotice(false); }, [currentUser.id]);
  useEffect(() => {
    const current = new Set(unread.map((notification) => notification.id));
    if (known.current && [...current].some((id) => !known.current!.has(id))) setNewNotice(true);
    known.current = current;
  }, [relevant]);
  useEffect(() => {
    if (!newNotice) return;
    const timer = window.setTimeout(() => setNewNotice(false), 8000);
    return () => window.clearTimeout(timer);
  }, [newNotice]);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (hidden) return null;
  const name = isRtl ? currentUser.nameAr : currentUser.nameEn;
  if (minimized) return <button type="button" onClick={() => { setMinimized(false); setOpen(true); setNewNotice(false); }} className="personal-assistant fixed bottom-4 left-4 z-40 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 shadow-md dark:border-slate-700 dark:bg-slate-900 dark:text-blue-200" aria-label={isRtl ? 'فتح المساعد الشخصي' : 'Open personal assistant'}>{isRtl ? 'المساعد' : 'Assistant'}{unread.length ? ` (${unread.length})` : ''}</button>;
  return <aside className="personal-assistant fixed bottom-4 left-4 z-40 flex flex-col items-start gap-3 sm:bottom-6 sm:left-6" dir={isRtl ? 'rtl' : 'ltr'} aria-label={isRtl ? 'مساعدك الشخصي' : 'Personal assistant'}>
    {open && <section id="personal-assistant-panel" role="region" aria-label={isRtl ? 'رسائل مساعدك' : 'Your assistant messages'} className="assistant-panel w-[min(23rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_18px_60px_-20px_rgba(15,23,42,.35)] dark:border-slate-700 dark:bg-slate-900">
      <div className="assistant-header relative flex items-start justify-between gap-3 overflow-hidden bg-[#102748] p-4 text-white">
        <div className="relative flex items-center gap-3"><UserAvatar src={currentUser.avatarUrl} name={name} size="lg" rounded="full" className="ring-2 ring-white/30" /><div><p className="text-[11px] font-semibold text-cyan-200">{isRtl ? 'مساعدك الشخصي' : 'YOUR ASSISTANT'}</p><h2 className="mt-1 text-sm font-bold">{isRtl ? `أهلًا، ${name}` : `Hello, ${name}`}</h2><p className="mt-1 text-[11px] text-slate-300">{isRtl ? 'كل جديد يخص يومك في مكان واحد' : 'Your work updates, in one place'}</p></div></div>
        <button type="button" onClick={() => setOpen(false)} aria-label={isRtl ? 'إغلاق المساعد' : 'Close assistant'} className="rounded-lg p-2 text-slate-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"><X className="h-4 w-4" /></button>
      </div>
      <div className="max-h-[min(24rem,48dvh)] overflow-y-auto p-4">
        {hasPermission('tasks', 'view') && <button type="button" onClick={() => { setOpen(false); onOpenNotification('tasks_my'); }} className="mb-4 flex w-full items-center gap-3 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-start transition hover:border-blue-300 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-blue-900 dark:bg-blue-950/40">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-blue-700 shadow-sm dark:bg-slate-800 dark:text-blue-300"><CheckSquare className="h-4 w-4" /></span><span className="min-w-0 flex-1"><span className="block text-xs font-bold text-slate-900 dark:text-white">{isRtl ? 'مهامي' : 'My tasks'}</span><span className="mt-1 block text-[11px] text-slate-600 dark:text-slate-300">{activeTasks.length ? (isRtl ? `لديك ${activeTasks.length} مهمة غير مكتملة` : `${activeTasks.length} unfinished task${activeTasks.length === 1 ? '' : 's'}`) : (isRtl ? 'لا توجد مهام غير مكتملة' : 'No unfinished tasks')}</span></span><ChevronLeft className={`h-4 w-4 text-blue-500 ${isRtl ? '' : 'rotate-180'}`} />
        </button>}
        <div className="flex items-center justify-between gap-2"><p className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100"><Bell className="h-4 w-4 text-blue-600" />{isRtl ? 'آخر إشعاراتك' : 'Your latest notifications'}</p>{unread.length > 0 && <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-200">{unread.length} {isRtl ? 'جديد' : 'new'}</span>}</div>
        {relevant.length ? <div className="mt-3 space-y-2">{relevant.slice(0, 3).map((notification) => <button key={notification.id} type="button" onClick={() => { if (!notification.isRead && notification.userId !== 'all') markNotificationRead(notification.id); setNewNotice(false); if (notification.actionUrl) { setOpen(false); onOpenNotification(notification.actionUrl); } }} className="group w-full rounded-xl border border-slate-100 bg-slate-50 p-3 text-start transition hover:border-blue-200 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"><span className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-slate-800 dark:text-slate-100">{isRtl ? notification.titleAr : notification.titleEn}</span>{notification.actionUrl && <ChevronLeft className={`h-3.5 w-3.5 shrink-0 text-slate-400 ${isRtl ? '' : 'rotate-180'}`} />}</span><span className="mt-1 line-clamp-2 block text-xs leading-5 text-slate-600 dark:text-slate-300">{isRtl ? notification.messageAr : notification.messageEn}</span><span className="mt-1.5 block text-[10px] text-slate-400">{new Date(notification.createdAt).toLocaleString(isRtl ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' })}</span></button>)}</div> : <p className="mt-3 rounded-xl bg-slate-50 p-4 text-xs leading-5 text-slate-500 dark:bg-slate-800 dark:text-slate-300">{isRtl ? 'لا توجد إشعارات حاليًا. يوم عمل سعيد!' : 'No notifications right now. Have a great day!'}</p>}
        <button type="button" onClick={() => { setOpen(false); setMinimized(true); }} className="mt-3 rounded-md text-xs font-semibold text-slate-500 hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-slate-300">{isRtl ? 'تصغير المساعد' : 'Minimize assistant'}</button>
      </div>
    </section>}
    {newNotice && !open && <button type="button" onClick={() => { setOpen(true); setNewNotice(false); }} role="status" className="assistant-bubble max-w-[15rem] rounded-xl border border-blue-100 bg-white px-3 py-2 text-start text-xs font-semibold text-slate-700 shadow-lg dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">{isRtl ? `${firstName}، وصلك إشعار جديد` : `${firstName}, you have a new notification`}</button>}
    <button type="button" onClick={() => { setOpen((previous) => !previous); setNewNotice(false); }} aria-expanded={open} aria-controls="personal-assistant-panel" aria-label={open ? (isRtl ? 'إغلاق المساعد' : 'Close assistant') : (isRtl ? 'فتح مساعدك الشخصي' : 'Open your personal assistant')} className={`assistant-launcher ${newNotice ? 'has-update' : ''} relative flex h-16 w-16 items-center justify-center rounded-full bg-white p-1 shadow-[0_8px_28px_-6px_rgba(15,46,93,.45)] ring-2 ring-blue-500/25 transition hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 dark:bg-slate-800`}>
      <UserAvatar src={currentUser.avatarUrl} name={name} size="lg" rounded="full" className="h-full w-full" />
      <span className="absolute -bottom-0.5 -right-0.5 grid h-6 w-6 place-items-center rounded-full border-2 border-white bg-blue-600 text-white dark:border-slate-800">{newNotice ? <Sparkles className="h-3 w-3" /> : <MessageCircle className="h-3 w-3" />}</span>
      {unread.length > 0 && <span className="absolute -top-1 -left-1 grid min-h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-rose-600 px-1 text-[10px] font-bold text-white dark:border-slate-800">{unread.length > 99 ? '99+' : unread.length}</span>}
    </button>
  </aside>;
};
