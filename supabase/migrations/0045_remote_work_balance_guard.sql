-- Remote work and field assignments are work, not leave-balance deductions.
-- Keep existing history unchanged; future approval decisions cannot touch a
-- work-permit balance. This guard runs inside the same approval transaction.
create or replace function public.prevent_work_permit_balance_deduction()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.kind = 'leave_balance'
     and coalesce(current_setting('app.leave_transition', true), '') = 'on'
     and old.payload->>'leaveType' in ('wfh', 'external_site') then
    return null;
  end if;
  return new;
end;
$$;
drop trigger if exists prevent_work_permit_balance_deduction on public.company_data_documents;
create trigger prevent_work_permit_balance_deduction before update on public.company_data_documents
for each row execute function public.prevent_work_permit_balance_deduction();
