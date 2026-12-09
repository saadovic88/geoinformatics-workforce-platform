-- Repair for a pre-go-live archive where historical demo tasks contain dates
-- that predate the later date-integrity validation. We archive only metadata;
-- payloads are never changed or deleted.

alter table public.company_data_documents
  add column if not exists is_archived boolean not null default false,
  add column if not exists archived_at timestamptz,
  add column if not exists archive_reason text;

create index if not exists company_data_documents_live_idx
  on public.company_data_documents(kind, updated_at desc)
  where is_archived = false;

alter table public.company_data_documents disable trigger validate_company_leave_document;

update public.company_data_documents
set is_archived = true,
    archived_at = now(),
    archive_reason = 'Pre-go-live demo reset'
where is_archived = false
  and kind in ('attendance', 'leave_request', 'leave_balance', 'task', 'kpi', 'notification', 'audit');

alter table public.company_data_documents enable trigger validate_company_leave_document;
