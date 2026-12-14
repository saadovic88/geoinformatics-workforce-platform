-- Display name only; account credentials remain unchanged.
update public.profiles set name_en = 'Eng. Ahmed Badr El Din', name_ar = 'Eng. Ahmed Badr El Din', updated_at = now()
where employee_code = 'GEO-011';
