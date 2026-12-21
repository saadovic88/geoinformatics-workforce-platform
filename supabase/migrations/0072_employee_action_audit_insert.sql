-- Every employee action creates an audit envelope. Missing own-insert access
-- made ordinary check-out/permission actions show an unrelated unsaved error.
-- This grants append-only records for the signed-in employee, not other staff.
drop policy if exists "employees append own action audit" on public.company_data_documents;
create policy "employees append own action audit"
on public.company_data_documents for insert to authenticated
with check (
  kind='audit' and owner_id=auth.uid() and payload->>'userId'=auth.uid()::text
  and document_id=payload->>'id'
  and jsonb_typeof(payload)='object'
  and length(coalesce(payload->>'action','')) between 1 and 120
  and length(coalesce(payload->>'module','')) between 1 and 120
  and length(coalesce(payload->>'details',''))<=10000
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='active')
  and not public.is_read_only_observer()
);
-- Existing SELECT policies already allow employees to confirm their own row.
-- Existing UPDATE/DELETE policies and the recoverable history stay unchanged.
