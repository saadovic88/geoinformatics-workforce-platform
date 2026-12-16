-- Preserve requests as cancelled while enforcing the final approval boundary
-- under the same row lock used by the approval transition.
create or replace function public.cancel_company_leave(request_document_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.company_data_documents%rowtype; result jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  select * into r from public.company_data_documents where kind = 'leave_request' and document_id = request_document_id and not is_archived for update;
  if not found or r.owner_id is distinct from auth.uid() then raise exception 'Request not found or not authorised.'; end if;
  if r.payload->>'status' = 'cancelled' then return r.payload; end if;
  if r.payload->>'status' = 'approved' then raise exception 'Fully approved requests cannot be cancelled.'; end if;
  result := jsonb_set(r.payload, '{status}', to_jsonb('cancelled'::text), true);
  perform set_config('app.leave_cancel', 'on', true);
  perform set_config('app.leave_transition', 'on', true);
  update public.company_data_documents set payload = result where id = r.id;
  perform set_config('app.leave_transition', 'off', true);
  perform set_config('app.leave_cancel', 'off', true);
  return result;
end;
$$;
revoke all on function public.cancel_company_leave(text) from public;
grant execute on function public.cancel_company_leave(text) to authenticated;

update public.profiles set name_en = 'Admin', name_ar = 'الأدمن', job_title_en = 'Admin', job_title_ar = 'الأدمن'
where lower(email) = 'platform.admin@geoinformatics.invalid';
update public.roles set name_en = 'Admin', name_ar = 'الأدمن' where id = 'sys_admin';

-- Extend PM access only to the dedicated admin account, not all sys_admin roles.
create or replace function public.is_pm_room_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = auth.uid() and p.status = 'active' and u.email_confirmed_at is not null
      and lower(u.email) in ('m.badawy@geoinformatics.com', 'amr.soghayar@geoinformatics.com',
        'badr.ibrahim@geoinformatics.com', 'ahmed.salah@geoinformatics.com',
        'sherif.younes@geoinformatics.com', 'saad.barghouth@geoinformatics.com',
        'platform.admin@geoinformatics.invalid'));
$$;
