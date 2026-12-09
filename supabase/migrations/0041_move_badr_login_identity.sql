-- Move Badr's company login identity. Password material is intentionally not
-- present in a migration; the authenticated Admin API changes it separately.

update public.profiles
set email = 'badr.ibrahim@geoinformatics.com', updated_at = now()
where email = 'badr.salama@geoinformatics.com';

-- These access functions were intentionally written with the three named
-- administrators. Recreate their live definitions with Badr's new address.
-- Using the catalog keeps every existing security-definer attribute, grant,
-- and function body intact instead of approximating security logic here.
do $$
declare function_name regprocedure;
begin
  foreach function_name in array array[
    'public.is_privileged()'::regprocedure,
    'public.is_cv_administrator()'::regprocedure,
    'public.is_password_administrator()'::regprocedure,
    'public.can_create_team_task(jsonb)'::regprocedure,
    'public.get_leave_approvers_for_current_user()'::regprocedure,
    'public.is_allowed_leave_approver(uuid,uuid)'::regprocedure,
    'public.can_manage_kpi_for(uuid)'::regprocedure
  ] loop
    execute replace(
      pg_get_functiondef(function_name),
      'badr.salama@geoinformatics.com',
      'badr.ibrahim@geoinformatics.com'
    );
  end loop;
end;
$$;
