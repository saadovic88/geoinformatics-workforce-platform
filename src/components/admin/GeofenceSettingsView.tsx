import React, { useEffect, useRef, useState } from 'react';
import { MapPin, Plus, Pencil, ShieldCheck, ExternalLink, X, Save, Power } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import type { GeofenceZone } from '../../types';
import { LeafletMap } from '../common/LeafletMap';

function SiteMap({ zone }: { zone: GeofenceZone }) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!host.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '180px' }
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={host}
      className="min-w-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800"
      style={{ minHeight: 260 }}
    >
      {visible ? (
        <LeafletMap
          key={`${zone.id}:${zone.latitude}:${zone.longitude}`}
          zones={[zone]}
          height="260px"
        />
      ) : (
        <div className="grid h-[260px] place-items-center text-slate-400">
          <MapPin aria-hidden="true" size={26} />
        </div>
      )}
    </div>
  );
}
interface Draft {
  id?: string;
  nameEn: string;
  nameAr: string;
  latitude: string;
  longitude: string;
  radius: string;
}
const emptyDraft = (): Draft => ({
  nameEn: '',
  nameAr: '',
  latitude: '',
  longitude: '',
  radius: '500',
});

export const GeofenceSettingsView: React.FC = () => {
  const { geofenceZones, updateGeofenceZone, addGeofenceZone, deleteGeofenceZone } = useData();
  const { isFullAccessUser } = useAuth();
  const { isRtl, t } = useLanguage();
  const sites = geofenceZones
    .filter((zone) => zone.isActive)
    .slice()
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const close = () => {
    setDraft(null);
    setError('');
    requestAnimationFrame(() => opener.current?.focus());
  };
  const open = (zone?: GeofenceZone) => {
    opener.current = document.activeElement as HTMLElement;
    setError('');
    setNotice('');
    setDraft(
      zone
        ? {
            id: zone.id,
            nameEn: zone.nameEn,
            nameAr: zone.nameAr,
            latitude: String(zone.latitude),
            longitude: String(zone.longitude),
            radius: String(zone.radiusMeters),
          }
        : emptyDraft()
    );
  };
  useEffect(() => {
    if (!draft) return;
    dialog.current?.querySelector<HTMLInputElement>('input')?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'Tab') {
        const controls = Array.from(
          dialog.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled),a[href]'
          ) || []
        );
        const first = controls[0],
          last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [!!draft]);
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!isFullAccessUser || !draft) return;
    const latitude = Number(draft.latitude),
      longitude = Number(draft.longitude),
      radiusMeters = Number(draft.radius);
    if (
      !draft.nameEn.trim() ||
      !draft.nameAr.trim() ||
      !draft.latitude.trim() ||
      !draft.longitude.trim() ||
      !draft.radius.trim() ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180 ||
      !Number.isFinite(radiusMeters) ||
      radiusMeters < 100 ||
      radiusMeters > 2000
    ) {
      setError(
        isRtl
          ? 'أدخل اسمَي الموقع وإحداثيات صحيحة ونطاقًا بين 100 و2000 متر.'
          : 'Enter both names, valid coordinates and a radius between 100 and 2000 meters.'
      );
      return;
    }
    const values = {
      nameEn: draft.nameEn.trim(),
      nameAr: draft.nameAr.trim(),
      latitude,
      longitude,
      radiusMeters,
    };
    const original = draft.id ? geofenceZones.find((zone) => zone.id === draft.id) : undefined;
    if (draft.id && (!original || !original.isActive)) {
      setError(
        isRtl
          ? 'لم يعد هذا الموقع متاحًا للتعديل. أغلق النافذة وراجع القائمة.'
          : 'This site is no longer available. Close the dialog and review the list.'
      );
      return;
    }
    if (original) updateGeofenceZone({ ...original, ...values });
    else addGeofenceZone({ ...values, isPrimary: false, isActive: true });
    close();
    setNotice(isRtl ? 'تم تحديث قائمة المواقع.' : 'The workplace list was updated.');
  };
  const deactivate = (zone: GeofenceZone) => {
    if (!isFullAccessUser || zone.isPrimary || sites.length <= 1) return;
    if (
      !window.confirm(
        isRtl
          ? `إيقاف موقع «${zone.nameAr}»؟ سيبقى سجله محفوظًا.`
          : `Deactivate “${zone.nameEn}”? Its record will be retained.`
      )
    )
      return;
    if (deleteGeofenceZone(zone.id))
      setNotice(
        isRtl ? 'تم إيقاف الموقع مع الاحتفاظ بسجله.' : 'Site deactivated; its record is retained.'
      );
  };
  const fieldClass =
    'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-900 dark:text-white dark:focus:ring-blue-950';
  return (
    <div className="space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-700">
        <div>
          <div className="mb-2 flex items-center gap-2 text-blue-700 dark:text-blue-300">
            <MapPin size={19} />
            <span className="text-xs font-semibold">{isRtl ? 'مواقع العمل' : 'Workplaces'}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            {t('navGeofenceSettings')}
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {isRtl ? `${sites.length} مواقع نشطة` : `${sites.length} active workplaces`}
          </p>
        </div>
        {isFullAccessUser && (
          <button
            type="button"
            onClick={() => open()}
            className="flex min-h-11 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Plus size={17} />
            {isRtl ? 'إضافة موقع' : 'Add workplace'}
          </button>
        )}
      </header>
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          {notice}
        </p>
      )}
      {!sites.length && (
        <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-slate-500 dark:border-slate-600">
          {isRtl ? 'لا توجد مواقع عمل نشطة.' : 'No active workplaces.'}
        </div>
      )}
      <div className="space-y-5">
        {sites.map((zone, index) => (
          <article
            key={zone.id}
            aria-labelledby={`site-title-${zone.id}`}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-xs font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-200">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div>
                  <h2
                    id={`site-title-${zone.id}`}
                    className="text-base font-bold text-slate-900 dark:text-white"
                  >
                    <bdi>{isRtl ? zone.nameAr : zone.nameEn}</bdi>
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    <bdi>{isRtl ? zone.nameEn : zone.nameAr}</bdi>
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200">
                <ShieldCheck size={13} />
                {zone.isPrimary
                  ? isRtl
                    ? 'المقر الرئيسي'
                    : 'Headquarters'
                  : isRtl
                    ? 'موقع معتمد'
                    : 'Approved workplace'}
              </span>
            </div>
            <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_270px]">
              <SiteMap zone={zone} />
              <div className="flex flex-col justify-between gap-5">
                <dl className="space-y-4 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">
                      {isRtl ? 'نطاق الحضور' : 'Attendance radius'}
                    </dt>
                    <dd className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                      {zone.radiusMeters}
                      <span className="mx-1.5 text-xs font-medium text-slate-500">
                        {isRtl ? 'متر' : 'meters'}
                      </span>
                    </dd>
                  </div>
                  <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">
                        {isRtl ? 'خط العرض' : 'Latitude'}
                      </dt>
                      <dd
                        dir="ltr"
                        className="mt-1 font-mono text-xs text-slate-700 dark:text-slate-200"
                      >
                        {zone.latitude.toFixed(7)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">
                        {isRtl ? 'خط الطول' : 'Longitude'}
                      </dt>
                      <dd
                        dir="ltr"
                        className="mt-1 font-mono text-xs text-slate-700 dark:text-slate-200"
                      >
                        {zone.longitude.toFixed(7)}
                      </dd>
                    </div>
                  </div>
                </dl>
                <div className="space-y-2">
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${zone.latitude},${zone.longitude}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 text-xs font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-slate-600 dark:text-blue-200 dark:hover:bg-slate-800"
                  >
                    <ExternalLink size={14} />
                    {isRtl ? 'فتح الخريطة' : 'Open map'}
                  </a>
                  {isFullAccessUser && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => open(zone)}
                        className="flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        <Pencil size={14} />
                        {isRtl ? 'تعديل الموقع' : 'Edit workplace'}
                      </button>
                      {!zone.isPrimary && sites.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deactivate(zone)}
                          aria-label={isRtl ? `إيقاف ${zone.nameAr}` : `Deactivate ${zone.nameEn}`}
                          className="grid min-h-10 w-10 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 dark:border-slate-600"
                        >
                          <Power size={15} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>
      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div
            ref={dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="site-dialog-title"
            className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900 sm:p-6"
          >
            <header className="mb-5 flex items-center justify-between gap-3">
              <h2
                id="site-dialog-title"
                className="text-lg font-bold text-slate-900 dark:text-white"
              >
                {draft.id
                  ? isRtl
                    ? 'تعديل الموقع'
                    : 'Edit workplace'
                  : isRtl
                    ? 'إضافة موقع عمل'
                    : 'Add workplace'}
              </h2>
              <button
                type="button"
                onClick={close}
                aria-label={isRtl ? 'إغلاق' : 'Close'}
                className="grid h-10 w-10 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X size={18} />
              </button>
            </header>
            <form onSubmit={save} className="space-y-4">
              {(['nameAr', 'nameEn', 'latitude', 'longitude', 'radius'] as const).map(
                (field, i) => (
                  <label
                    key={field}
                    className="block text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    <span className="mb-1.5 block">
                      {
                        (isRtl
                          ? [
                              'اسم الموقع بالعربية',
                              'اسم الموقع بالإنجليزية',
                              'خط العرض',
                              'خط الطول',
                              'النطاق بالمتر',
                            ]
                          : [
                              'Arabic name',
                              'English name',
                              'Latitude',
                              'Longitude',
                              'Radius in meters',
                            ])[i]
                      }
                    </span>
                    <input
                      className={fieldClass}
                      dir={field === 'nameAr' ? 'rtl' : 'ltr'}
                      required
                      type={i < 2 ? 'text' : 'number'}
                      step={field === 'radius' ? '1' : 'any'}
                      min={
                        field === 'radius'
                          ? 100
                          : field === 'latitude'
                            ? -90
                            : field === 'longitude'
                              ? -180
                              : undefined
                      }
                      max={
                        field === 'radius'
                          ? 2000
                          : field === 'latitude'
                            ? 90
                            : field === 'longitude'
                              ? 180
                              : undefined
                      }
                      value={draft[field]}
                      onChange={(event) =>
                        setDraft((current) =>
                          current ? { ...current, [field]: event.target.value } : null
                        )
                      }
                    />
                  </label>
                )
              )}
              {error && (
                <p
                  role="alert"
                  className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/50 dark:text-rose-200"
                >
                  {error}
                </p>
              )}
              <footer className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-700">
                <button
                  type="button"
                  onClick={close}
                  className="min-h-11 rounded-lg px-4 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {isRtl ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="flex min-h-11 items-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  <Save size={15} />
                  {isRtl ? 'تحديث الموقع' : 'Update workplace'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
