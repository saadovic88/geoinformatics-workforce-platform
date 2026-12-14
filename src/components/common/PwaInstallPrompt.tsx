import { useEffect, useState } from 'react';
import { Download, ExternalLink, Share, Smartphone, X } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { useAuth } from '../../context/AuthContext';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const installTarget = () => {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'Android';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'this device';
};

/** Chrome, Edge and Android expose a native one-click install prompt. */
export function PwaInstallPrompt() {
  const { isRtl } = useLanguage();
  const { isAuthenticated } = useAuth();
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(() => window.__geoinformaticsInstallPrompt || null);
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem('pwa-install-dismissed') === 'true');
  const [showFallback, setShowFallback] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [isNarrowPhone, setIsNarrowPhone] = useState(() => window.matchMedia('(max-width: 639px)').matches);
  const [hasOpenDialog, setHasOpenDialog] = useState(() => Boolean(document.querySelector('[role="dialog"][aria-modal="true"]')));

  useEffect(() => {
    const receivePrompt = () => {
      setPromptEvent(window.__geoinformaticsInstallPrompt || null);
    };
    const installed = () => {
      sessionStorage.setItem('pwa-install-dismissed', 'true');
      setDismissed(true);
      setPromptEvent(null);
      window.__geoinformaticsInstallPrompt = undefined;
    };
    receivePrompt();
    window.addEventListener('geoinformatics-install-available', receivePrompt);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('geoinformatics-install-available', receivePrompt);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  useEffect(() => {
    const update = () => setHasOpenDialog(Boolean(document.querySelector('[role="dialog"][aria-modal="true"]')));
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['role', 'aria-modal'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)');
    const update = () => setIsNarrowPhone(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  // On a phone, the authentication action takes precedence over optional app
  // installation. The prompt becomes available as soon as the user signs in,
  // rather than covering the bottom action of a compact login form.
  if (dismissed || isStandalone() || hasOpenDialog || (isNarrowPhone && !isAuthenticated)) return null;
  const ios = isIos();
  const target = installTarget();
  const dismiss = () => {
    sessionStorage.setItem('pwa-install-dismissed', 'true');
    setDismissed(true);
  };
  const install = async () => {
    if (!promptEvent) {
      setShowFallback(true);
      return;
    }
    setIsInstalling(true);
    await promptEvent.prompt();
    const result = await promptEvent.userChoice;
    setIsInstalling(false);
    if (result.outcome === 'accepted') dismiss();
    setPromptEvent(null);
  };
  const openIosShare = async () => {
    if (!navigator.share) {
      return;
    }
    try {
      await navigator.share({ title: 'Geoinformatics', url: window.location.href });
    } catch {
      // A dismissed native share sheet needs no error message.
    }
  };

  const copy = isRtl
    ? {
        title: 'ثبّت منصة جيوانفورماتكس',
        description: ios ? 'على iPhone وiPad اتبع الخطوتين التاليتين لإضافتها كتطبيق.' : 'ثبّت المنصة كتطبيق مستقل بضغطة واحدة.',
        install: `تنزيل وتثبيت على ${target}`, installing: 'جارٍ فتح المثبّت…', iosShare: 'فتح قائمة المشاركة',
        iosStepOne: '1. من Safari اضغط زر المشاركة.', iosStepTwo: '2. اختر «إضافة إلى الشاشة الرئيسية».',
        browserHint: 'هذا المتصفح لا يعرض المثبّت الآن. من قائمته ⋮ اختر «تثبيت التطبيق» أو «Install app».',
      }
    : {
        title: 'Install Geoinformatics',
        description: ios ? 'On iPhone and iPad, follow these two steps to add the app.' : 'Install the platform as a standalone app in one click.',
        install: `Download & install on ${target}`, installing: 'Opening installer…', iosShare: 'Open Share menu',
        iosStepOne: '1. In Safari, tap Share.', iosStepTwo: '2. Choose “Add to Home Screen”.',
        browserHint: 'This browser is not showing the installer yet. From its ⋮ menu, choose “Install app”.',
      };

  return (
    <aside data-install-prompt className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] mx-auto w-auto max-w-sm rounded-xl border border-slate-200 bg-white p-3 shadow-[0_14px_34px_-20px_rgba(15,47,95,.45)] dark:border-slate-700 dark:bg-slate-900 sm:inset-x-auto sm:right-5" aria-label={copy.title} dir={isRtl ? 'rtl' : 'ltr'}>
      <button onClick={dismiss} className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:hover:bg-slate-800" aria-label={isRtl ? 'إغلاق' : 'Dismiss'}><X className="h-4 w-4" /></button>
      <div className={`flex gap-2.5 ${isRtl ? 'pl-6 text-right' : 'pr-6'}`}>
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"><Smartphone className="h-[18px] w-[18px]" /></div>
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-slate-900 dark:text-white">{copy.title}</p>
          <p className="mt-0.5 text-[11px] leading-4 text-slate-600 dark:text-slate-300">{copy.description}</p>
          {ios ? (
            <>
              <button onClick={openIosShare} className="mt-2.5 inline-flex min-h-9 items-center gap-2 rounded-lg bg-blue-700 px-3 text-[11px] font-bold text-white transition hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900"><Share className="h-3.5 w-3.5" />{copy.iosShare}</button>
              <ol className="mt-2 space-y-0.5 rounded-lg bg-blue-50 px-2.5 py-2 text-[11px] leading-5 text-blue-800 dark:bg-blue-950/50 dark:text-blue-200"><li>{copy.iosStepOne}</li><li>{copy.iosStepTwo}</li></ol>
            </>
          ) : (
            <>
              <button onClick={install} disabled={isInstalling} className="mt-2.5 inline-flex min-h-9 items-center gap-2 rounded-lg bg-blue-700 px-3 text-[11px] font-bold text-white transition hover:bg-blue-800 disabled:cursor-wait disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900">
                {promptEvent ? <Download className="h-3.5 w-3.5" /> : <ExternalLink className="h-3.5 w-3.5" />}
                {isInstalling ? copy.installing : copy.install}
              </button>
              {!promptEvent && showFallback && <p className="mt-2 rounded-lg bg-blue-50 px-2.5 py-2 text-[11px] leading-5 text-blue-800 dark:bg-blue-950/50 dark:text-blue-200">{copy.browserHint}</p>}
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
