-- Update future requests: Badr -> Amr + CEO; Amr -> Badr + CEO.
-- Existing request decisions and approval steps are retained unchanged.
create or replace function public.get_leave_approvers_for_current_user()
returns table (id uuid, name_en text) language sql stable security definer set search_path = public as $$
  with requester as (select id, lower(email) as email from public.profiles where id = auth.uid() and status = 'active'),
  required as (select unnest(case
    when exists (select 1 from requester where email = 'badr.ibrahim@geoinformatics.com') then array['amr.soghayar@geoinformatics.com','m.badawy@geoinformatics.com']
    when exists (select 1 from requester where email = 'amr.soghayar@geoinformatics.com') then array['badr.ibrahim@geoinformatics.com','m.badawy@geoinformatics.com']
    when exists (select 1 from requester where email in ('m.badawy@geoinformatics.com','m.omar@geoinformatics.com','dr.ghada@geoinformatics.com','platform.admin@geoinformatics.invalid')) then array[]::text[]
    when exists (select 1 from requester r join public.employee_operational_departments d on d.employee_id = r.id where d.department_key = 'gis') then array['badr.ibrahim@geoinformatics.com','amr.soghayar@geoinformatics.com']
    when exists (select 1 from requester r join public.employee_operational_departments d on d.employee_id = r.id where d.department_key = 'remote_sensing') then array['badr.ibrahim@geoinformatics.com','amr.soghayar@geoinformatics.com','sherif.younes@geoinformatics.com']
    else array[]::text[] end) as email)
  select p.id, p.name_en from public.profiles p join required r on lower(p.email) = r.email
  where p.status = 'active' and p.id <> auth.uid() order by p.name_en;
$$;

create or replace function public.is_allowed_leave_approver(target_employee_id uuid, candidate_approver_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles r cross join public.profiles c
    where r.id = target_employee_id and c.id = candidate_approver_id and r.status = 'active' and c.status = 'active' and r.id <> c.id
      and case
        when lower(r.email) = 'badr.ibrahim@geoinformatics.com' then lower(c.email) in ('amr.soghayar@geoinformatics.com','m.badawy@geoinformatics.com')
        when lower(r.email) = 'amr.soghayar@geoinformatics.com' then lower(c.email) in ('badr.ibrahim@geoinformatics.com','m.badawy@geoinformatics.com')
        else (exists (select 1 from public.employee_operational_departments d where d.employee_id = r.id and d.department_key = 'gis') and lower(c.email) in ('badr.ibrahim@geoinformatics.com','amr.soghayar@geoinformatics.com'))
          or (exists (select 1 from public.employee_operational_departments d where d.employee_id = r.id and d.department_key = 'remote_sensing') and lower(c.email) in ('badr.ibrahim@geoinformatics.com','amr.soghayar@geoinformatics.com','sherif.younes@geoinformatics.com'))
      end);
$$;
revoke all on function public.get_leave_approvers_for_current_user() from public;
grant execute on function public.get_leave_approvers_for_current_user() to authenticated;
revoke all on function public.is_allowed_leave_approver(uuid,uuid) from public;
grant execute on function public.is_allowed_leave_approver(uuid,uuid) to authenticated;
