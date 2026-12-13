-- Update the headquarters only; preserve other zones and attendance history.
update public.company_data_documents
set payload = jsonb_set(payload, '{radiusMeters}', '300'::jsonb, true)
where kind = 'zone'
  and (document_id = 'zone_cairo_hq' or payload->>'isPrimary' = 'true')
  and payload->>'radiusMeters' is distinct from '300';
