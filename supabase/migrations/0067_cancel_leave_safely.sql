-- Allow the controlled cancellation RPC through the existing approval guard.
do $$
declare definition text; updated_definition text;
begin
  select pg_get_functiondef('public.enforce_workflow_authorization()'::regprocedure) into definition;
  updated_definition := replace(definition,
    'and not public.is_allowed_leave_approver(old.owner_id, actor) then',
    'and not (coalesce(current_setting(''app.leave_cancel'', true), '''') = ''on'' and old.owner_id = actor) and not public.is_allowed_leave_approver(old.owner_id, actor) then');
  if updated_definition = definition then
    if position('app.leave_cancel' in definition) = 0 then raise exception 'Cannot update leave authorization guard safely.'; end if;
  else execute updated_definition;
  end if;
end;
$$;

-- Cancel without deleting the historical request; only its owner may do so.
create or replace function public.cancel_company_leave(request_document_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.company_data_documents%rowtype; result jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  select * into r from public.company_data_documents where kind = 'leave_request' and document_id = request_document_id and not is_archived for update;
  if not found or r.owner_id is distinct from auth.uid() then raise exception 'Request not found or not authorised.'; end if;
  if r.payload->>'status' = 'cancelled' then return r.payload; end if;
  result := jsonb_set(r.payload, '{status}', to_jsonb('cancelled'::text), true);
  perform set_config('app.leave_cancel', 'on', true);
  perform set_config('app.leave_transition', 'on', true);
  update public.company_data_documents set payload = result where id = r.id;
  perform set_config('app.leave_transition', 'off', true);
  perform set_config('app.leave_cancel', 'off', true);
  return result;
end;
$$;
revoke all on function public.cancel_company_leave(text) from public;
grant execute on function public.cancel_company_leave(text) to authenticated;

create or replace function public.prevent_cancelled_leave_reactivation()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.kind = 'leave_request' and old.payload->>'status' = 'cancelled' and new.payload->>'status' is distinct from 'cancelled' then
    raise exception 'A cancelled request cannot be reactivated.';
  end if;
  return new;
end;
$$;
drop trigger if exists prevent_cancelled_leave_reactivation on public.company_data_documents;
create trigger prevent_cancelled_leave_reactivation before update on public.company_data_documents
for each row execute function public.prevent_cancelled_leave_reactivation();
