-- Extend the installed authoritative workflow without replacing its approval
-- routes, retained history or balance protections.
do $migration$
declare definition text; updated_definition text;
begin
  select pg_get_functiondef('public.transition_company_leave(text,text,text)'::regprocedure) into definition;
  if position('A rejection reason is required.' in definition) > 0 and position('Comment: ' in definition) > 0 then return; end if;
  updated_definition := replace(definition,
    'if next_decision not in (''approved'', ''rejected'') then raise exception ''Invalid leave decision.''; end if;',
    'if next_decision not in (''approved'', ''rejected'') then raise exception ''Invalid leave decision.''; end if;
     if next_decision = ''rejected'' and length(trim(coalesce(decision_note, ''''))) = 0 then
       raise exception ''A rejection reason is required.'';
     end if;
     if length(coalesce(decision_note, '''')) > 2000 then raise exception ''Decision note is too long.''; end if;');
  if updated_definition = definition then raise exception 'Cannot safely extend the leave decision guard.'; end if;
  definition := updated_definition;
  updated_definition := replace(definition,
    '''messageEn'', coalesce(actor_name, ''An approver'') || '' recorded '' || next_decision || ''. Current status: '' || next_status || ''.'',',
    '''messageEn'', coalesce(actor_name, ''An approver'') || '' recorded '' || next_decision || ''. Current status: '' || next_status || ''.'' || case when nullif(trim(decision_note), '''') is not null then '' Comment: '' || trim(decision_note) else '''' end,');
  if updated_definition = definition then raise exception 'Cannot safely extend the English leave notification.'; end if;
  definition := updated_definition;
  updated_definition := replace(definition,
    '''messageAr'', ''تم تسجيل قرار '' || case when next_decision = ''approved'' then ''الموافقة'' else ''الرفض'' end || '' على طلب الإجازة. الحالة الحالية: '' || next_status || ''.'',',
    '''messageAr'', ''تم تسجيل قرار '' || case when next_decision = ''approved'' then ''الموافقة'' else ''الرفض'' end || '' على طلبك. الحالة الحالية: '' || next_status || ''.'' || case when nullif(trim(decision_note), '''') is not null then '' التعليق: '' || trim(decision_note) else '''' end,');
  if updated_definition = definition then raise exception 'Cannot safely extend the Arabic leave notification.'; end if;
  definition := updated_definition;
  updated_definition := replace(definition,
    '''actionUrl'', ''leave:'' || request_document_id',
    '''actionUrl'', case when request_payload->>''leaveType'' in (''late_arrival'', ''early_leave'', ''short_hourly'') then ''permission:'' when request_payload->>''leaveType'' in (''wfh'', ''external_site'') then ''remote:'' else ''leave:'' end || request_document_id');
  if updated_definition = definition then raise exception 'Cannot safely extend leave notification routing.'; end if;
  execute updated_definition;
end;
$migration$;
