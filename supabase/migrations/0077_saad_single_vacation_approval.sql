-- Only Saad's vacation requests need one existing signatory's approval.
-- Rejections still veto approval. No routes, balances or historical rows change.
do $migration$
declare definition text; updated_definition text;
begin
  select pg_get_functiondef('public.transition_company_leave(text,text,text)'::regprocedure) into definition;
  if position('saad.barghouth@geoinformatics.com' in definition) > 0 then return; end if;
  updated_definition := replace(definition,
    'if not exists (select 1 from jsonb_array_elements(next_steps) step where step->>''status'' <> ''approved'') then',
    'if request_payload->>''leaveType'' in (''annual'',''casual'',''sick'',''emergency'',''unpaid'')
      and exists (select 1 from public.profiles p where p.id = request_row.owner_id and lower(p.email) = ''saad.barghouth@geoinformatics.com'')
      and exists (select 1 from jsonb_array_elements(next_steps) step where step->>''status'' = ''approved'')
      and not exists (select 1 from jsonb_array_elements(next_steps) step where step->>''status'' = ''rejected'') then
      next_status := ''approved'';
    elsif not exists (select 1 from jsonb_array_elements(next_steps) step where step->>''status'' <> ''approved'') then');
  if updated_definition = definition then raise exception 'Cannot safely extend installed leave approval policy.'; end if;
  execute updated_definition;
end;
$migration$;
