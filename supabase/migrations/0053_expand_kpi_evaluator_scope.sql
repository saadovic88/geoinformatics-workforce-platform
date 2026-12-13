-- Broaden Badr and Amr's evaluation scope while retaining the CEO and observer exemptions.
create or replace function public.can_manage_kpi_for(target_employee_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles actor
    join public.profiles target on target.id = target_employee_id and target.status = 'active'
    where actor.id = auth.uid() and actor.status = 'active'
      and lower(target.email) not in ('m.badawy@geoinformatics.com', 'm.omar@geoinformatics.com', 'dr.ghada@geoinformatics.com')
      and (
        actor.role_id = 'sys_admin'
        or lower(actor.email) in ('badr.ibrahim@geoinformatics.com', 'amr.soghayar@geoinformatics.com')
        or (lower(actor.email) = 'm.badawy@geoinformatics.com'
          and lower(target.email) in ('badr.ibrahim@geoinformatics.com', 'amr.soghayar@geoinformatics.com'))
      )
  );
$$;
revoke all on function public.can_manage_kpi_for(uuid) from public;
grant execute on function public.can_manage_kpi_for(uuid) to authenticated;
