-- Go-live reset: retain pre-launch operational records for audit, but remove
-- them from all live user views. Configuration (zones, schedules, holidays)
-- is intentionally kept active.

alter table public.company_data_documents
  add column if not exists is_archived boolean not null default false,
  add column if not exists archived_at timestamptz,
  add column if not exists archive_reason text;

create index if not exists company_data_documents_live_idx
  on public.company_data_documents(kind, updated_at desc)
  where is_archived = false;

update public.company_data_documents
set is_archived = true,
    archived_at = now(),
    archive_reason = 'Pre-go-live demo reset'
where is_archived = false
  and kind in ('attendance', 'leave_request', 'leave_balance', 'task', 'kpi', 'notification', 'audit');
