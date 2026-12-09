-- Align visible job titles with the approved organization workbook. This is a
-- presentation/profile correction only; it does not remove access or records.

with positions(email, title_en, title_ar) as (
  values
    ('m.badawy@geoinformatics.com', 'CEO', 'الرئيس التنفيذي'),
    ('m.omar@geoinformatics.com', 'Remote Sensing & GIS Consultant', 'استشاري الاستشعار عن بعد ونظم المعلومات الجغرافية'),
    ('amr.soghayar@geoinformatics.com', 'Business Development Manager', 'مدير تطوير الأعمال'),
    ('badr.salama@geoinformatics.com', 'Technical Manager', 'المدير التقني'),
    ('sherif.younes@geoinformatics.com', 'Remote Sensing Manager', 'مدير الاستشعار عن بعد'),
    ('ahmed.salah@geoinformatics.com', 'Senior Remote Sensing Specialist', 'أخصائي أول استشعار عن بعد'),
    ('abdelrahman.nassar@geoinformatics.com', 'Senior Remote Sensing Specialist', 'أخصائي أول استشعار عن بعد'),
    ('ahmed.badr@geoinformatics.com', 'Remote Sensing Specialist', 'أخصائي استشعار عن بعد'),
    ('saad.barghouth@geoinformatics.com', 'GIS Team Leader', 'قائد فريق نظم المعلومات الجغرافية'),
    ('kyrillos.talaat@geoinformatics.com', 'Training Manager', 'مدير التدريب'),
    ('mohamed.mokhtar@geoinformatics.com', 'GIS Specialist', 'أخصائي نظم معلومات جغرافية'),
    ('ahmed.tammam@geoinformatics.com', 'GIS Specialist', 'أخصائي نظم معلومات جغرافية'),
    ('mostafa.nasser@geoinformatics.com', 'GIS Specialist', 'أخصائي نظم معلومات جغرافية'),
    ('abdelrahman.mostafa@geoinformatics.com', 'GIS Specialist', 'أخصائي نظم معلومات جغرافية'),
    ('youssef.osama@geoinformatics.com', 'GIS Specialist', 'أخصائي نظم معلومات جغرافية'),
    ('adel.ahmed@geoinformatics.com', 'Administration Officer', 'مسؤول إداري')
)
update public.profiles profile
set job_title_en = positions.title_en,
    job_title_ar = positions.title_ar,
    updated_at = now()
from positions
where profile.email = positions.email;

with positions(email, title_en, title_ar) as (
  values
    ('m.badawy@geoinformatics.com', 'CEO', 'الرئيس التنفيذي'),
    ('m.omar@geoinformatics.com', 'Remote Sensing & GIS Consultant', 'استشاري الاستشعار عن بعد ونظم المعلومات الجغرافية'),
    ('amr.soghayar@geoinformatics.com', 'Business Development Manager', 'مدير تطوير الأعمال'),
    ('badr.salama@geoinformatics.com', 'Technical Manager', 'المدير التقني'),
    ('sherif.younes@geoinformatics.com', 'Remote Sensing Manager', 'مدير الاستشعار عن بعد'),
    ('ahmed.salah@geoinformatics.com', 'Senior Remote Sensing Specialist', 'أخصائي أول استشعار عن بعد'),
    ('abdelrahman.nassar@geoinformatics.com', 'Senior Remote Sensing Specialist', 'أخصائي أول استشعار عن بعد'),
    ('ahmed.badr@geoinformatics.com', 'Remote Sensing Specialist', 'أخصائي استشعار عن بعد'),
    ('saad.barghouth@geoinformatics.com', 'GIS Team Leader', 'قائد فريق نظم المعلومات الجغرافية'),
    ('kyrillos.talaat@geoinformatics.com', 'Training Manager', 'مدير التدريب'),
    ('mohamed.mokhtar@geoinformatics.com', 'GIS Specialist', 'أخصائي نظم معلومات جغرافية'),
    ('ahmed.tammam@geoinformatics.com', 'GIS Specialist', 'أخصائي نظم معلومات جغرافية'),
    ('mostafa.nasser@geoinformatics.com', 'GIS Specialist', 'أخصائي نظم معلومات جغرافية'),
    ('abdelrahman.mostafa@geoinformatics.com', 'GIS Specialist', 'أخصائي نظم معلومات جغرافية'),
    ('youssef.osama@geoinformatics.com', 'GIS Specialist', 'أخصائي نظم معلومات جغرافية'),
    ('adel.ahmed@geoinformatics.com', 'Administration Officer', 'مسؤول إداري')
)
update auth.users auth_user
set raw_user_meta_data = coalesce(auth_user.raw_user_meta_data, '{}'::jsonb)
  || jsonb_build_object('job_title_en', positions.title_en, 'job_title_ar', positions.title_ar)
from positions
where auth_user.email = positions.email;
