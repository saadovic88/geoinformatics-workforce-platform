import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, CalendarDays, ClipboardList, FileText, FolderKanban, LoaderCircle, Pencil, Plus, RefreshCw, RotateCcw, Send, Trash2, UploadCloud, X } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { companyDate } from '../../utils/companyDate';
import { exportToExcel } from '../../utils/exportUtils';
import { createPMProject, createPMUpdate, getPMAttachmentUrl, listPMAttachments, listPMProjects, listPMUpdates, listPMMembers, setPMProjectArchived, updatePMProject, uploadPMAttachment, type PMAttachment, type PMMember, type PMProject, type PMUpdate } from '../../lib/pmProjects';

type Status = PMProject['status'];
type Priority = 'low' | 'medium' | 'high' | 'urgent';
const statuses: Status[] = ['planned', 'active', 'on_hold', 'completed'];
const priorities: Priority[] = ['low', 'medium', 'high', 'urgent'];
const statusStyle: Record<Status, string> = { planned: 'bg-slate-100 text-slate-700', active: 'bg-blue-50 text-blue-700', on_hold: 'bg-amber-50 text-amber-800', completed: 'bg-emerald-50 text-emerald-700' };
const statusLabels: Record<Status, [string, string]> = { planned: ['مخطط', 'Planned'], active: ['قيد التنفيذ', 'In progress'], on_hold: ['متوقف مؤقتًا', 'On hold'], completed: ['مكتمل', 'Completed'] };
const priorityLabels: Record<Priority, [string, string]> = { low: ['منخفضة', 'Low'], medium: ['متوسطة', 'Medium'], high: ['عالية', 'High'], urgent: ['عاجلة', 'Urgent'] };
const blankDraft = () => ({ title: '', description: '', status: 'planned' as Status, start_date: '', end_date: '', owner_id: '', priority: '' as Priority | '', progress_percent: '', client_name: '', project_reference: '', next_steps: '', risks: '' });

export const PMRoom: React.FC<{ initialProjectId?: string }> = ({ initialProjectId }) => {
  const { isRtl } = useLanguage();
  const tr = (ar: string, en: string) => isRtl ? ar : en;
  const [members, setMembers] = useState<PMMember[]>([]);
  const [projects, setProjects] = useState<PMProject[]>([]);
  const [updates, setUpdates] = useState<PMUpdate[]>([]);
  const [attachments, setAttachments] = useState<PMAttachment[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | Status>('all');
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [pastDueOnly, setPastDueOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<PMProject | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const editVersion = useRef<string | undefined>(undefined);
  const [draft, setDraft] = useState(blankDraft);
  const [updateText, setUpdateText] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const activeSelection = useRef<string | null>(null);
  const activeProjects = useMemo(() => projects.filter((item) => !item.archived_at), [projects]);
  const removedProjects = useMemo(() => projects.filter((item) => !!item.archived_at), [projects]);
  const project = activeProjects.find((item) => item.id === selectedId);
  const filtered = useMemo(() => activeProjects.filter((item) => (filter === 'all' || item.status === filter) && (ownerFilter === 'all' || item.owner_id === ownerFilter) && (priorityFilter === 'all' || item.priority === priorityFilter) && (!pastDueOnly || (!!item.end_date && item.end_date < companyDate() && !['completed', 'on_hold'].includes(item.status))) && `${item.title} ${item.description} ${item.client_name || ''} ${item.project_reference || ''}`.toLowerCase().includes(query.trim().toLowerCase())), [activeProjects, filter, ownerFilter, priorityFilter, pastDueOnly, query]);
  const memberName = (id?: string | null) => {
    const member = members.find((item) => item.id === id);
    return member ? (isRtl ? member.name_ar : member.name_en) : tr('غير محدد', 'Not specified');
  };
  const formatDateTime = (date: string) => new Date(date).toLocaleString(isRtl ? 'ar-EG' : 'en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
  const errorText = (e: unknown) => e && typeof e === 'object' && 'message' in e && typeof e.message === 'string' ? e.message : tr('حدث خطأ، حاول مرة أخرى.', 'Something went wrong. Please try again.');
  const loadProjects = async () => {
    setLoading(true); setError('');
    try { const [nextProjects, nextMembers] = await Promise.all([listPMProjects(), listPMMembers()]); setProjects(nextProjects); setMembers(nextMembers); }
    catch (e) { setError(errorText(e)); } finally { setLoading(false); }
  };
  useEffect(() => { void loadProjects(); }, []);
  useEffect(() => { if (initialProjectId) setSelectedId(initialProjectId); }, [initialProjectId]);
  useEffect(() => {
    activeSelection.current = selectedId; setUpdates([]); setAttachments([]); setUpdateText('');
    if (!selectedId) { setDetailLoading(false); return; }
    let cancelled = false; setDetailLoading(true); setError('');
    void Promise.all([listPMUpdates(selectedId), listPMAttachments(selectedId)]).then(([u, a]) => { if (!cancelled) { setUpdates(u); setAttachments(a); } }).catch((e) => { if (!cancelled) setError(errorText(e)); }).finally(() => { if (!cancelled) setDetailLoading(false); });
    return () => { cancelled = true; };
  }, [selectedId, refreshVersion]);
  const openEditor = (item?: PMProject) => {
    setError(''); setEditingId(item?.id || null);
    editVersion.current = item?.updated_at;
    setDraft(item ? { title: item.title, description: item.description, status: item.status, start_date: item.start_date || '', end_date: item.end_date || '', owner_id: item.owner_id || '', priority: item.priority || '', progress_percent: item.progress_percent == null ? '' : String(item.progress_percent), client_name: item.client_name || '', project_reference: item.project_reference || '', next_steps: item.next_steps || '', risks: item.risks || '' } : blankDraft());
    setShowCreate(true);
  };
  const saveProject = async (event: React.FormEvent) => {
    event.preventDefault(); if (busy) return;
    if (draft.start_date && draft.end_date && draft.end_date < draft.start_date) { setError(tr('تاريخ النهاية يجب ألا يسبق البداية.', 'The end date cannot precede the start date.')); return; }
    const progress = draft.progress_percent === '' ? null : Number(draft.progress_percent);
    if (progress !== null && (!Number.isInteger(progress) || progress < 0 || progress > 100)) { setError(tr('نسبة الإنجاز يجب أن تكون رقمًا صحيحًا من 0 إلى 100.', 'Progress must be a whole number from 0 to 100.')); return; }
    setBusy(true); setError('');
    try {
      const input = { title: draft.title.trim(), description: draft.description.trim(), status: draft.status, start_date: draft.start_date || null, end_date: draft.end_date || null, owner_id: draft.owner_id || null, priority: draft.priority || null, progress_percent: progress, client_name: draft.client_name.trim() || null, project_reference: draft.project_reference.trim() || null, next_steps: draft.next_steps.trim() || null, risks: draft.risks.trim() || null };
      const saved = editingId ? await updatePMProject(editingId, input, editVersion.current) : await createPMProject(input);
      setProjects((old) => editingId ? old.map((item) => item.id === editingId ? saved : item) : [saved, ...old]);
      setSelectedId(saved.id); setShowCreate(false); setEditingId(null); setDraft(blankDraft());
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const changeStatus = async (status: Status) => {
    if (!project || busy || project.status === status) return;
    const id = project.id; setBusy(true); setError('');
    try { const saved = await updatePMProject(id, { status }, project.updated_at); setProjects((items) => items.map((item) => item.id === id ? saved : item)); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const changeArchived = async (target: PMProject, archived: boolean) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const saved = await setPMProjectArchived(target, archived);
      setProjects((items) => items.map((item) => item.id === saved.id ? saved : item));
      if (archived && selectedId === saved.id) setSelectedId(null);
      if (!archived) setSelectedId(saved.id);
      setRemoveTarget(null);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const sendUpdate = async (event: React.FormEvent) => {
    event.preventDefault(); if (!project || !updateText.trim() || busy) return;
    const id = project.id; setBusy(true); setError('');
    try { const saved = await createPMUpdate(id, updateText.trim()); if (activeSelection.current === id) { setUpdates((items) => [saved, ...items]); setUpdateText(''); } }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const upload = async (file: File | undefined) => {
    if (!file || !project || busy) return;
    if (!file.size || file.size > 25 * 1024 * 1024) { setError(tr('يجب أن يكون حجم الملف أكبر من صفر وحتى 25 ميجابايت.', 'File size must be greater than zero and at most 25 MB.')); return; }
    const id = project.id; setBusy(true); setError('');
    try { const saved = await uploadPMAttachment(id, file); if (activeSelection.current === id) setAttachments((items) => [saved, ...items]); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const openFile = async (attachment: PMAttachment) => {
    setError('');
    try { const url = await getPMAttachmentUrl(attachment.storage_path, attachment.file_name); const anchor = document.createElement('a'); anchor.href = url; anchor.download = attachment.file_name; document.body.appendChild(anchor); anchor.click(); anchor.remove(); }
    catch (e) { setError(errorText(e)); }
  };
  const overdue = (item: PMProject) => !!item.end_date && item.end_date < companyDate() && !['completed', 'on_hold'].includes(item.status);
  const exportProjects = () => {
    const headers = [tr('المشروع', 'Project'), tr('العميل', 'Client'), tr('المرجع', 'Reference'), tr('المسؤول', 'Owner'), tr('الحالة', 'Status'), tr('الأولوية', 'Priority'), tr('الإنجاز %', 'Progress %'), tr('البداية', 'Start'), tr('النهاية', 'End'), tr('الخطوات التالية', 'Next steps'), tr('المعوقات', 'Blockers')];
    exportToExcel('PM_Projects', headers, filtered.map((item) => [item.title, item.client_name, item.project_reference, memberName(item.owner_id), statusLabels[item.status][isRtl ? 0 : 1], item.priority ? priorityLabels[item.priority][isRtl ? 0 : 1] : '', item.progress_percent, item.start_date, item.end_date, item.next_steps, item.risks]), 'Projects');
  };
  const fieldClass = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-blue-900';

  return <div className="space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
    <header className="border-b border-slate-200 pb-5 dark:border-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-4"><div><div className="flex items-center gap-2 text-blue-700 dark:text-blue-300"><FolderKanban className="h-5 w-5" /><span className="text-xs font-semibold">{tr('إدارة المشاريع', 'PROJECT MANAGEMENT')}</span></div><h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{tr('مساحة المشاريع', 'Project workspace')}</h1><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{tr('المشاريع الجارية والمواعيد والتحديثات.', 'Current projects, deadlines and updates.')}</p></div>
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => { void loadProjects(); setRefreshVersion((value) => value + 1); }} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200"><RefreshCw className="h-4 w-4" />{tr('تحديث البيانات', 'Refresh')}</button><button type="button" onClick={() => openEditor()} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-bold text-white hover:bg-blue-800"><Plus className="h-4 w-4" />{tr('مشروع جديد', 'New project')}</button></div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">{statuses.map((status) => <button key={status} type="button" aria-pressed={filter === status} onClick={() => setFilter(filter === status ? 'all' : status)} className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-start transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 ${filter === status ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40' : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-500'}`}><span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">{statusLabels[status][isRtl ? 0 : 1]}</span><span className="block text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{activeProjects.filter((item) => item.status === status).length}</span></button>)}</div>
    </header>
    {removedProjects.length > 0 && <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <button type="button" onClick={() => setShowRemoved(!showRemoved)} aria-expanded={showRemoved} className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300"><Trash2 className="h-4 w-4" />{tr('المشاريع المحذوفة', 'Removed projects')} ({removedProjects.length})</button>
      {showRemoved && <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-700">{removedProjects.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="break-words font-semibold text-slate-800 dark:text-slate-100">{item.title}</p><p className="mt-1 text-xs text-slate-500">{formatDateTime(item.archived_at!)}</p></div><button type="button" disabled={busy} onClick={() => void changeArchived(item, false)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-blue-200 px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 dark:border-blue-800 dark:text-blue-300 dark:hover:bg-blue-950"><RotateCcw className="h-4 w-4" />{tr('استرجاع المشروع', 'Restore project')}</button></li>)}</ul>}
    </section>}
    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <label className="min-w-40 flex-1 text-xs font-semibold text-slate-600 dark:text-slate-300">{tr('المسؤول', 'Owner')}<select value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} className={fieldClass}><option value="all">{tr('كل المسؤولين', 'All owners')}</option>{members.map((m) => <option key={m.id} value={m.id}>{isRtl ? m.name_ar : m.name_en}</option>)}</select></label>
      <label className="min-w-36 flex-1 text-xs font-semibold text-slate-600 dark:text-slate-300">{tr('الأولوية', 'Priority')}<select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className={fieldClass}><option value="all">{tr('كل الأولويات', 'All priorities')}</option>{priorities.map((p) => <option key={p} value={p}>{priorityLabels[p][isRtl ? 0 : 1]}</option>)}</select></label>
      <label className="flex min-h-11 items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200"><input type="checkbox" checked={pastDueOnly} onChange={(e) => setPastDueOnly(e.target.checked)} className="accent-blue-700" />{tr('المتأخرة فقط', 'Past due only')}</label>
      <button type="button" disabled={loading || !filtered.length} onClick={exportProjects} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-blue-200 px-3 text-xs font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50"><ArrowDownToLine className="h-4 w-4" />{tr('تنزيل القائمة Excel', 'Download list as Excel')}</button>
    </div>
    {error && !showCreate && <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"><span>{error}</span><button type="button" onClick={() => setError('')} aria-label={tr('إغلاق', 'Dismiss')}><X className="h-4 w-4" /></button></div>}
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(270px,0.85fr)_minmax(0,1.65fr)]">
      <section aria-label={tr('قائمة المشاريع', 'Projects')} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div className="border-b border-slate-100 p-4 dark:border-slate-700"><div className="flex items-center justify-between"><h2 className="font-bold text-slate-900 dark:text-white">{tr('المشاريع', 'Projects')}</h2><span className="text-xs text-slate-500">{filtered.length} / {activeProjects.length}</span></div><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr('ابحث عن مشروع', 'Search projects')} aria-label={tr('البحث عن مشروع', 'Search projects')} className={fieldClass} /><select aria-label={tr('حالة المشروع', 'Project status')} value={filter} onChange={(e) => setFilter(e.target.value as 'all' | Status)} className={fieldClass}><option value="all">{tr('كل الحالات', 'All statuses')}</option>{statuses.map((s) => <option key={s} value={s}>{statusLabels[s][isRtl ? 0 : 1]}</option>)}</select></div>
        {loading ? <p className="p-6 text-sm text-slate-500">{tr('جارٍ تحميل المشاريع…', 'Loading projects…')}</p> : filtered.length ? <ul className="max-h-[65vh] divide-y divide-slate-100 overflow-auto dark:divide-slate-700">{filtered.map((item) => <li key={item.id}><button type="button" onClick={() => setSelectedId(item.id)} className={`w-full border-s-4 px-4 py-4 text-start transition hover:bg-blue-50/60 dark:hover:bg-slate-800 ${item.id === selectedId ? 'border-blue-600 bg-blue-50/70 dark:bg-slate-800' : 'border-transparent'}`}><span className="flex items-start justify-between gap-2"><span className="break-words font-bold text-slate-900 dark:text-white">{item.title}</span><span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ${statusStyle[item.status]}`}>{statusLabels[item.status][isRtl ? 0 : 1]}</span></span><span className="mt-2 block text-xs text-slate-500">{tr('المسؤول', 'Owner')}: {memberName(item.owner_id)}</span><span className="mt-1 block text-xs text-slate-500">{tr('النهاية', 'Due')}: {item.end_date || '—'}{overdue(item) && <span className="ms-2 font-bold text-rose-700">{tr('تجاوز الموعد', 'Past due')}</span>}</span></button></li>)}</ul> : <div className="p-8 text-center text-sm text-slate-500">{activeProjects.length ? tr('لا توجد مشاريع مطابقة للفلاتر.', 'No projects match the filters.') : tr('لا توجد مشاريع بعد. أضف أول مشروع للبدء.', 'No projects yet. Add the first project to get started.')}</div>}
      </section>
      <section className="min-h-80 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        {project && <div className="mb-3 flex justify-end"><button type="button" disabled={busy} onClick={() => { setError(''); setRemoveTarget(project); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300 dark:hover:bg-rose-950/40"><Trash2 className="h-4 w-4" />{tr('حذف المشروع', 'Remove project')}</button></div>}
        {!project ? <div className="grid min-h-72 place-items-center text-center"><div><div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-blue-700"><ClipboardList className="h-6 w-6" /></div><h2 className="mt-4 font-bold text-slate-800 dark:text-white">{tr('اختر مشروعًا', 'Choose a project')}</h2><p className="mt-1 text-sm text-slate-500">{tr('افتح مشروعًا لمتابعة تفاصيله وتحديثاته.', 'Open a project to see its details and updates.')}</p></div></div> : <>
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-5 dark:border-slate-700"><div className="min-w-0"><p className="text-xs font-semibold text-blue-700">{tr('تفاصيل المشروع', 'PROJECT DETAILS')}</p><h2 className="mt-1 break-words text-xl font-bold text-slate-900 dark:text-white">{project.title}</h2><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600 dark:text-slate-300">{project.description || tr('لا يوجد وصف للمشروع.', 'No project description.')}</p></div><button type="button" onClick={() => openEditor(project)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200"><Pencil className="h-3.5 w-3.5" />{tr('تعديل التفاصيل', 'Edit details')}</button></div>
          <div className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-4"><div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800"><label className="text-xs text-slate-500">{tr('الحالة', 'Status')}<select aria-label={tr('حالة المشروع', 'Project status')} value={project.status} disabled={busy} onChange={(e) => void changeStatus(e.target.value as Status)} className="mt-1 block w-full rounded-md border border-slate-200 bg-white p-2 text-sm font-semibold text-slate-800 disabled:opacity-60">{statuses.map((s) => <option key={s} value={s}>{statusLabels[s][isRtl ? 0 : 1]}</option>)}</select></label></div><div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800"><span className="text-xs text-slate-500">{tr('المسؤول', 'Owner')}</span><p className="mt-2 break-words text-sm font-semibold text-slate-900 dark:text-white">{memberName(project.owner_id)}</p></div><div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800"><span className="text-xs text-slate-500">{tr('الأولوية', 'Priority')}</span><p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">{project.priority ? priorityLabels[project.priority][isRtl ? 0 : 1] : tr('غير محددة', 'Not specified')}</p></div><div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800"><span className="text-xs text-slate-500">{tr('نسبة الإنجاز', 'Progress')}</span><p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">{project.progress_percent == null ? tr('غير محددة', 'Not specified') : `${project.progress_percent}%`}</p>{project.progress_percent != null && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-blue-600" style={{ width: `${project.progress_percent}%` }} /></div>}</div></div>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-600 dark:text-slate-300"><span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-slate-400" />{tr('البداية', 'Start')}: {project.start_date || '—'}</span><span>{tr('النهاية', 'End')}: {project.end_date || '—'}</span>{overdue(project) && <span className="font-bold text-rose-700">{tr('تجاوز الموعد المحدد', 'Past due date')}</span>}<span>{tr('أنشأه', 'Created by')}: {memberName(project.created_by)}</span><span>{tr('آخر تعديل', 'Last updated')}: {formatDateTime(project.updated_at)}</span></div>
          <div className="mt-5 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2 dark:border-slate-700">
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800"><p className="text-xs text-slate-500">{tr('العميل', 'Client')}</p><p className="mt-1 break-words text-sm font-semibold text-slate-800 dark:text-slate-100">{project.client_name || tr('غير محدد', 'Not specified')}</p></div>
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800"><p className="text-xs text-slate-500">{tr('رقم أو مرجع المشروع', 'Project reference')}</p><p className="mt-1 break-words text-sm font-semibold text-slate-800 dark:text-slate-100">{project.project_reference || tr('غير محدد', 'Not specified')}</p></div>
            <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-3 dark:border-slate-700 dark:bg-slate-800"><p className="text-xs font-semibold text-blue-700 dark:text-blue-300">{tr('الخطوات التالية', 'Next steps')}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 dark:text-slate-200">{project.next_steps || tr('لم تُضف خطوات بعد.', 'No next steps added.')}</p></div>
            <div className="rounded-lg border border-amber-100 bg-amber-50/50 p-3 dark:border-slate-700 dark:bg-slate-800"><p className="text-xs font-semibold text-amber-800 dark:text-amber-300">{tr('المعوقات والمخاطر', 'Blockers and risks')}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 dark:text-slate-200">{project.risks || tr('لم تُضف معوقات بعد.', 'No blockers added.')}</p></div>
          </div>
          {detailLoading ? <p className="py-8 text-sm text-slate-500">{tr('جارٍ تحميل التفاصيل…', 'Loading details…')}</p> : <div className="mt-6 grid gap-6 border-t border-slate-100 pt-5 xl:grid-cols-2 dark:border-slate-700">
            <div><div className="flex items-center justify-between"><h3 className="font-bold text-slate-900 dark:text-white">{tr('تحديثات المشروع', 'Project updates')}</h3><span className="text-xs text-slate-500">{updates.length}</span></div><form onSubmit={sendUpdate} className="mt-3"><textarea value={updateText} maxLength={4000} onChange={(e) => setUpdateText(e.target.value)} rows={3} placeholder={tr('اكتب ما تم إنجازه أو الخطوة التالية…', 'Write progress or the next step…')} aria-label={tr('تحديث المشروع', 'Project update')} className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none" /><button disabled={busy || !updateText.trim()} type="submit" className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"><Send className="h-3.5 w-3.5" />{tr('نشر التحديث', 'Post update')}</button></form><div className="mt-4 max-h-80 space-y-4 overflow-y-auto">{updates.length ? updates.map((item) => <article key={item.id} className="border-s-2 border-blue-200 ps-3"><div className="flex flex-wrap justify-between gap-1 text-xs text-slate-500"><span className="font-semibold text-slate-700 dark:text-slate-200">{memberName(item.author_id)}</span><time dateTime={item.created_at}>{formatDateTime(item.created_at)}</time></div><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 dark:text-slate-300">{item.body}</p></article>) : <p className="rounded-lg bg-slate-50 p-4 text-xs text-slate-500 dark:bg-slate-800">{tr('لا توجد تحديثات بعد.', 'No updates yet.')}</p>}</div></div>
            <div><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-900 dark:text-white">{tr('ملفات المشروع', 'Project files')} <span className="text-xs font-normal text-slate-500">({attachments.length})</span></h3><button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-blue-200 px-3 text-xs font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50"><UploadCloud className="h-4 w-4" />{tr('رفع ملف', 'Upload file')}</button><input ref={fileInput} type="file" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; void upload(file); }} /></div><p className="mt-1 text-xs text-slate-500">{tr('حتى 25 ميجابايت للملف.', 'Up to 25 MB per file.')}</p><ul className="mt-3 space-y-2">{attachments.length ? attachments.map((item) => <li key={item.id}><button type="button" onClick={() => void openFile(item)} className="flex w-full items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-start hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800"><FileText className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" /><span className="min-w-0 flex-1"><span className="block break-all text-sm font-semibold text-slate-700 dark:text-slate-200">{item.file_name}</span><span className="mt-1 block text-xs text-slate-500">{(item.size_bytes / 1048576).toFixed(2)} MB · {memberName(item.uploaded_by)} · {formatDateTime(item.created_at)}</span></span><ArrowDownToLine className="h-4 w-4 shrink-0 text-slate-500" /></button></li>) : <li className="rounded-lg border border-dashed border-slate-200 p-4 text-xs text-slate-500">{tr('لم تُرفع ملفات بعد.', 'No files uploaded yet.')}</li>}</ul></div>
          </div>}
        </>}
      </section>
    </div>
    {removeTarget && <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/60 p-4" onKeyDown={(event) => { if (event.key === 'Escape' && !busy) setRemoveTarget(null); }}><div role="alertdialog" aria-modal="true" aria-labelledby="pm-remove-title" aria-describedby="pm-remove-description" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900"><h2 id="pm-remove-title" className="text-lg font-bold text-slate-900 dark:text-white">{tr('حذف المشروع؟', 'Remove project?')}</h2><p className="mt-2 break-words font-semibold text-slate-700 dark:text-slate-200">{removeTarget.title}</p><p id="pm-remove-description" className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">{tr('سيختفي من قائمة المشاريع. تقدر تسترجعه بتفاصيله وملفاته من المشاريع المحذوفة.', 'It will leave the projects list. You can restore it with its details and files from Removed projects.')}</p>{error && <p role="alert" className="mt-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}<div className="mt-6 flex gap-3"><button type="button" disabled={busy} onClick={() => void changeArchived(removeTarget, true)} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-rose-700 px-4 text-sm font-bold text-white hover:bg-rose-800 disabled:opacity-50">{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}{tr('حذف المشروع', 'Remove project')}</button><button type="button" autoFocus disabled={busy} onClick={() => setRemoveTarget(null)} className="min-h-11 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200">{tr('إلغاء', 'Cancel')}</button></div></div></div>}
    {showCreate && <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-slate-950/60 p-4"><form onSubmit={saveProject} role="dialog" aria-modal="true" aria-labelledby="pm-create-title" className="my-auto w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900"><div className="flex items-center justify-between gap-4"><div><p className="text-xs font-semibold text-blue-700">PM</p><h2 id="pm-create-title" className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{editingId ? tr('تعديل المشروع', 'Edit project') : tr('مشروع جديد', 'New project')}</h2></div><button type="button" onClick={() => setShowCreate(false)} aria-label={tr('إغلاق', 'Close')} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button></div>
      <div className="mt-5 space-y-4"><label className="block text-xs font-bold text-slate-700 dark:text-slate-200">{tr('اسم المشروع', 'Project name')}<input required maxLength={200} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className={fieldClass} /></label><label className="block text-xs font-bold text-slate-700 dark:text-slate-200">{tr('الوصف', 'Description')}<textarea maxLength={5000} rows={3} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className={`${fieldClass} p-3`} /></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-bold text-slate-700 dark:text-slate-200">{tr('تاريخ البداية', 'Start date')}<input type="date" value={draft.start_date} onChange={(e) => setDraft({ ...draft, start_date: e.target.value })} className={fieldClass} /></label><label className="text-xs font-bold text-slate-700 dark:text-slate-200">{tr('تاريخ النهاية', 'End date')}<input type="date" min={draft.start_date || undefined} value={draft.end_date} onChange={(e) => setDraft({ ...draft, end_date: e.target.value })} className={fieldClass} /></label><label className="text-xs font-bold text-slate-700 dark:text-slate-200">{tr('المسؤول عن المشروع', 'Project owner')}<select value={draft.owner_id} onChange={(e) => setDraft({ ...draft, owner_id: e.target.value })} className={fieldClass}><option value="">{tr('غير محدد', 'Not specified')}</option>{members.map((member) => <option key={member.id} value={member.id}>{isRtl ? member.name_ar : member.name_en}</option>)}</select></label><label className="text-xs font-bold text-slate-700 dark:text-slate-200">{tr('الأولوية', 'Priority')}<select value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value as Priority | '' })} className={fieldClass}><option value="">{tr('غير محددة', 'Not specified')}</option>{priorities.map((p) => <option key={p} value={p}>{priorityLabels[p][isRtl ? 0 : 1]}</option>)}</select></label><label className="text-xs font-bold text-slate-700 dark:text-slate-200">{tr('الحالة', 'Status')}<select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as Status })} className={fieldClass}>{statuses.map((s) => <option key={s} value={s}>{statusLabels[s][isRtl ? 0 : 1]}</option>)}</select></label><label className="text-xs font-bold text-slate-700 dark:text-slate-200">{tr('نسبة الإنجاز %', 'Progress %')}<input type="number" min="0" max="100" step="1" value={draft.progress_percent} onChange={(e) => setDraft({ ...draft, progress_percent: e.target.value })} placeholder={tr('اختياري', 'Optional')} className={fieldClass} /></label></div></div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-xs font-bold text-slate-700 dark:text-slate-200">{tr('العميل', 'Client')}<input maxLength={200} value={draft.client_name} onChange={(e) => setDraft({ ...draft, client_name: e.target.value })} className={fieldClass} /></label>
        <label className="text-xs font-bold text-slate-700 dark:text-slate-200">{tr('مرجع المشروع', 'Project reference')}<input maxLength={100} value={draft.project_reference} onChange={(e) => setDraft({ ...draft, project_reference: e.target.value })} className={fieldClass} /></label>
        <label className="text-xs font-bold text-slate-700 dark:text-slate-200 sm:col-span-2">{tr('الخطوات التالية', 'Next steps')}<textarea maxLength={5000} rows={3} value={draft.next_steps} onChange={(e) => setDraft({ ...draft, next_steps: e.target.value })} className={`${fieldClass} p-3`} /></label>
        <label className="text-xs font-bold text-slate-700 dark:text-slate-200 sm:col-span-2">{tr('المعوقات والمخاطر', 'Blockers and risks')}<textarea maxLength={5000} rows={3} value={draft.risks} onChange={(e) => setDraft({ ...draft, risks: e.target.value })} className={`${fieldClass} p-3`} /></label>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}<div className="mt-6 flex flex-wrap gap-2"><button type="submit" disabled={busy || !draft.title.trim()} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-bold text-white disabled:opacity-50">{busy && <LoaderCircle className="h-4 w-4 animate-spin" />}{editingId ? tr('حفظ التعديلات', 'Save changes') : tr('إنشاء المشروع', 'Create project')}</button><button type="button" onClick={() => setShowCreate(false)} className="rounded-lg px-4 text-sm font-semibold text-slate-500">{tr('إلغاء', 'Cancel')}</button></div>
    </form></div>}
  </div>;
};
