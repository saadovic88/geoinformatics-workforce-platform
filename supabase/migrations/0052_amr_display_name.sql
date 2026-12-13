-- Display name only; account and access remain unchanged.
update public.profiles
set name_en = 'Mr. Amr Elsagher', name_ar = 'Mr. Amr Elsagher', updated_at = now()
where lower(email) = 'amr.soghayar@geoinformatics.com';
