-- Transactional integration test: no employee action or notification is kept.
begin;
select set_config('request.jwt.claim.sub',id::text,true),
       set_config('request.jwt.claims',jsonb_build_object('sub',id,'role','authenticated')::text,true)
from public.profiles where lower(email)='saad.barghouth@geoinformatics.com' and status='active';
set local role authenticated;
do $$
declare test_id text:='audit-test-'||gen_random_uuid(); actor uuid:=auth.uid(); foreign_actor uuid; blocked boolean:=false;
begin
  if actor is null then raise exception 'Test employee unavailable.'; end if;
  select id into foreign_actor from public.list_pm_room_members() where id<>actor limit 1;
  insert into public.company_data_documents(kind,document_id,owner_id,payload)
  values('audit',test_id,actor,jsonb_build_object('id',test_id,'userId',actor::text,'action','CHECK_OUT','module','Attendance','details','Rollback-only save test'));
  if not exists(select 1 from public.company_data_documents where kind='audit' and document_id=test_id and owner_id=actor) then raise exception 'Employee cannot confirm their saved action audit.'; end if;
  begin
    insert into public.company_data_documents(kind,document_id,owner_id,payload)
    values('audit',test_id||'-forged',foreign_actor,jsonb_build_object('id',test_id||'-forged','userId',foreign_actor::text,'action','CHECK_OUT','module','Attendance'));
  exception when insufficient_privilege then blocked:=true; end;
  if not blocked then raise exception 'An employee could forge another employee audit.'; end if;
  blocked:=false;
  begin
    update public.company_data_documents set payload=payload||'{"details":"Forbidden edit"}'::jsonb
    where kind='audit' and document_id=test_id;
    if found then raise exception 'Audit update unexpectedly succeeded.'; end if;
    blocked:=true;
  exception when insufficient_privilege then blocked:=true; end;
  if not blocked then raise exception 'Audit append-only protection failed.'; end if;
end;
$$;
rollback;
select 'Employee action saved and confirmed; foreign audit and audit editing blocked; fixtures rolled back' as result;
