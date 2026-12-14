-- Preserve existing projects: unspecified fields are NULL, not invented values.
alter table public.pm_projects
  add column if not exists owner_id uuid references public.profiles(id),
  add column if not exists priority text constraint pm_project_priority_valid
    check (priority is null or priority in ('low', 'medium', 'high', 'urgent')),
  add column if not exists progress_percent smallint constraint pm_project_progress_valid
    check (progress_percent is null or progress_percent between 0 and 100);

-- Restrict project owners to the same six active, confirmed PM room members.
-- Existing assignments remain valid when a member is later deactivated; they
-- cannot be assigned again until they are active and confirmed.
create or replace function public.guard_pm_project_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.owner_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id then return new; end if;
  if not exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = new.owner_id and p.status = 'active' and u.email_confirmed_at is not null
      and lower(u.email) in ('m.badawy@geoinformatics.com', 'amr.soghayar@geoinformatics.com',
        'badr.ibrahim@geoinformatics.com', 'ahmed.salah@geoinformatics.com',
        'sherif.younes@geoinformatics.com', 'saad.barghouth@geoinformatics.com')
  ) then raise exception 'Project owner must be an active PM room member.'; end if;
  return new;
end;
$$;
drop trigger if exists guard_pm_project_owner on public.pm_projects;
create trigger guard_pm_project_owner before insert or update of owner_id on public.pm_projects
for each row execute function public.guard_pm_project_owner();
