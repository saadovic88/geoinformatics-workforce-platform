-- Employee pickers must not expose technical accounts, even to a manager
-- with company-wide directory access. Keep the signed-in profile available
-- and leave the permission, sign-in, history and audit paths unchanged.
begin;

-- Restrictive policies intersect the existing scoped reads and FOR ALL rules.
-- No new access is granted by these policies.
drop policy if exists "Staff directory or own account" on public.profiles;
create policy "Staff directory or own account" on public.profiles
as restrictive for select to authenticated using (
  id = (select auth.uid()) or (
    role_id <> 'sys_admin' and upper(trim(employee_code)) <> 'SYS-ADMIN'
    and lower(trim(email)) <> 'platform.admin@geoinformatics.invalid'
  )
);

drop policy if exists "Staff roles or own technical role" on public.roles;
create policy "Staff roles or own technical role" on public.roles
as restrictive for select to authenticated using (
  id <> 'sys_admin' or exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_id = 'sys_admin'
  )
);

drop policy if exists "Staff rules or own technical role" on public.permission_rules;
create policy "Staff rules or own technical role" on public.permission_rules
as restrictive for select to authenticated using (
  role_id <> 'sys_admin' or exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role_id = 'sys_admin'
  )
);

-- This lookup runs as the function owner and therefore needs its own filter.
-- Preserve 0062's participant checks. Do not change task or activity records.
create or replace function public.list_task_activity_people(task_document_id text)
returns table(id uuid, name_en text, name_ar text)
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare task_row public.company_data_documents%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  select * into task_row from public.company_data_documents
    where kind = 'task' and document_id = task_document_id and not is_archived;
  if not found or public.can_access_company_document(task_row.kind, task_row.owner_id, task_row.payload) is not true then
    raise exception 'Task not accessible.';
  end if;
  return query select p.id, p.name_en, p.name_ar from public.profiles p
    where p.role_id <> 'sys_admin' and upper(trim(p.employee_code)) <> 'SYS-ADMIN'
      and lower(trim(p.email)) <> 'platform.admin@geoinformatics.invalid'
      and (
        p.id::text = task_row.payload->>'creatorId'
        or coalesce(task_row.payload->'assigneeIds', '[]'::jsonb) ? p.id::text
        or exists (select 1 from jsonb_array_elements(coalesce(task_row.payload->'activityLogs', '[]'::jsonb)) a where a->>'userId' = p.id::text)
        or exists (select 1 from jsonb_array_elements(coalesce(task_row.payload->'comments', '[]'::jsonb)) a where a->>'userId' = p.id::text)
        or exists (select 1 from jsonb_array_elements(coalesce(task_row.payload->'stageHistory', '[]'::jsonb)) a where a->>'actorId' = p.id::text)
      );
end;
$$;
revoke all on function public.list_task_activity_people(text) from public, anon;
grant execute on function public.list_task_activity_people(text) to authenticated;
commit;
