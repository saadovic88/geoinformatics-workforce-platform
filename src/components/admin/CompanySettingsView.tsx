import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Building2, CheckCircle2, Info, MapPin, Save, ShieldCheck, Loader2, RefreshCw, Database } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';

type Settings = {
  companyNameEn: string;
  companyNameAr: string;
  defaultHours: number;
  defaultRadius: number;
  leaveApprovalEnabled: boolean;
  wfhEnabled: boolean;
};

const defaults: Settings = {
  companyNameEn: 'Geoinformatics GIS & Remote Sensing',
  companyNameAr: 'جيوانفورماتكس لنظم المعلومات الجغرافية والاستشعار عن بعد',
  defaultHours: 8,
  defaultRadius: 500,
  leaveApprovalEnabled: true,
  wfhEnabled: true,
};

export const CompanySettingsView: React.FC = () => {
  const { isRtl } = useLanguage();
  const { currentUser, isFullAccessUser } = useAuth();
  const [settings, setSettings] = useState<Settings>(defaults);
  const [isLoading, setIsLoading] = useState(Boolean(supabase));
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const savingLock = useRef(false);
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const [notice, setNotice] = useState<'saved' | 'error' | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!supabase) { setLoadError(true); return; }
    setIsLoading(true);
    setLoadError(false);
    const load = async () => {
      try {
        const { data, error } = await supabase!.from('company_data_documents').select('payload')
          .eq('kind', 'company_setting').eq('document_id', 'platform').maybeSingle();
        if (cancelled) return;
        if (error) { setLoadError(true); return; }
        const loaded = { ...defaults, ...(data?.payload as Partial<Settings> | undefined) };
        setSettings(loaded);
        setSavedSnapshot(data ? JSON.stringify(loaded) : null);
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [loadAttempt, currentUser.id]);

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setNotice(null);
    setSettings((previous) => ({ ...previous, [key]: value }));
  };
  const hasChanges = savedSnapshot !== JSON.stringify(settings);
  const fieldsDisabled = !isFullAccessUser || isLoading || loadError || isSaving;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isFullAccessUser || isLoading || loadError || savingLock.current || !hasChanges) return;
    if (!settings.companyNameEn.trim() || !Number.isFinite(settings.defaultHours) || !Number.isFinite(settings.defaultRadius) || settings.defaultHours < 1 || settings.defaultHours > 24 || settings.defaultRadius < 50 || settings.defaultRadius > 10000 || !supabase) {
      setNotice('error');
      return;
    }
    savingLock.current = true;
    setIsSaving(true);
    setNotice(null);
    try {
      const { data, error } = await supabase.from('company_data_documents').upsert({
        kind: 'company_setting', document_id: 'platform', owner_id: currentUser.id, payload: settings,
      }, { onConflict: 'kind,document_id' }).select('payload').single();
      if (error || !data) { setNotice('error'); return; }
      const saved = { ...defaults, ...(data.payload as Partial<Settings>) };
      setSettings(saved);
      setSavedSnapshot(JSON.stringify(saved));
      setNotice('saved');
    } catch {
      setNotice('error');
    } finally {
      savingLock.current = false;
      setIsSaving(false);
    }
  };

  const text = isRtl ? {
    title: 'إعدادات الشركة', subtitle: 'سياسات تشغيل مركزية محفوظة في قاعدة بيانات الشركة وتظهر على جميع الأجهزة.',
    readOnly: 'وضع القراءة فقط. يمكن للمسؤولين المعتمدين فقط تعديل هذه السياسات.', saved: 'تم حفظ إعدادات الشركة مركزياً بنجاح.',
    error: 'تعذر الحفظ. راجع الاتصال والقيم ثم حاول مرة أخرى.', identity: 'هوية المؤسسة', attendance: 'الحضور والسياج الجغرافي',
    governance: 'الحوكمة والاستثناءات', nameEn: 'اسم المؤسسة بالإنجليزية', nameAr: 'اسم المؤسسة بالعربية',
    hours: 'ساعات العمل القياسية يومياً', radius: 'نطاق التحقق الجغرافي (متر)', leave: 'تفعيل مسار اعتماد الإجازات',
    remote: 'السماح باستثناءات العمل عن بعد والمواقع الميدانية', save: 'حفظ الإعدادات', loading: 'جارٍ تحميل الإعدادات المركزية…',
    history: 'تُطبق القيم المحفوظة على القرارات الجديدة، ولا تغيّر سجلات الحضور السابقة.',
    loadError: 'تعذر تحميل الإعدادات الحالية. أعد المحاولة قبل التعديل والحفظ.', retry: 'إعادة المحاولة', saving: 'جارٍ الحفظ…', pending: 'تغييرات لم تُحفظ', synced: 'مطابق للنسخة المحفوظة', firstSave: 'بانتظار الحفظ الأول', connection: 'حالة الإعدادات', control: 'إدارة الشركة', review: 'راجع القيم ثم احفظ التعديلات.',
  } : {
    title: 'Company settings', subtitle: 'Central operating policies saved in the company database and shared across every device.',
    readOnly: 'Read-only access. Only authorized administrators can change these policies.', saved: 'Company settings were saved centrally.',
    error: 'Could not save. Check the connection and values, then try again.', identity: 'Organization identity', attendance: 'Attendance & geofence',
    governance: 'Governance & exceptions', nameEn: 'Organization name (English)', nameAr: 'Organization name (Arabic)',
    hours: 'Standard daily work hours', radius: 'Geofence validation radius (meters)', leave: 'Enable the leave approval workflow',
    remote: 'Allow remote and field-site exceptions', save: 'Save settings', loading: 'Loading central settings…',
    history: 'Saved values apply to new decisions and do not rewrite historical attendance records.',
    loadError: 'Current settings could not be loaded. Retry before editing and saving.', retry: 'Try again', saving: 'Saving…', pending: 'Unsaved changes', synced: 'Matches saved settings', firstSave: 'Awaiting first save', connection: 'Settings status', control: 'Company administration', review: 'Review the values, then save your changes.',
  };

  return <div className="space-y-6">
    <header className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-5 p-5 sm:p-7"><div className="flex items-start gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200"><Building2 className="h-6 w-6" /></span><div><p className="text-xs font-semibold text-blue-700 dark:text-blue-300">{text.control}</p><h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-50">{text.title}</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">{text.subtitle}</p></div></div>
      <div className="flex min-w-48 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800"><Database className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-300" /><div><p className="text-xs text-slate-500 dark:text-slate-400">{text.connection}</p><p className={`mt-1 text-sm font-semibold ${loadError ? 'text-rose-700 dark:text-rose-300' : hasChanges ? 'text-amber-700 dark:text-amber-200' : 'text-emerald-700 dark:text-emerald-200'}`}>{isLoading ? text.loading : loadError ? text.error : isSaving ? text.saving : savedSnapshot === null ? text.firstSave : hasChanges ? text.pending : text.synced}</p></div></div></div>
    </header>
    {!isFullAccessUser && <Notice icon={<AlertCircle className="h-4 w-4" />} tone="amber">{text.readOnly}</Notice>}
    {notice && <Notice icon={notice === 'saved' ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />} tone={notice === 'saved' ? 'emerald' : 'rose'}>{notice === 'saved' ? text.saved : text.error}</Notice>}
    {loadError && <div role="alert" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"><span className="flex items-center gap-2"><AlertCircle className="h-5 w-5 shrink-0" />{text.loadError}</span><button type="button" disabled={isLoading} onClick={() => setLoadAttempt((value) => value + 1)} className="inline-flex items-center gap-2 rounded-lg border border-rose-300 px-3 py-2 font-semibold hover:bg-rose-100 dark:border-rose-800 dark:hover:bg-rose-900"><RefreshCw className="h-4 w-4" />{text.retry}</button></div>}
    {isLoading ? <div role="status" className="flex items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"><Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" />{text.loading}</div> :
      <form onSubmit={save} className="space-y-5">
        <Panel icon={<Building2 className="h-4 w-4" />} title={text.identity}><div className="grid gap-4 md:grid-cols-2"><Field label={text.nameEn} value={settings.companyNameEn} disabled={fieldsDisabled} onChange={(value) => update('companyNameEn', value)} /><Field label={text.nameAr} value={settings.companyNameAr} disabled={fieldsDisabled} onChange={(value) => update('companyNameAr', value)} /></div></Panel>
        <Panel icon={<MapPin className="h-4 w-4" />} title={text.attendance}><div className="grid gap-4 md:grid-cols-2"><Field type="number" label={text.hours} value={settings.defaultHours} disabled={fieldsDisabled} onChange={(value) => update('defaultHours', Number(value))} /><Field type="number" label={text.radius} value={settings.defaultRadius} disabled={fieldsDisabled} onChange={(value) => update('defaultRadius', Number(value))} /></div><div className="mt-5 flex gap-2 rounded-xl bg-blue-50 p-3 text-[11px] text-blue-800"><Info className="h-4 w-4 shrink-0" />{text.history}</div></Panel>
        <Panel icon={<ShieldCheck className="h-4 w-4" />} title={text.governance}><div className="grid gap-3 md:grid-cols-2"><Toggle label={text.leave} checked={settings.leaveApprovalEnabled} disabled={fieldsDisabled} onChange={(value) => update('leaveApprovalEnabled', value)} /><Toggle label={text.remote} checked={settings.wfhEnabled} disabled={fieldsDisabled} onChange={(value) => update('wfhEnabled', value)} /></div></Panel>
        {isFullAccessUser && <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900"><p role="status" className="text-sm text-slate-600 dark:text-slate-300">{text.review}</p><button disabled={fieldsDisabled || !hasChanges} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">{isSaving ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Save className="h-4 w-4" />}{isSaving ? text.saving : text.save}</button></div>}
      </form>}
  </div>;
};

const Notice = ({ children, icon, tone }: { children: React.ReactNode; icon: React.ReactNode; tone: 'amber' | 'emerald' | 'rose' }) => <div role="status" className={`flex gap-2 rounded-xl border p-4 text-sm ${tone === 'emerald' ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200' : tone === 'rose' ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200' : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'}`}>{icon}{children}</div>;
const Panel = ({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) => <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900"><h2 className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 text-base font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">{icon}</span>{title}</h2><div className="p-5 sm:p-6">{children}</div></section>;
const Field = ({ label, value, onChange, disabled, type = 'text' }: { label: string; value: string | number; onChange: (value: string) => void; disabled: boolean; type?: string }) => <label className="block text-xs font-semibold text-slate-700">{label}<input type={type} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100" /></label>;
const Toggle = ({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (value: boolean) => void; disabled: boolean }) => <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-65">{label}<input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="h-4 w-4 accent-blue-600" /></label>;
