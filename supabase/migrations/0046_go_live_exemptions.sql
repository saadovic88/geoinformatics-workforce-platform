-- Exclude designated executive/observer accounts from personal KPI and
-- attendance. This does not change the CEO's authority to evaluate Badr/Amr.
create or replace function public.guard_exempt_employee_records()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind in ('attendance', 'kpi') and exists (
    select 1 from public.profiles p where p.id = new.owner_id
      and lower(p.email) in ('m.badawy@geoinformatics.com', 'm.omar@geoinformatics.com', 'dr.ghada@geoinformatics.com')
  ) then raise exception 'This account is exempt from attendance and personal KPI.'; end if;
  return new;
end;
$$;
drop trigger if exists guard_exempt_employee_records on public.company_data_documents;
create trigger guard_exempt_employee_records before insert or update of payload, owner_id, kind on public.company_data_documents
for each row execute function public.guard_exempt_employee_records();
