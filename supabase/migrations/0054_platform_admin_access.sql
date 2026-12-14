-- Dedicated platform administrator. Operational record deletion remains blocked.
create or replace function public.is_privileged() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'active' and lower(email) in (
    'm.badawy@geoinformatics.com', 'amr.soghayar@geoinformatics.com', 'badr.ibrahim@geoinformatics.com', 'platform.admin@geoinformatics.invalid'));
$$;
create or replace function public.is_cv_administrator() returns boolean language sql stable security definer set search_path = public as $$
  select public.is_privileged();
$$;
create or replace function public.is_password_administrator() returns boolean language sql stable security definer set search_path = public as $$
  select public.is_privileged();
$$;
create or replace function public.guard_exempt_employee_records() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind in ('attendance', 'kpi') and exists (select 1 from public.profiles p where p.id = new.owner_id
    and lower(p.email) in ('m.badawy@geoinformatics.com', 'm.omar@geoinformatics.com', 'dr.ghada@geoinformatics.com', 'platform.admin@geoinformatics.invalid')) then
    raise exception 'This account is exempt from attendance and personal KPI.';
  end if;
  return new;
end;
$$;
