begin;
do $$
declare actor uuid; system_actor uuid;
begin
  select id into actor from public.profiles where lower(email)='saad.barghouth@geoinformatics.com';
  select id into system_actor from public.profiles where lower(email)='platform.admin@geoinformatics.invalid' and status='active';
  if actor is null or system_actor is null then raise exception 'Test accounts unavailable.'; end if;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  if exists(select 1 from public.list_active_proxy_candidates() where id=system_actor) then raise exception 'Technical admin leaked into handover candidates.'; end if;
  if not exists(select 1 from public.list_active_proxy_candidates()) then raise exception 'Employee candidates disappeared.'; end if;
  perform set_config('request.jwt.claim.sub',system_actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',system_actor,'role','authenticated')::text,true);
  if not public.is_privileged() or not public.is_pm_room_member() or not public.is_password_administrator() or not public.is_cv_administrator() then
    raise exception 'Technical admin management access was lost.';
  end if;
end;
$$;
rollback;
select 'Technical account hidden from staffing choices; employee list and full administrator access preserved' as result;
