-- Implements the approved four operational departments without deleting
-- historical departments, profiles, tasks, leave requests, or KPI records.
-- The membership table supports employees who belong to both RS and Business.

create table if not exists public.employee_operational_departments (
  employee_id uuid not null references public.profiles(id) on delete restrict,
  department_key text not null check (department_key in ('gis', 'remote_sensing', 'business', 'administration')),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (employee_id, department_key)
);

create unique index if not exists employee_operational_departments_one_primary_idx
  on public.employee_operational_departments(employee_id)
  where is_primary;

alter table public.employee_operational_departments enable row level security;
drop policy if exists "operational department membership read" on public.employee_operational_departments;
create policy "operational department membership read"
on public.employee_operational_departments for select to authenticated
using (true);

-- Keep the legacy Training record for audit/history, but hide it from the
-- operational model by assigning Kyrillos to GIS from now on.
with membership(email, department_key, is_primary) as (
  values
    ('saad.barghouth@geoinformatics.com', 'gis', true),
    ('kyrillos.talaat@geoinformatics.com', 'gis', true),
    ('mostafa.nasser@geoinformatics.com', 'gis', true),
    ('youssef.osama@geoinformatics.com', 'gis', true),
    ('ahmed.tammam@geoinformatics.com', 'gis', true),
    ('mohamed.mokhtar@geoinformatics.com', 'gis', true),
    ('abdelrahman.mostafa@geoinformatics.com', 'gis', true),
    ('sherif.younes@geoinformatics.com', 'remote_sensing', true),
    ('abdelrahman.nassar@geoinformatics.com', 'remote_sensing', true),
    ('ahmed.salah@geoinformatics.com', 'remote_sensing', true),
    ('ahmed.badr@geoinformatics.com', 'remote_sensing', true),
    ('sherif.younes@geoinformatics.com', 'business', false),
    ('abdelrahman.nassar@geoinformatics.com', 'business', false),
    ('ahmed.salah@geoinformatics.com', 'business', false),
    ('adel.ahmed@geoinformatics.com', 'administration', true)
)
insert into public.employee_operational_departments(employee_id, department_key, is_primary)
select p.id, membership.department_key, membership.is_primary
from membership
join public.profiles p on p.email = membership.email
on conflict (employee_id, department_key) do update set is_primary = excluded.is_primary;

-- The operational departments are settings records, not a destructive
-- replacement of old departments that existing data may still reference.
insert into public.departments(id, name_en, name_ar)
values ('business', 'Business', 'الأعمال')
on conflict (id) do update set name_en = excluded.name_en, name_ar = excluded.name_ar;

-- Use the agreed formal display names and positions where records already
-- exist. No authentication identity or historical document is removed.
update public.profiles
set job_title_en = 'Business Development Manager', job_title_ar = 'مدير تطوير الأعمال', updated_at = now()
where email = 'amr.soghayar@geoinformatics.com';

update public.profiles
set job_title_en = 'Administration Officer', job_title_ar = 'مسؤول إداري', updated_at = now()
where email = 'adel.ahmed@geoinformatics.com';

-- Kyrillos remains an employee with his historical title, but the active
-- operational role and home department become GIS after Training is removed.
update public.profiles
set role_id = 'gis_specialist',
    department_id = 'gis',
    manager_id = (select id from public.profiles where email = 'badr.salama@geoinformatics.com'),
    updated_at = now()
where email = 'kyrillos.talaat@geoinformatics.com';

update auth.users
set raw_user_meta_data = raw_user_meta_data
  || jsonb_build_object('role_id', 'gis_specialist', 'department_id', 'gis')
where email = 'kyrillos.talaat@geoinformatics.com';

-- A task can be assigned only through the approved operational routes.
-- CEO: Badr and Amr only. Badr: GIS/RS. Amr: Business/Administration.
-- The system administrator remains available only for recovery/maintenance.
create or replace function public.can_create_team_task(task_payload jsonb)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with actor as (
    select id, email, role_id from public.profiles where id = auth.uid() and status = 'active'
  ), assignees as (
    select value::uuid as employee_id
    from jsonb_array_elements_text(coalesce(task_payload->'assigneeIds', '[]'::jsonb))
  )
  select
    task_payload->>'creatorId' = auth.uid()::text
    and exists (select 1 from assignees)
    and (
      exists (select 1 from actor where role_id = 'sys_admin')
      or (
        exists (select 1 from actor where email = 'm.badawy@geoinformatics.com')
        and not exists (
          select 1 from assignees a join public.profiles p on p.id = a.employee_id
          where p.email not in ('badr.salama@geoinformatics.com', 'amr.soghayar@geoinformatics.com')
        )
      )
      or (
        exists (select 1 from actor where email = 'badr.salama@geoinformatics.com')
        and not exists (
          select 1 from assignees a
          where not exists (
            select 1 from public.employee_operational_departments d
            join public.profiles p on p.id = d.employee_id
            where d.employee_id = a.employee_id
              and d.department_key in ('gis', 'remote_sensing')
              and p.status = 'active'
          )
        )
      )
      or (
        exists (select 1 from actor where email = 'amr.soghayar@geoinformatics.com')
        and not exists (
          select 1 from assignees a
          where not exists (
            select 1 from public.employee_operational_departments d
            join public.profiles p on p.id = d.employee_id
            where d.employee_id = a.employee_id
              and d.department_key in ('business', 'administration')
              and p.status = 'active'
          )
        )
      )
    );
$$;

-- Resolve leave signatories from the same approved routes. Business and
-- Administration are deliberately blocked because the workbook leaves their
-- approval route unspecified; this avoids silently granting a new authority.
create or replace function public.get_leave_approvers_for_current_user()
returns table (id uuid, name_en text)
language sql
stable
security definer
set search_path = public
as $$
  with requester as (
    select id, email from public.profiles where id = auth.uid() and status = 'active'
  ), required_approver_email as (
    select unnest(case
      when exists (select 1 from requester where email in ('m.badawy@geoinformatics.com', 'm.omar@geoinformatics.com', 'dr.ghada@geoinformatics.com')) then array[]::text[]
      when exists (select 1 from requester where email in ('badr.salama@geoinformatics.com', 'amr.soghayar@geoinformatics.com')) then array['m.badawy@geoinformatics.com']
      when exists (select 1 from requester r join public.employee_operational_departments d on d.employee_id = r.id where d.department_key = 'gis') then array['badr.salama@geoinformatics.com', 'amr.soghayar@geoinformatics.com']
      when exists (select 1 from requester r join public.employee_operational_departments d on d.employee_id = r.id where d.department_key = 'remote_sensing') then array['badr.salama@geoinformatics.com', 'amr.soghayar@geoinformatics.com', 'sherif.younes@geoinformatics.com']
      else array[]::text[]
    end) as email
  )
  select p.id, p.name_en
  from public.profiles p
  join required_approver_email required on required.email = p.email
  where p.status = 'active' and p.id <> auth.uid()
  order by p.name_en;
$$;

create or replace function public.is_allowed_leave_approver(target_employee_id uuid, candidate_approver_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with requester as (
    select id, email from public.profiles where id = target_employee_id and status = 'active'
  ), candidate as (
    select id, email from public.profiles where id = candidate_approver_id and status = 'active'
  )
  select exists (
    select 1 from requester r cross join candidate c
    where (r.email in ('badr.salama@geoinformatics.com', 'amr.soghayar@geoinformatics.com') and c.email = 'm.badawy@geoinformatics.com')
       or (exists (select 1 from public.employee_operational_departments d where d.employee_id = r.id and d.department_key = 'gis') and c.email in ('badr.salama@geoinformatics.com', 'amr.soghayar@geoinformatics.com'))
       or (exists (select 1 from public.employee_operational_departments d where d.employee_id = r.id and d.department_key = 'remote_sensing') and c.email in ('badr.salama@geoinformatics.com', 'amr.soghayar@geoinformatics.com', 'sherif.younes@geoinformatics.com'))
  );
$$;

-- Read-only observers are never operational approvers or task assignees.
create or replace function public.is_read_only_observer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'active'
      and email in ('m.omar@geoinformatics.com', 'dr.ghada@geoinformatics.com')
  );
$$;

-- KPI calculations and historical scores remain intact. This only narrows the
-- CEO review scope to Badr and Amr as approved; the other named evaluators
-- keep their existing records and review authority.
create or replace function public.can_manage_kpi_for(target_employee_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles actor
    where actor.id = auth.uid() and actor.status = 'active'
      and (
        actor.role_id = 'sys_admin'
        or actor.email in ('badr.salama@geoinformatics.com', 'amr.soghayar@geoinformatics.com')
        or (
          actor.email = 'm.badawy@geoinformatics.com'
          and exists (
            select 1 from public.profiles target
            where target.id = target_employee_id
              and target.email in ('badr.salama@geoinformatics.com', 'amr.soghayar@geoinformatics.com')
          )
        )
      )
  );
$$;

drop policy if exists "kpi evaluator insert" on public.monthly_kpi_records;
drop policy if exists "kpi evaluator update" on public.monthly_kpi_records;
drop policy if exists "kpi evaluator delete" on public.monthly_kpi_records;
create policy "kpi evaluator insert" on public.monthly_kpi_records
for insert to authenticated
with check (evaluator_id = auth.uid() and public.can_manage_kpi_for(employee_id));
create policy "kpi evaluator update" on public.monthly_kpi_records
for update to authenticated
using (evaluator_id = auth.uid() and public.can_manage_kpi_for(employee_id))
with check (evaluator_id = auth.uid() and public.can_manage_kpi_for(employee_id));
create policy "kpi evaluator delete" on public.monthly_kpi_records
for delete to authenticated
using (evaluator_id = auth.uid() and public.can_manage_kpi_for(employee_id));

revoke all on function public.get_leave_approvers_for_current_user() from public;
grant execute on function public.get_leave_approvers_for_current_user() to authenticated;
revoke all on function public.can_create_team_task(jsonb) from public;
grant execute on function public.can_create_team_task(jsonb) to authenticated;
revoke all on function public.can_manage_kpi_for(uuid) from public;
grant execute on function public.can_manage_kpi_for(uuid) to authenticated;
