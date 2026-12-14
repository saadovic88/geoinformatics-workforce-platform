-- Private project room, restricted to the six named participants.
create or replace function public.is_pm_room_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = auth.uid() and p.status = 'active' and u.email_confirmed_at is not null
      and lower(u.email) in ('m.badawy@geoinformatics.com', 'amr.soghayar@geoinformatics.com',
        'badr.ibrahim@geoinformatics.com', 'ahmed.salah@geoinformatics.com',
        'sherif.younes@geoinformatics.com', 'saad.barghouth@geoinformatics.com')
  );
$$;
revoke all on function public.is_pm_room_member() from public;
grant execute on function public.is_pm_room_member() to authenticated;

-- Only expose names and identifiers of the same six members to room members.
create or replace function public.list_pm_room_members()
returns table(id uuid, name_en text, name_ar text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name_en, p.name_ar from public.profiles p join auth.users u on u.id = p.id
  where public.is_pm_room_member() and p.status = 'active' and u.email_confirmed_at is not null
    and lower(u.email) in ('m.badawy@geoinformatics.com', 'amr.soghayar@geoinformatics.com',
      'badr.ibrahim@geoinformatics.com', 'ahmed.salah@geoinformatics.com',
      'sherif.younes@geoinformatics.com', 'saad.barghouth@geoinformatics.com');
$$;
revoke all on function public.list_pm_room_members() from public;
grant execute on function public.list_pm_room_members() to authenticated;

create table if not exists public.pm_projects (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 200),
  description text not null default '' check (length(description) <= 10000),
  status text not null default 'planned' check (status in ('planned','active','on_hold','completed')),
  start_date date, end_date date,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (start_date is null or end_date is null or end_date >= start_date)
);
create table if not exists public.pm_project_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.pm_projects(id),
  author_id uuid not null default auth.uid() references public.profiles(id),
  body text not null check (length(trim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);
create table if not exists public.pm_project_attachments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.pm_projects(id),
  uploaded_by uuid not null default auth.uid() references public.profiles(id),
  file_name text not null check (length(trim(file_name)) between 1 and 255),
  storage_path text not null unique,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  created_at timestamptz not null default now(),
  check (split_part(storage_path, '/', 1) = project_id::text)
);
create table if not exists public.pm_project_history (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.pm_projects(id),
  previous_data jsonb not null,
  changed_by uuid references public.profiles(id),
  changed_at timestamptz not null default now()
);
create index if not exists pm_updates_project_time_idx on public.pm_project_updates(project_id, created_at desc);
create index if not exists pm_attachments_project_time_idx on public.pm_project_attachments(project_id, created_at desc);

create or replace function public.guard_pm_project_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.id is distinct from old.id or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
    raise exception 'Project identity and author cannot be changed.';
  end if;
  insert into public.pm_project_history(project_id, previous_data, changed_by)
  values (old.id, to_jsonb(old), auth.uid());
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists guard_pm_project_update on public.pm_projects;
create trigger guard_pm_project_update before update on public.pm_projects for each row execute function public.guard_pm_project_update();

alter table public.pm_projects enable row level security;
alter table public.pm_project_updates enable row level security;
alter table public.pm_project_attachments enable row level security;
alter table public.pm_project_history enable row level security;
revoke all on public.pm_projects, public.pm_project_updates, public.pm_project_attachments, public.pm_project_history from anon, authenticated;
grant select, insert, update on public.pm_projects to authenticated;
grant select, insert on public.pm_project_updates, public.pm_project_attachments to authenticated;
grant select on public.pm_project_history to authenticated;
drop policy if exists "pm history members read" on public.pm_project_history;
create policy "pm history members read" on public.pm_project_history for select to authenticated using (public.is_pm_room_member());
drop policy if exists "pm projects members read" on public.pm_projects;
drop policy if exists "pm projects members insert" on public.pm_projects;
drop policy if exists "pm projects members update" on public.pm_projects;
drop policy if exists "pm updates members read" on public.pm_project_updates;
drop policy if exists "pm updates members insert" on public.pm_project_updates;
drop policy if exists "pm attachments members read" on public.pm_project_attachments;
drop policy if exists "pm attachments members insert" on public.pm_project_attachments;
create policy "pm projects members read" on public.pm_projects for select to authenticated using (public.is_pm_room_member());
create policy "pm projects members insert" on public.pm_projects for insert to authenticated with check (public.is_pm_room_member() and created_by = auth.uid());
create policy "pm projects members update" on public.pm_projects for update to authenticated using (public.is_pm_room_member()) with check (public.is_pm_room_member());
create policy "pm updates members read" on public.pm_project_updates for select to authenticated using (public.is_pm_room_member());
create policy "pm updates members insert" on public.pm_project_updates for insert to authenticated with check (public.is_pm_room_member() and author_id = auth.uid());
create policy "pm attachments members read" on public.pm_project_attachments for select to authenticated using (public.is_pm_room_member());
create policy "pm attachments members insert" on public.pm_project_attachments for insert to authenticated with check (public.is_pm_room_member() and uploaded_by = auth.uid());

insert into storage.buckets (id, name, public, file_size_limit)
values ('pm-project-files', 'pm-project-files', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = 26214400;
drop policy if exists "pm files members read" on storage.objects;
drop policy if exists "pm files members upload" on storage.objects;
create policy "pm files members read" on storage.objects for select to authenticated
using (bucket_id = 'pm-project-files' and public.is_pm_room_member());
create policy "pm files members upload" on storage.objects for insert to authenticated
with check (bucket_id = 'pm-project-files' and public.is_pm_room_member()
  and exists (select 1 from public.pm_projects p where p.id::text = (storage.foldername(name))[1]));
