-- Additional checks for document workflows. Existing records are retained.
create or replace function public.enforce_workflow_authorization()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  actor uuid := auth.uid();
  step jsonb;
  expected_count integer;
  actual_count integer;
begin
  -- Maintenance and migrations without an end-user session remain possible.
  if actor is null then return new; end if;

  if new.kind = 'kpi' then
    if new.owner_id is null or new.payload->>'employeeId' is distinct from new.owner_id::text
       or new.payload->>'evaluatorId' is distinct from actor::text
       or not public.can_manage_kpi_for(new.owner_id) then
      raise exception 'You are not authorised to evaluate this employee.';
    end if;
    if tg_op = 'UPDATE' and (old.owner_id is distinct from new.owner_id or old.payload->>'evaluatorId' is distinct from actor::text) then
      raise exception 'You cannot change another evaluator''s KPI record.';
    end if;
  end if;

  if new.kind = 'task' and tg_op = 'INSERT' and not public.can_create_team_task(new.payload) then
    raise exception 'You are not authorised to assign this task.';
  end if;
  if new.kind = 'task' and tg_op = 'UPDATE'
     and (new.payload->'comments' is distinct from old.payload->'comments' or new.payload->'attachments' is distinct from old.payload->'attachments')
     and old.payload->>'creatorId' is distinct from actor::text
     and not (coalesce(old.payload->'assigneeIds','[]'::jsonb) ? actor::text) then
    raise exception 'Only task participants may add comments or attachments.';
  end if;

  if new.kind = 'leave_request' and tg_op = 'INSERT' then
    if new.owner_id is distinct from actor or new.payload->>'employeeId' is distinct from actor::text
       or new.payload->>'status' is distinct from 'pending_approval'
       or jsonb_typeof(new.payload->'approvalSteps') is distinct from 'array' then
      raise exception 'Invalid leave request.';
    end if;
    select count(*) into expected_count from public.get_leave_approvers_for_current_user();
    select count(distinct value->>'approverId') into actual_count from jsonb_array_elements(new.payload->'approvalSteps');
    if expected_count = 0 or actual_count <> expected_count or jsonb_array_length(new.payload->'approvalSteps') <> expected_count then
      raise exception 'The approved leave route is required.';
    end if;
    for step in select value from jsonb_array_elements(new.payload->'approvalSteps') loop
      if step->>'status' is distinct from 'pending' or not exists (
        select 1 from public.get_leave_approvers_for_current_user() a where a.id::text = step->>'approverId'
      ) then raise exception 'Invalid leave approver.'; end if;
    end loop;
  end if;

  if new.kind = 'leave_request' and tg_op = 'UPDATE'
     and coalesce(current_setting('app.leave_transition', true), '') = 'on'
     and not public.is_allowed_leave_approver(old.owner_id, actor) then
    raise exception 'You are not authorised to approve this employee''s request.';
  end if;
  return new;
end;
$$;
drop trigger if exists enforce_workflow_authorization on public.company_data_documents;
create trigger enforce_workflow_authorization before insert or update on public.company_data_documents
for each row execute function public.enforce_workflow_authorization();

-- Restrict private task-file access to the people actually on the task.
drop policy if exists "task attachment participants can read" on storage.objects;
create policy "task attachment participants can read" on storage.objects for select to authenticated using (
  bucket_id = 'task-attachments' and exists (
    select 1 from public.company_data_documents task
    where task.kind = 'task'
      and (task.payload->>'creatorId' = auth.uid()::text or coalesce(task.payload->'assigneeIds','[]'::jsonb) ? auth.uid()::text)
      and exists (select 1 from jsonb_array_elements(coalesce(task.payload->'attachments','[]'::jsonb)) attachment where attachment->>'storagePath' = storage.objects.name)
  )
);
