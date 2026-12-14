-- Expose only names of participants in a task the caller can already read.
create or replace function public.list_task_activity_people(task_document_id text)
returns table(id uuid, name_en text, name_ar text)
language plpgsql stable security definer set search_path = public as $$
declare task_row public.company_data_documents%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  select * into task_row from public.company_data_documents
    where kind = 'task' and document_id = task_document_id and not is_archived;
  if not found or not public.can_access_company_document(task_row.kind, task_row.owner_id, task_row.payload) then
    raise exception 'Task not accessible.';
  end if;
  return query select p.id, p.name_en, p.name_ar from public.profiles p
    where p.id::text = task_row.payload->>'creatorId'
      or coalesce(task_row.payload->'assigneeIds', '[]'::jsonb) ? p.id::text
      or exists (select 1 from jsonb_array_elements(coalesce(task_row.payload->'activityLogs', '[]'::jsonb)) a where a->>'userId' = p.id::text)
      or exists (select 1 from jsonb_array_elements(coalesce(task_row.payload->'comments', '[]'::jsonb)) a where a->>'userId' = p.id::text)
      or exists (select 1 from jsonb_array_elements(coalesce(task_row.payload->'stageHistory', '[]'::jsonb)) a where a->>'actorId' = p.id::text);
end;
$$;
revoke all on function public.list_task_activity_people(text) from public;
grant execute on function public.list_task_activity_people(text) to authenticated;
