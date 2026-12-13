-- Correct display titles without changing either employee's permissions.
update public.profiles
set job_title_en = 'Senior Remote Sensing Analyst',
    job_title_ar = 'محلل أول استشعار عن بعد',
    updated_at = now()
where lower(email) in ('ahmed.salah@geoinformatics.com', 'abdelrahman.nassar@geoinformatics.com');
