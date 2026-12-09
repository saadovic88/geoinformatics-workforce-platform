-- Approved headquarters location from https://maps.app.goo.gl/2LKKoMFWtVUC4cv29
-- Geoinformatics for Information Systems: 30.0351022, 31.2175823.
-- Attendance history stays unchanged; this affects the active office zone only.

update public.company_data_documents
set payload = jsonb_set(
      jsonb_set(
        jsonb_set(
          jsonb_set(payload, '{nameEn}', to_jsonb('Geoinformatics for Information Systems - Headquarters'::text), true),
          '{nameAr}', to_jsonb('المقر الرئيسي لجيوانفورماتكس لنظم المعلومات'::text), true
        ),
        '{latitude}', to_jsonb(30.0351022::double precision), true
      ),
      '{longitude}', to_jsonb(31.2175823::double precision), true
    ),
    updated_at = now()
where kind = 'zone'
  and document_id = 'zone_cairo_hq';
