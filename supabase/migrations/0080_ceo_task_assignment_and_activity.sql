-- Add Kirolos to the CEO route. All targets must independently qualify.
begin;
create or replace function public.can_create_team_task(task_payload jsonb)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles actor
    where actor.id = auth.uid() and actor.status = 'active'
      and task_payload->>'creatorId' = actor.id::text
      and case when jsonb_typeof(task_payload->'assigneeIds') = 'array' then
        jsonb_array_length(task_payload->'assigneeIds') > 0 and not exists (
          select 1 from jsonb_array_elements_text(task_payload->'assigneeIds') a(id)
          where not exists (
            select 1 from public.profiles p
            where p.id::text = a.id and p.status = 'active'
              and p.role_id not in ('sys_admin','co_founder')
              and (actor.role_id = 'sys_admin' or case lower(actor.email)
                when 'm.badawy@geoinformatics.com' then lower(p.email) in
                  ('badr.ibrahim@geoinformatics.com','amr.soghayar@geoinformatics.com','kyrillos.talaat@geoinformatics.com')
                when 'badr.ibrahim@geoinformatics.com' then lower(p.email) = 'amr.soghayar@geoinformatics.com'
                  or exists (select 1 from public.employee_operational_departments d where d.employee_id = p.id and d.department_key in ('gis','remote_sensing'))
                when 'amr.soghayar@geoinformatics.com' then lower(p.email) = 'badr.ibrahim@geoinformatics.com'
                  or exists (select 1 from public.employee_operational_departments d where d.employee_id = p.id and d.department_key in ('business','administration'))
                when 'sherif.younes@geoinformatics.com' then p.id <> actor.id
                  and exists (select 1 from public.employee_operational_departments d where d.employee_id = p.id and d.department_key = 'remote_sensing')
                else false end)
          )
        ) else false end
  );
$$;
revoke all on function public.can_create_team_task(jsonb) from public,anon;
grant execute on function public.can_create_team_task(jsonb) to authenticated;

-- Generate one private summary per business event, not a copy per recipient.
-- Existing push outbox handles mobile and desktop delivery after commit.
create or replace function public.notify_ceo_activity()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  ceo uuid;
  actor uuid := auth.uid();
  actor_name text;
  person text;
  subject text;
  heading text;
  heading_en text;
  message text;
  message_en text;
  target text;
  category text := 'system';
  nid text := 'ceo_activity_' || gen_random_uuid()::text;
  item jsonb;
  prior jsonb := '{}'::jsonb;
  state text;
  label text;
  fresh boolean := tg_op = 'INSERT';
begin
  -- Exclude background maintenance, historic imports and non-business writes.
  if actor is null then return new; end if;
  select id into ceo from public.profiles where lower(email)='m.badawy@geoinformatics.com' and status='active';
  if ceo is null then return new; end if;
  select coalesce(nullif(name_ar,''),name_en) into actor_name from public.profiles where id=actor;
  actor_name := coalesce(actor_name,'عضو الفريق');

  if tg_table_name='company_data_documents' then
    item := new.payload;
    if not fresh then prior := old.payload; end if;
    if new.is_archived or (not fresh and (old.is_archived or item=prior)) then return new; end if;
    state := item->>'status';
    select coalesce(nullif(name_ar,''),name_en) into person from public.profiles where id=new.owner_id;
    person := coalesce(person,actor_name);
    case new.kind
    when 'leave_request' then
      category := 'leave';
      -- Routed signatories already receive an actionable notification on submission.
      if fresh and item->'approvalSteps' @> jsonb_build_array(jsonb_build_object('approverId',ceo::text)) then return new; end if;
      label := case item->>'leaveType'
        when 'late_arrival' then 'إذن تأخير' when 'early_leave' then 'إذن انصراف مبكر'
        when 'short_hourly' then 'إذن ساعي' when 'wfh' then 'عمل عن بُعد' when 'external_site' then 'عمل ميداني'
        when 'annual' then 'إجازة اعتيادية' when 'casual' then 'إجازة عارضة'
        when 'unpaid' then 'إجازة بدون راتب' when 'emergency' then 'إجازة طارئة' else 'إجازة' end;
      heading := case when fresh then 'طلب جديد' when state='cancelled' then 'إلغاء الطلب'
        when state is not distinct from prior->>'status' then 'تحديث الطلب'
        when state='approved' then 'تم الاعتماد' when state='rejected' then 'تم الرفض' else 'تحديث الطلب' end;
      heading_en := case when fresh then 'New team request' else 'Team request updated' end;
      target := 'leaves_dual_approval:' || new.document_id;
      message := concat_ws(' · ',person,label,item->>'startDate',case when item->>'endDate'<>item->>'startDate' then item->>'endDate' end,
        case when not fresh and actor<>new.owner_id then actor_name end);
      message_en := concat_ws(' · ',person,replace(item->>'leaveType','_',' '),item->>'startDate',replace(state,'_',' '));
    when 'task' then
      category := 'task';
      target := 'tasks_team:' || new.document_id;
      subject := left(item->>'title',120);
      select string_agg(coalesce(nullif(p.name_ar,''),p.name_en),'، ' order by p.name_en) into person
        from public.profiles p where (item->'assigneeIds') ? p.id::text;
      if fresh or item->'assigneeIds' is distinct from prior->'assigneeIds' then
        if fresh and (item->'assigneeIds') ? ceo::text then return new; end if;
        heading := 'إسناد مهمة'; heading_en := 'Task assigned';
      elsif state is distinct from prior->>'status' or item->'comments' is distinct from prior->'comments' then
        -- Participants already get the normal stage/comment message from the RPC.
        if ceo<>actor and (item->>'creatorId'=ceo::text or (item->'assigneeIds') ? ceo::text) then return new; end if;
        if state is distinct from prior->>'status' then
          heading := case state when 'completed' then 'اكتملت المهمة' when 'submitted' then 'مهمة قيد المراجعة'
            when 'in_progress' then 'مهمة قيد التنفيذ' when 'blocked' then 'توقفت المهمة'
            when 'needs_revision' then 'مهمة تحتاج تعديلًا' when 'cancelled' then 'أرشفة مهمة'
            when 'not_started' then 'مهمة بانتظار البدء' else 'تغيير مرحلة المهمة' end;
          heading_en := 'Task ' || replace(state,'_',' ');
        else heading := 'تعليق جديد على مهمة'; heading_en := 'Task comment'; end if;
      elsif item->'attachments' is distinct from prior->'attachments' then
        heading := 'مرفق جديد لمهمة'; heading_en := 'Task attachment';
      else heading := 'تحديث مهمة'; heading_en := 'Task updated'; end if;
      message := concat_ws(' · ',subject,person,case when actor_name is distinct from person then actor_name end);
      message_en := message;
    when 'attendance' then
      category := 'attendance';
      target := 'attendance_team:' || new.document_id;
      if fresh then
        heading := case when state='outside_review' then 'حضور يحتاج مراجعة الموقع' else 'تسجيل حضور' end;
        heading_en := 'Checked in';
        label := item->>'checkInTime';
      elsif item->>'checkOutTime' is distinct from prior->>'checkOutTime' then
        heading := 'تسجيل انصراف'; heading_en := 'Checked out'; label := item->>'checkOutTime';
      elsif item->>'reviewStatus' is distinct from prior->>'reviewStatus' or state is distinct from prior->>'status' then
        heading := 'تحديث حالة الحضور'; heading_en := 'Attendance status updated';
      elsif item->>'employeeNote' is distinct from prior->>'employeeNote' then
        heading := 'تحديث ملاحظة الحضور'; heading_en := 'Attendance note updated';
      else return new; end if;
      message := concat_ws(' · ',person,item->>'date',label);
      message_en := message;
    when 'kpi' then
      category := 'kpi'; target := 'kpi_team:' || new.document_id;
      heading := 'تحديث تقييم الأداء'; heading_en := 'Performance review updated';
      message := concat_ws(' · ',person,item->>'month',item->>'year',actor_name); message_en := message;
    else
      heading := case new.kind when 'holiday' then 'تحديث عطلات الشركة' when 'zone' then 'تحديث نطاق الحضور' else 'تحديث مواعيد العمل' end;
      heading_en := 'Company ' || new.kind || ' updated';
      message := concat_ws(' · ',actor_name,coalesce(item->>'nameAr',item->>'nameEn'));
      message_en := message;
      target := 'notification:' || nid;
    end case;
  else
    if tg_table_name='pm_projects' then
      if not fresh and (to_jsonb(new)-'updated_at')=(to_jsonb(old)-'updated_at') then return new; end if;
      if new.owner_id=ceo and (fresh or old.owner_id is distinct from new.owner_id) then return new; end if;
      subject := new.title; target := 'pm_room:' || new.id::text;
      heading := case when fresh then 'مشروع جديد' when new.archived_at is not null then 'أرشفة مشروع'
        when new.status='completed' and old.status<>'completed' then 'اكتمل المشروع' else 'تحديث مشروع' end;
    else
      select title into subject from public.pm_projects where id=new.project_id;
      target := 'pm_room:' || new.project_id::text;
      heading := case when tg_table_name='pm_project_updates' then 'تحديث جديد بمشروع' else 'ملف جديد بمشروع' end;
    end if;
    heading_en := 'Project activity';
    message := concat_ws(' · ',left(subject,120),actor_name); message_en := message;
  end if;

  insert into public.company_data_documents(kind,document_id,owner_id,payload)
  values('notification',nid,ceo,jsonb_build_object(
    'id',nid,'userId',ceo,'createdBy',actor,'createdAt',clock_timestamp(),'isRead',false,
    'titleAr',heading,'titleEn',heading_en,'messageAr',message,'messageEn',message_en,
    'actionUrl',target,'type',category,'priority','medium','event','ceo_activity'));
  return new;
end;
$$;
revoke all on function public.notify_ceo_activity() from public,anon,authenticated;

-- Ignore notifications, read receipts, derived balances and audit echoes.
create or replace trigger ceo_document_activity after insert or update of payload on public.company_data_documents
for each row when (new.kind in ('task','attendance','leave_request','kpi','holiday','schedule','zone'))
execute function public.notify_ceo_activity();
create or replace trigger ceo_project_activity after insert or update on public.pm_projects
for each row execute function public.notify_ceo_activity();
create or replace trigger ceo_project_update after insert on public.pm_project_updates
for each row execute function public.notify_ceo_activity();
create or replace trigger ceo_project_attachment after insert on public.pm_project_attachments
for each row execute function public.notify_ceo_activity();

-- Only the intended executive receives the new summaries, even for privileged readers.
do $$
begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='company_data_documents'
    and policyname='Private CEO activity summaries') then
    create policy "Private CEO activity summaries" on public.company_data_documents as restrictive for select to authenticated
    using (kind <> 'notification' or payload->>'event' is distinct from 'ceo_activity' or owner_id=auth.uid());
  end if;
end;
$$;
commit;
