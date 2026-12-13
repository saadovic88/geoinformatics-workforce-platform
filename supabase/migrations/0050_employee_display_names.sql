-- Update display names only; do not modify account credentials or roles.
update public.profiles set name_en = 'Adel Ahmed', name_ar = 'Adel Ahmed', updated_at = now()
where lower(email) = 'adel.ahmed@geoinformatics.com';
update public.profiles set name_en = 'Mr. Amr Elsagher', updated_at = now()
where lower(email) = 'amr.soghayar@geoinformatics.com';
