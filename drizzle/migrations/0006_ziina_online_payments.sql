create table public.payment_settings (
  id integer primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.payment_settings (id, data) values (1, '{"online_enabled": true}'::jsonb);
grant select on public.payment_settings to authenticated;
grant all on public.payment_settings to service_role;
alter table public.payment_settings enable row level security;
create policy "Admin reads payment settings" on public.payment_settings for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create trigger payment_settings_touch before update on public.payment_settings for each row execute function public.touch_updated_at();

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  provider text not null default 'ziina',
  intent_id text unique,
  operation_id text,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null default 'AED',
  status text not null default 'creating' check (status in ('creating','pending','paid','failed','cancelled','review')),
  provider_status text,
  redirect_url text,
  error_message text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  verified_at timestamptz,
  paid_at timestamptz
);
create index payments_order_idx on public.payments (order_id, created_at desc);
-- one open attempt per order: a second one cannot be started while the first can still be paid
create unique index payments_one_open on public.payments (order_id) where status in ('creating','pending');
grant select on public.payments to authenticated;
grant all on public.payments to service_role;
alter table public.payments enable row level security;
create policy "Admin reads payments" on public.payments for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create trigger payments_touch before update on public.payments for each row execute function public.touch_updated_at();

create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  event_hash text not null unique,
  event text not null default '',
  intent_id text,
  provider_status text,
  result text not null default '',
  received_at timestamptz not null default now()
);
create index payment_events_intent_idx on public.payment_events (intent_id);
grant select on public.payment_events to authenticated;
grant all on public.payment_events to service_role;
alter table public.payment_events enable row level security;
create policy "Admin reads payment events" on public.payment_events for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

-- The only place an order becomes paid online. It checks the payment reference, the exact amount and the currency.
create or replace function public.apply_payment_result(_intent_id text, _provider_status text, _amount integer, _currency text, _details jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  p public.payments;
  o public.orders;
  st text;
begin
  select * into p from public.payments where intent_id = _intent_id for update;
  if not found then return 'unknown'; end if;
  if p.status = 'paid' then return 'paid'; end if;
  if p.status = 'review' then return 'review'; end if;
  select * into o from public.orders where id = p.order_id for update;

  if _provider_status = 'completed' then
    if _amount is distinct from p.amount_minor or upper(coalesce(_currency, '')) <> 'AED' or p.currency <> 'AED'
       or round(o.total * 100)::integer <> p.amount_minor then
      update public.payments set status = 'review', provider_status = _provider_status, error_message = 'AMOUNT_MISMATCH',
        details = coalesce(_details, '{}'::jsonb), verified_at = now() where id = p.id;
      return 'review';
    end if;
    update public.payments set status = 'paid', provider_status = _provider_status, error_message = null,
      details = coalesce(_details, '{}'::jsonb), verified_at = now(), paid_at = now() where id = p.id;
    if o.payment_status <> 'paid' then
      update public.orders set payment_status = 'paid', payment_method = 'online' where id = o.id;
      perform public.emit_notification('paid', 'order:' || o.id || ':paid', o.id, null,
        jsonb_build_object('order_number', o.order_number, 'customer_name', o.customer_name, 'total', o.total, 'status', o.status, 'token', o.public_token));
    end if;
    return 'paid';
  end if;

  st := case _provider_status when 'failed' then 'failed' when 'canceled' then 'cancelled' else 'pending' end;
  update public.payments set status = st, provider_status = _provider_status,
    error_message = case when st = 'failed' then nullif(left(coalesce(_details->>'error', ''), 300), '') else null end,
    details = coalesce(_details, '{}'::jsonb), verified_at = now() where id = p.id;
  return st;
end $$;
revoke execute on function public.apply_payment_result(text, text, integer, text, jsonb) from public, anon, authenticated;
grant execute on function public.apply_payment_result(text, text, integer, text, jsonb) to service_role;

-- "Payment received" joins the admin alerts, switched on for every channel
update public.notification_settings
set data = jsonb_set(jsonb_set(jsonb_set(data, '{admin,in_app,events,paid}', 'true'::jsonb, true), '{admin,push,events,paid}', 'true'::jsonb, true), '{admin,email,events,paid}', 'true'::jsonb, true)
where id = 1;