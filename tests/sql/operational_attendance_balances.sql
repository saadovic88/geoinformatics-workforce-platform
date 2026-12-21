begin;
do $$
declare actor uuid; b record; result_row record; expected_used numeric; expected_pending numeric; checked integer := 0;
begin
 select id into actor from public.profiles where lower(email)='m.badawy@geoinformatics.com' and status='active';
 if actor is null then raise exception 'Verification actor unavailable'; end if;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 if exists(select 1 from public.get_calculated_leave_balances() where "leaveType" not in ('annual','casual','sick','emergency')) then
   raise exception 'Work arrangements or permissions leaked into vacation balances';
 end if;
 for b in select * from public.leave_balances where leave_type in ('annual','casual','sick','emergency') loop
   select b.used + coalesce(sum(case when payload->>'status'='approved' then (payload->>'durationUnits')::numeric else 0 end),0),
     b.pending + coalesce(sum(case when payload->>'status' in ('pending_approval','partially_approved') then (payload->>'durationUnits')::numeric else 0 end),0)
   into expected_used, expected_pending
   from public.company_data_documents where kind='leave_request' and not is_archived and owner_id=b.employee_id
     and payload->>'leaveType'=b.leave_type and coalesce(payload->>'durationUnits','') ~ '^\d+(\.\d+)?$';
   select * into result_row from public.get_calculated_leave_balances() where "employeeId"=b.employee_id and "leaveType"=b.leave_type;
   if not found then raise exception 'Missing balance'; end if;
   if result_row.used is distinct from expected_used or result_row.pending is distinct from expected_pending
     or result_row.remaining is distinct from greatest(0::numeric,b.entitlement+b.carried_over-expected_used-expected_pending) then
     raise exception 'Live balance does not match active request states';
   end if;
   checked := checked + 1;
 end loop;
 if checked=0 then raise exception 'No balances available to verify'; end if;
 if not exists(select 1 from pg_trigger where tgname='guard_operational_staff_targets' and tgenabled<>'D') then
   raise exception 'Operational staff target trigger is not active';
 end if;
end;
$$;
rollback;
select 'PASS: live vacation balances match request states; permissions and remote work excluded; no employee records modified' as result;
