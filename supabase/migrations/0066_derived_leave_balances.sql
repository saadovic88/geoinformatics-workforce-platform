-- Read balances from the stored opening allocation and live request states.
-- This function never mutates balances or request history.
create or replace function public.get_calculated_leave_balances()
returns table("employeeId" uuid, "leaveType" text, entitlement numeric, used numeric, pending numeric, remaining numeric, "carriedOver" numeric, unit text)
language sql stable security definer set search_path = public as $$
  select b.employee_id, b.leave_type, b.entitlement,
    b.used + coalesce(sum(case when d.payload->>'status' = 'approved' then (d.payload->>'durationUnits')::numeric else 0 end), 0),
    b.pending + coalesce(sum(case when d.payload->>'status' in ('pending_approval','partially_approved') then (d.payload->>'durationUnits')::numeric else 0 end), 0),
    greatest(0::numeric, b.entitlement + b.carried_over - b.used - b.pending
      - coalesce(sum(case when d.payload->>'status' in ('approved','pending_approval','partially_approved') then (d.payload->>'durationUnits')::numeric else 0 end), 0)),
    b.carried_over, b.unit
  from public.leave_balances b
  left join public.company_data_documents d on d.kind = 'leave_request' and not d.is_archived
    and d.owner_id = b.employee_id and d.payload->>'leaveType' = b.leave_type
    and coalesce(d.payload->>'durationUnits','') ~ '^\d+(\.\d+)?$'
  where auth.uid() is not null and (b.employee_id = auth.uid() or public.is_privileged())
    and b.leave_type in ('annual','casual','sick','emergency')
  group by b.employee_id,b.leave_type,b.entitlement,b.used,b.pending,b.carried_over,b.unit;
$$;
revoke all on function public.get_calculated_leave_balances() from public;
grant execute on function public.get_calculated_leave_balances() to authenticated;
