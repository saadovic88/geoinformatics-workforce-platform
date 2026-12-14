-- Retain historical records while deactivating the legacy GEO-000 account.
update public.profiles set status = 'inactive', updated_at = now()
where employee_code = 'GEO-000' and lower(email) = 'saadbarghouth11@gmail.com';
