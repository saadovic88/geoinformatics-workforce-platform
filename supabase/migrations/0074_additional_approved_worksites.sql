-- Add the five requested workplaces at 500m. Existing locations, headquarters
-- configuration and all employee records are preserved. Safe to run again.
begin;
insert into public.company_data_documents(kind, document_id, owner_id, payload)
select 'zone', site->>'id', null, site
from jsonb_array_elements($worksites$
[
  {
    "id": "zone_15_may_authority",
    "nameEn": "15 May City Development Authority",
    "nameAr": "جهاز مدينة 15 مايو",
    "latitude": 29.8258876,
    "longitude": 31.3645385,
    "radiusMeters": 500,
    "isActive": true,
    "isPrimary": false
  },
  {
    "id": "zone_new_obour_authority",
    "nameEn": "New Obour City Development Authority",
    "nameAr": "جهاز مدينة العبور الجديدة",
    "latitude": 30.2705377,
    "longitude": 31.4923342,
    "radiusMeters": 500,
    "isActive": true,
    "isPrimary": false
  },
  {
    "id": "zone_new_salhia_authority",
    "nameEn": "New Salhia City Development Authority",
    "nameAr": "جهاز مدينة الصالحية الجديدة",
    "latitude": 30.6279655,
    "longitude": 31.9506884,
    "radiusMeters": 500,
    "isActive": true,
    "isPrimary": false
  },
  {
    "id": "zone_new_suez_authority",
    "nameEn": "New Suez City Development Authority",
    "nameAr": "جهاز مدينة السويس الجديدة",
    "latitude": 29.911233,
    "longitude": 32.4521734,
    "radiusMeters": 500,
    "isActive": true,
    "isPrimary": false
  },
  {
    "id": "zone_transport_ministry_nac",
    "nameEn": "Ministry of Transport - New Administrative Capital",
    "nameAr": "وزارة النقل - العاصمة الإدارية الجديدة",
    "latitude": 30.0098436,
    "longitude": 31.7520907,
    "radiusMeters": 500,
    "isActive": true,
    "isPrimary": false
  }
]
$worksites$::jsonb) as site
where not exists (
  select 1 from public.company_data_documents existing
  where existing.kind = 'zone'
    and (existing.document_id = site->>'id'
      or lower(existing.payload->>'nameEn') = lower(site->>'nameEn')
      or existing.payload->>'nameAr' = site->>'nameAr')
)
on conflict (kind, document_id) do nothing;
commit;
