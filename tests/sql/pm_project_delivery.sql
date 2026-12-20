-- Run in the Supabase SQL editor after 0071. Every fixture and pg_net request
-- rolls back; this does not notify employees or modify their projects.
begin;
select set_config('request.jwt.claim.sub',id::text,true),
       set_config('request.jwt.claims',jsonb_build_object('sub',id,'role','authenticated')::text,true)
from public.profiles where lower(email)='saad.barghouth@geoinformatics.com' and status='active';
set local role authenticated;
do $$
declare p public.pm_projects%rowtype; other_member uuid; original_actor uuid:=auth.uid(); blocked boolean:=false; count_before integer;
begin
  if original_actor is null then raise exception 'Test actor unavailable.'; end if;
  select id into other_member from public.list_pm_room_members() where id<>original_actor limit 1;
  if other_member is null then raise exception 'Second PM member unavailable.'; end if;
  insert into public.pm_projects(title,owner_id) values('Rollback-only PM delivery test',original_actor) returning * into p;
  if (select count(*) from public.company_data_documents where kind='notification' and payload->>'pmProjectId'=p.id::text and owner_id=original_actor)<>1 then
    raise exception 'Initial assignment notification missing.';
  end if;
  update public.pm_projects set description='An ordinary edit' where id=p.id returning * into p;
  if (select count(*) from public.company_data_documents where kind='notification' and payload->>'pmProjectId'=p.id::text)<>1 then
    raise exception 'Ordinary edit repeated an assignment notification.';
  end if;
  update public.pm_projects set owner_id=other_member where id=p.id returning * into p;
  -- A regular member cannot read another recipient's notification. Check it
  -- under that recipient's claims, keeping the authenticated database role.
  perform set_config('request.jwt.claim.sub',other_member::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',other_member,'role','authenticated')::text,true);
  if (select count(*) from public.company_data_documents where kind='notification' and payload->>'pmProjectId'=p.id::text and owner_id=other_member and payload->>'actionUrl'='pm_room:'||p.id::text)<>1 then
    raise exception 'Reassignment notification or destination missing.';
  end if;
  perform set_config('request.jwt.claim.sub',original_actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',original_actor,'role','authenticated')::text,true);
  insert into public.pm_project_updates(project_id,body) values(p.id,'This update must survive removal.');
  select * into p from public.set_pm_project_archived(p.id,true,p.updated_at);
  if p.archived_at is null or p.archived_by<>original_actor then raise exception 'Removal audit missing.'; end if;
  if (select count(*) from public.pm_project_updates where project_id=p.id)<>1 then raise exception 'Saved updates lost.'; end if;
  begin
    update public.pm_projects set title='Forbidden archived edit' where id=p.id;
  exception when others then blocked:=true; end;
  if not blocked then raise exception 'Archived edits were not blocked.'; end if;
  blocked:=false;
  begin
    insert into public.pm_project_updates(project_id,body) values(p.id,'Forbidden archived update');
  exception when others then blocked:=true; end;
  if not blocked then raise exception 'Archived child writes were not blocked.'; end if;
  select * into p from public.set_pm_project_archived(p.id,false,p.updated_at);
  if p.archived_at is not null or p.archived_by is not null then raise exception 'Restore failed.'; end if;
  perform set_config('request.jwt.claim.sub',other_member::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',other_member,'role','authenticated')::text,true);
  if (select count(*) from public.company_data_documents where kind='notification' and payload->>'pmProjectId'=p.id::text and owner_id=other_member)<>1 then
    raise exception 'Removal/restore repeated assignment notifications.';
  end if;
  perform set_config('request.jwt.claim.sub',original_actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',original_actor,'role','authenticated')::text,true);
  blocked:=false;
  begin
    perform public.set_pm_project_archived(p.id,true,p.updated_at-interval '1 second');
  exception when others then blocked:=true; end;
  if not blocked then raise exception 'Stale version was accepted.'; end if;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',true);
  blocked:=false;
  begin
    perform public.set_pm_project_archived(p.id,true,p.updated_at);
  exception when others then blocked:=true; end;
  if not blocked then raise exception 'Non-member archive accepted.'; end if;
end;
$$;
rollback;
select 'PM assignment, reassignment, archive, restore, retention and access checks passed; all fixtures rolled back' as result;
