-- Correct display names without changing login identities.
update public.profiles set name_en = 'Eng. Ahmed Badr El Din', name_ar = 'م. أحمد بدر الدين', updated_at = now() where employee_code = 'GEO-011';
update public.profiles set name_en = 'Eng. Kirolos Talaat', name_ar = 'م. كيرلس طلعت', updated_at = now() where employee_code = 'GEO-007';
update public.profiles set name_en = 'Mr/Amr Elsagher', name_ar = 'Mr/Amr Elsagher', updated_at = now() where employee_code = 'GEO-004';
