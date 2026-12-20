-- A removed project remains recoverable with its files, updates and history.
alter table public.pm_projects
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references public.profiles(id);

create or replace function public.guard_pm_project_archive()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op='INSERT' then
    if new.archived_at is not null or new.archived_by is not null then
      raise exception 'New projects cannot be archived.';
    end if;
    return new;
  end if;
  if old.archived_at is not null and new.archived_at is not null then
    raise exception 'Restore the project before editing it.';
  end if;
  if old.archived_at is null and new.archived_at is not null then
    new.archived_at:=now(); new.archived_by:=auth.uid();
  else
    new.archived_at:=null; new.archived_by:=null;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_pm_project_archive() from public,anon,authenticated;
drop trigger if exists guard_pm_project_archive on public.pm_projects;
create trigger guard_pm_project_archive before insert or update on public.pm_projects
for each row execute function public.guard_pm_project_archive();

create or replace function public.set_pm_project_archived(project_id uuid, archive_project boolean, expected_updated_at timestamptz)
returns public.pm_projects language plpgsql security definer set search_path=public as $$
declare project public.pm_projects%rowtype;
begin
  if auth.uid() is null or not public.is_pm_room_member() then raise exception 'PM room access is required.'; end if;
  select * into project from public.pm_projects p where p.id=project_id for update;
  if not found then raise exception 'Project not found.'; end if;
  if expected_updated_at is null or project.updated_at is distinct from expected_updated_at then
    raise exception 'Project changed. Refresh before trying again.';
  end if;
  if archive_project is null then raise exception 'Archive choice is required.'; end if;
  if (project.archived_at is not null)=archive_project then return project; end if;
  update public.pm_projects p set archived_at=case when archive_project then now() else null end
    where p.id=project_id returning * into project;
  return project;
end;
$$;
revoke all on function public.set_pm_project_archived(uuid,boolean,timestamptz) from public,anon;
grant execute on function public.set_pm_project_archived(uuid,boolean,timestamptz) to authenticated;

-- Serialize child writes with archive/restore; never discard a saved child.
create or replace function public.guard_pm_active_project_child()
returns trigger language plpgsql security definer set search_path=public as $$
declare archived timestamptz;
begin
  select p.archived_at into archived from public.pm_projects p where p.id=new.project_id for update;
  if not found or archived is not null then raise exception 'Restore the project before adding updates or files.'; end if;
  return new;
end;
$$;
revoke all on function public.guard_pm_active_project_child() from public,anon,authenticated;
drop trigger if exists guard_pm_active_project_child on public.pm_project_updates;
create trigger guard_pm_active_project_child before insert on public.pm_project_updates
for each row execute function public.guard_pm_active_project_child();
drop trigger if exists guard_pm_active_project_child on public.pm_project_attachments;
create trigger guard_pm_active_project_child before insert on public.pm_project_attachments
for each row execute function public.guard_pm_active_project_child();
drop policy if exists "pm files members upload" on storage.objects;
create policy "pm files members upload" on storage.objects for insert to authenticated
with check (bucket_id='pm-project-files' and public.is_pm_room_member()
  and exists(select 1 from public.pm_projects p where p.id::text=(storage.foldername(name))[1] and p.archived_at is null));

-- The envelope is committed together with the assignment. Migration 0070
-- queues the same envelope for Web Push, independently of the browser.
create or replace function public.deliver_pm_assignment(project public.pm_projects)
returns void language plpgsql security definer set search_path=public as $$
declare notification_id text:='pm-assignment-'||gen_random_uuid()::text;
begin
  if project.owner_id is null or project.archived_at is not null then return; end if;
  if not exists(select 1 from public.profiles where id=project.owner_id and status='active') then return; end if;
  insert into public.company_data_documents(kind,document_id,owner_id,payload)
  values('notification',notification_id,project.owner_id,jsonb_build_object(
    'id',notification_id,'userId',project.owner_id::text,'createdBy',coalesce(auth.uid(),project.created_by)::text,
    'titleEn','Project assigned to you','titleAr','تم تكليفك بمشروع',
    'messageEn','You are responsible for the project: '||project.title,
    'messageAr','أنت المسؤول عن مشروع: '||project.title,
    'type','system','priority','medium','isRead',false,'createdAt',now(),
    'actionUrl','pm_room:'||project.id::text,'pmProjectId',project.id::text,'event','pm_assignment'));
end;
$$;
revoke all on function public.deliver_pm_assignment(public.pm_projects) from public,anon,authenticated;

create or replace function public.notify_pm_project_assignment()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op='INSERT' then
    perform public.deliver_pm_assignment(new);
  elsif new.owner_id is distinct from old.owner_id then
    perform public.deliver_pm_assignment(new);
  end if;
  return new;
end;
$$;
revoke all on function public.notify_pm_project_assignment() from public,anon,authenticated;
drop trigger if exists notify_pm_project_assignment on public.pm_projects;
create trigger notify_pm_project_assignment after insert or update of owner_id on public.pm_projects
for each row execute function public.notify_pm_project_assignment();

-- Repair assignments created before notifications existed, once per current
-- owner. Re-running this migration does not repeat those notifications.
do $$
declare project public.pm_projects%rowtype;
begin
  for project in select p.* from public.pm_projects p
    where p.owner_id is not null and p.archived_at is null and not exists(
      select 1 from public.company_data_documents n where n.kind='notification'
        and n.payload->>'event'='pm_assignment' and n.payload->>'pmProjectId'=p.id::text
        and n.owner_id=p.owner_id)
  loop perform public.deliver_pm_assignment(project); end loop;
end;
$$;
