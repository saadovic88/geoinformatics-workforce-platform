-- One assigned signatory approves vacation/hourly requests for every employee.
-- Existing signatories, self-approval restrictions, balances and history stay intact.
-- Works with or without migration 0077. No historical records are rewritten.
do $migration$
declare definition text; updated_definition text; start_at integer; end_at integer;
begin
  select pg_get_functiondef('public.transition_company_leave(text,text,text)'::regprocedure) into definition;
  if position('single_request_approval_for_all_v1' in definition) > 0 then return; end if;
  start_at := strpos(definition, 'if request_payload->>''leaveType'' in (''annual'',''casual'',''sick'',''emergency'',''unpaid'')');
  if start_at = 0 or position('saad.barghouth@geoinformatics.com' in definition) = 0 then
    start_at := strpos(definition, 'if not exists (select 1 from jsonb_array_elements(next_steps) step where step->>''status'' <> ''approved'') then');
  end if;
  if start_at = 0 then raise exception 'Cannot locate installed approval status block.'; end if;
  end_at := strpos(substr(definition, start_at), 'was_approved :=');
  if end_at = 0 then raise exception 'Cannot safely locate approval ledger boundary.'; end if;
  updated_definition := substr(definition, 1, start_at - 1) ||
    '-- single_request_approval_for_all_v1
    if request_payload->>''leaveType'' in (''annual'',''casual'',''sick'',''emergency'',''unpaid'',''late_arrival'',''early_leave'',''short_hourly'')
      and exists (select 1 from jsonb_array_elements(next_steps) step where step->>''status'' = ''approved'') then
      next_status := ''approved'';
    elsif not exists (select 1 from jsonb_array_elements(next_steps) step where step->>''status'' <> ''approved'') then
      next_status := ''approved'';
    elsif exists (select 1 from jsonb_array_elements(next_steps) step where step->>''status'' = ''rejected'') then
      next_status := ''rejected'';
    elsif exists (select 1 from jsonb_array_elements(next_steps) step where step->>''status'' = ''approved'') then
      next_status := ''partially_approved'';
    else next_status := ''pending_approval'';
    end if;
    ' || substr(definition, start_at + end_at - 1);
  execute updated_definition;
end;
$migration$;
