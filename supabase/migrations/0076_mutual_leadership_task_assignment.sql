-- Allow Badr and Amr to assign tasks to each other, retaining existing routes.
-- No records or employee roles are changed.
create or replace function public.can_create_team_task(task_payload jsonb)
returns boolean language sql stable security definer set search_path = public as $$
  select (
    task_payload->>'creatorId' = auth.uid()::text
    and jsonb_typeof(task_payload->'assigneeIds') = 'array'
    and jsonb_array_length(task_payload->'assigneeIds') > 0
    and not exists (
      select 1 from jsonb_array_elements_text(task_payload->'assigneeIds') a(id)
      where not exists (select 1 from public.profiles p where p.id::text = a.id and p.status = 'active')
    )
    and exists (select 1 from public.profiles actor where actor.id = auth.uid() and actor.status = 'active' and (
      actor.role_id = 'sys_admin'
      or (lower(actor.email) = 'm.badawy@geoinformatics.com' and not exists (select 1 from jsonb_array_elements_text(task_payload->'assigneeIds') a(id) join public.profiles p on p.id::text = a.id where lower(p.email) not in ('badr.ibrahim@geoinformatics.com','amr.soghayar@geoinformatics.com')))
      or (lower(actor.email) in ('badr.ibrahim@geoinformatics.com','amr.soghayar@geoinformatics.com','sherif.younes@geoinformatics.com') and not exists (
        select 1 from jsonb_array_elements_text(task_payload->'assigneeIds') a(id)
        where (lower(actor.email) = 'sherif.younes@geoinformatics.com' and a.id = auth.uid()::text)
          or not (exists (select 1 from public.profiles peer where peer.id::text = a.id and ((lower(actor.email) = 'badr.ibrahim@geoinformatics.com' and lower(peer.email) = 'amr.soghayar@geoinformatics.com') or (lower(actor.email) = 'amr.soghayar@geoinformatics.com' and lower(peer.email) = 'badr.ibrahim@geoinformatics.com'))) or exists (select 1 from public.employee_operational_departments d where d.employee_id::text = a.id and d.department_key = any (case when lower(actor.email) = 'badr.ibrahim@geoinformatics.com' then array['gis','remote_sensing'] when lower(actor.email) = 'amr.soghayar@geoinformatics.com' then array['business','administration'] else array['remote_sensing'] end)))
      ))
    ))
  );
$$;
revoke all on function public.can_create_team_task(jsonb) from public;
grant execute on function public.can_create_team_task(jsonb) to authenticated;
