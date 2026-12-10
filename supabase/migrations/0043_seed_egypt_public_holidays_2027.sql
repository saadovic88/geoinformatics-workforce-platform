-- Egyptian public holidays for 2027.  This is an additive, idempotent seed:
-- it preserves every existing holiday/history record. Lunar observances remain
-- marked as provisional in the display name until the official announcement.

with holiday_seed(document_id, name_en, name_ar, holiday_date) as (
  values
    ('hol_2027_01_07', 'Coptic Christmas Day', 'عيد الميلاد المجيد', date '2027-01-07'),
    ('hol_2027_01_25', 'January 25 Revolution Day', 'ثورة 25 يناير وعيد الشرطة', date '2027-01-25'),
    ('hol_2027_03_10', 'Eid al-Fitr — provisional', 'عيد الفطر المبارك — تاريخ مبدئي', date '2027-03-10'),
    ('hol_2027_03_11', 'Eid al-Fitr Holiday — provisional', 'إجازة عيد الفطر — تاريخ مبدئي', date '2027-03-11'),
    ('hol_2027_03_12', 'Eid al-Fitr Holiday — provisional', 'إجازة عيد الفطر — تاريخ مبدئي', date '2027-03-12'),
    ('hol_2027_04_25', 'Sinai Liberation Day', 'عيد تحرير سيناء', date '2027-04-25'),
    ('hol_2027_05_01', 'Labor Day', 'عيد العمال', date '2027-05-01'),
    ('hol_2027_05_03', 'Sham El Nessim', 'شم النسيم', date '2027-05-03'),
    ('hol_2027_05_16', 'Arafat Day — provisional', 'وقفة عرفات — تاريخ مبدئي', date '2027-05-16'),
    ('hol_2027_05_17', 'Eid al-Adha — provisional', 'عيد الأضحى المبارك — تاريخ مبدئي', date '2027-05-17'),
    ('hol_2027_05_18', 'Eid al-Adha Holiday — provisional', 'إجازة عيد الأضحى — تاريخ مبدئي', date '2027-05-18'),
    ('hol_2027_05_19', 'Eid al-Adha Holiday — provisional', 'إجازة عيد الأضحى — تاريخ مبدئي', date '2027-05-19'),
    ('hol_2027_06_07', 'Islamic New Year — provisional', 'رأس السنة الهجرية — تاريخ مبدئي', date '2027-06-07'),
    ('hol_2027_06_30', 'June 30 Revolution Day', 'ذكرى ثورة 30 يونيو', date '2027-06-30'),
    ('hol_2027_07_23', 'July 23 Revolution Day', 'ذكرى ثورة 23 يوليو', date '2027-07-23'),
    ('hol_2027_08_15', 'Prophet Muhammad''s Birthday — provisional', 'المولد النبوي الشريف — تاريخ مبدئي', date '2027-08-15'),
    ('hol_2027_10_06', 'Armed Forces Day', 'عيد القوات المسلحة (6 أكتوبر)', date '2027-10-06')
)
insert into public.company_data_documents(kind, document_id, owner_id, payload)
select
  'holiday',
  document_id,
  null,
  jsonb_build_object(
    'id', document_id,
    'nameEn', name_en,
    'nameAr', name_ar,
    'date', to_char(holiday_date, 'YYYY-MM-DD'),
    'isRecurring', false
  )
from holiday_seed
on conflict (kind, document_id) do update
set payload = excluded.payload, updated_at = now()
where public.company_data_documents.payload is distinct from excluded.payload;
