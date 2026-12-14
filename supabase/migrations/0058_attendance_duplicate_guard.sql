-- Keep historical records intact; prevent a second live attendance record
-- for the same employee and company date, including concurrent submissions.
create or replace function public.guard_duplicate_daily_attendance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind <> 'attendance' or new.is_archived or new.owner_id is null or new.payload->>'date' is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text || ':' || (new.payload->>'date'), 0));
  -- Upserts of existing documents must keep working, even for old duplicates.
  if exists (select 1 from public.company_data_documents d where d.kind = new.kind and d.document_id = new.document_id) then return new; end if;
  if exists (select 1 from public.company_data_documents d
    where d.kind = 'attendance' and not d.is_archived and d.owner_id = new.owner_id
      and d.payload->>'date' = new.payload->>'date' and d.document_id <> new.document_id) then
    raise exception 'An attendance record already exists for this employee and date';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_duplicate_daily_attendance on public.company_data_documents;
create trigger guard_duplicate_daily_attendance before insert on public.company_data_documents
for each row execute function public.guard_duplicate_daily_attendance();

update public.profiles set name_en = 'Eng. Kirolos Talaat', name_ar = 'Eng. Kirolos Talaat', updated_at = now()
where employee_code = 'GEO-007';
