-- Keep headquarters as the only active attendance geofence.
-- Preserve every location, attendance record and existing approved request.
begin;
do $$
begin
  if (select count(*) from public.company_data_documents
      where kind = 'zone' and not is_archived
        and payload->>'isPrimary' = 'true' and payload->>'isActive' = 'true') <> 1 then
    raise exception 'Exactly one active headquarters is required before disabling other sites.';
  end if;
end;
$$;
update public.company_data_documents
set payload = jsonb_set(payload, '{isActive}', 'false'::jsonb)
where kind = 'zone' and not is_archived
  and coalesce(payload->>'isPrimary', 'false') <> 'true'
  and payload->>'isActive' = 'true';
commit;
