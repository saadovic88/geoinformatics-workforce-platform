-- Durable server-side delivery. No historical notifications are replayed.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
create table if not exists public.push_delivery_config (
  id boolean primary key default true check(id), endpoint text not null, anon_key text not null
);
create table if not exists public.push_delivery_outbox (
  notification_id text primary key,
  delivery_token uuid not null default gen_random_uuid(),
  state text not null default 'pending' check(state in ('pending','processing','delivered','failed','no_devices')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create table if not exists public.push_delivery_receipts (
  notification_id text not null references public.push_delivery_outbox(notification_id) on delete restrict,
  subscription_id uuid not null,
  status text not null check(status in ('delivered','expired')),
  created_at timestamptz not null default now(),
  primary key(notification_id,subscription_id)
);
alter table public.push_delivery_config enable row level security;
alter table public.push_delivery_outbox enable row level security;
alter table public.push_delivery_receipts enable row level security;
revoke all on public.push_delivery_config, public.push_delivery_outbox, public.push_delivery_receipts from public, anon, authenticated;
grant all on public.push_delivery_config, public.push_delivery_outbox, public.push_delivery_receipts to service_role;

create or replace function public.dispatch_pending_push()
returns integer language plpgsql security definer set search_path=public,extensions as $$
declare cfg public.push_delivery_config%rowtype; job public.push_delivery_outbox%rowtype; sent integer:=0;
begin
 select * into cfg from public.push_delivery_config where id=true;
 if not found then return 0; end if;
 for job in select * from public.push_delivery_outbox
   where attempts<8 and next_attempt_at<=now() and (state in ('pending','failed') or (state='processing' and updated_at<now()-interval '5 minutes'))
   order by created_at limit 30 for update skip locked loop
   begin
     perform net.http_post(url:=cfg.endpoint, headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||cfg.anon_key),
       body:=jsonb_build_object('notificationId',job.notification_id,'deliveryToken',job.delivery_token),timeout_milliseconds:=10000);
     update public.push_delivery_outbox set state='pending',attempts=attempts+1,next_attempt_at=now()+interval '3 minutes',updated_at=now() where notification_id=job.notification_id;
     sent:=sent+1;
   exception when others then
     update public.push_delivery_outbox set state='failed',attempts=attempts+1,next_attempt_at=now()+interval '3 minutes',updated_at=now() where notification_id=job.notification_id;
   end;
 end loop;
 return sent;
end;
$$;
revoke all on function public.dispatch_pending_push() from public,anon,authenticated;
grant execute on function public.dispatch_pending_push() to service_role;

create or replace function public.queue_company_push()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.kind='notification' and not new.is_archived then
   insert into public.push_delivery_outbox(notification_id) values(new.document_id) on conflict do nothing;
   -- Network delivery is asynchronous and does not delay the saved request.
   begin
     perform public.dispatch_pending_push();
   exception when others then
     -- Keep the queued item and the user's saved notification if networking fails.
     raise warning 'Push dispatch deferred to the retry worker';
   end;
 end if;
 return new;
end;
$$;
revoke all on function public.queue_company_push() from public,anon,authenticated;
drop trigger if exists queue_company_push on public.company_data_documents;
create trigger queue_company_push after insert on public.company_data_documents for each row execute function public.queue_company_push();

select cron.schedule('company-push-retry','*/3 * * * *','select public.dispatch_pending_push();');
