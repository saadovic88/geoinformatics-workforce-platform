-- Prevent application sessions from hiding or changing the archival state of
-- company records. Administrative maintenance with no user JWT is unaffected.
-- Existing archives remain recoverable; no data is deleted by this migration.
create or replace function public.prevent_user_record_archival()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and (
    new.is_archived is distinct from old.is_archived
    or new.archived_at is distinct from old.archived_at
    or new.archive_reason is distinct from old.archive_reason
  ) then
    raise exception 'Company record retention status cannot be changed by application users.';
  end if;
  return new;
end;
$$;
drop trigger if exists prevent_user_record_archival on public.company_data_documents;
create trigger prevent_user_record_archival
before update on public.company_data_documents
for each row execute function public.prevent_user_record_archival();
