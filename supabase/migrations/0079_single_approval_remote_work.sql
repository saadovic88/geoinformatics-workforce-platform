-- Extend the global single-signature rule to approved off-site work.
-- No signatures, attendance punches, vacation balances or history are deleted.
begin;
do $migration$
declare definition text; updated_definition text; start_at integer; end_at integer;
begin
  select pg_get_functiondef('public.transition_company_leave(text,text,text)'::regprocedure) into definition;
  if position('single_request_approval_all_types_v2' in definition) > 0 then return; end if;
  start_at := strpos(definition, 'if request_payload->>''leaveType'' in (''annual'',''casual'',''sick'',''emergency'',''unpaid''');
  if start_at = 0 then
    start_at := strpos(definition, 'if not exists (select 1 from jsonb_array_elements(next_steps) step where step->>''status'' <> ''approved'') then');
  end if;
  if start_at = 0 then raise exception 'Cannot locate installed approval block.'; end if;
  end_at := strpos(substr(definition, start_at), 'was_approved :=');
  if end_at = 0 then raise exception 'Cannot locate ledger boundary.'; end if;
  updated_definition := substr(definition, 1, start_at - 1) ||
    '-- single_request_approval_all_types_v2
    if exists (select 1 from jsonb_array_elements(next_steps) step where step->>''status'' = ''approved'') then
      next_status := ''approved'';
    elsif exists (select 1 from jsonb_array_elements(next_steps) step where step->>''status'' = ''rejected'') then
      next_status := ''rejected'';
    else next_status := ''pending_approval'';
    end if;
    ' || substr(definition, start_at + end_at - 1);
  execute updated_definition;
end;
$migration$;
-- Work arrangements never touch the vacation ledger. Preserve existing signatures.
update public.company_data_documents
set payload = jsonb_set(payload, '{status}', '"approved"'::jsonb)
where kind = 'leave_request' and not is_archived
  and payload->>'leaveType' in ('wfh','external_site')
  and payload->>'status' = 'partially_approved'
  and exists (select 1 from jsonb_array_elements(payload->'approvalSteps') step where step->>'status' = 'approved');

commit;
