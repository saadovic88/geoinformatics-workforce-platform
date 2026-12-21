-- Keep technical administrators active and privileged, but out of handovers.
create or replace function public.list_active_proxy_candidates()
returns table(id uuid,name_en text,name_ar text,job_title_en text,job_title_ar text)
language sql stable security definer set search_path=public as $$
  select p.id,p.name_en,p.name_ar,p.job_title_en,p.job_title_ar
  from public.profiles p where auth.uid() is not null and p.status='active' and p.id<>auth.uid()
    and p.role_id<>'sys_admin' and coalesce(p.employee_code,'')<>'SYS-ADMIN'
    and lower(p.email)<>'platform.admin@geoinformatics.invalid'
  order by p.name_en;
$$;
revoke all on function public.list_active_proxy_candidates() from public,anon;
grant execute on function public.list_active_proxy_candidates() to authenticated;

-- Reject new technical-account assignments from stale clients too. Historic
-- records remain intact and may still receive unrelated workflow updates.
create or replace function public.guard_operational_staff_targets()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.kind='leave_request' and nullif(new.payload->>'proxyEmployeeId','') is not null then
    if tg_op='INSERT' or new.payload->>'proxyEmployeeId' is distinct from old.payload->>'proxyEmployeeId' then
      if exists(select 1 from public.profiles p where p.id::text=new.payload->>'proxyEmployeeId'
        and (p.role_id='sys_admin' or p.employee_code='SYS-ADMIN' or lower(p.email)='platform.admin@geoinformatics.invalid')) then
        raise exception 'Choose an employee to cover the work; the technical admin is not an employee.';
      end if;
    end if;
  end if;
  if new.kind='task' then
    if tg_op='INSERT' or new.payload->'assigneeIds' is distinct from old.payload->'assigneeIds' then
      if exists(select 1 from public.profiles p where coalesce(new.payload->'assigneeIds','[]'::jsonb) ? p.id::text
        and (p.role_id='sys_admin' or p.employee_code='SYS-ADMIN' or lower(p.email)='platform.admin@geoinformatics.invalid')) then
        raise exception 'Assign work to employees rather than technical admin accounts.';
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_operational_staff_targets() from public,anon,authenticated;
drop trigger if exists guard_operational_staff_targets on public.company_data_documents;
create trigger guard_operational_staff_targets before insert or update on public.company_data_documents
for each row execute function public.guard_operational_staff_targets();
