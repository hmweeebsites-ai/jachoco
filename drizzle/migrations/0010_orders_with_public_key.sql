-- Orders and payments with the public key only.
-- Visitors call these functions; they get no new access to any table. Anything that records money also needs the
-- server's own key, which only a host holding the shop's Ziina key can work out. The database keeps its hash only.

create table public.server_keys (
  id integer primary key default 1 check (id = 1),
  key_hash text not null
);
revoke all on public.server_keys from public, anon, authenticated;
grant all on public.server_keys to service_role;
alter table public.server_keys enable row level security;

create or replace function public.server_key_ok(_key text) returns boolean
language sql security definer stable
set search_path = ''
as $$
  select exists (select 1 from public.server_keys k where k.id = 1 and k.key_hash = encode(extensions.digest(_key, 'sha256'), 'hex'))
$$;

-- Only the signed-in owner, or the server itself, may say which server key is trusted.
create or replace function public.set_server_key(_hash text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not coalesce(public.has_role(auth.uid(), 'admin'), false) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if coalesce(_hash, '') !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_KEY'; end if;
  insert into public.server_keys (id, key_hash) values (1, _hash) on conflict (id) do update set key_hash = excluded.key_hash;
end $$;

-- What an unpaid order is holding, so that replacing it does not count its own stock against it.
create or replace function public.held_by_order(_order_id uuid) returns jsonb
language sql security definer stable
set search_path = ''
as $$
  select jsonb_build_object(
    'discount_code', o.discount_code,
    'items', coalesce((select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'quantity', i.quantity)) from public.order_items i where i.order_id = o.id), '[]'::jsonb))
  from public.orders o
  where o.id = _order_id and o.status = 'new' and o.payment_status = 'unpaid' and o.payment_method = 'online'
$$;

create or replace function public.quote_order(p jsonb) returns jsonb
language plpgsql security definer stable
set search_path = ''
as $$
declare
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  held jsonb;
begin
  if coalesce(p->>'checkoutKey', '') ~* uuid_re then
    select public.held_by_order(id) into held from public.orders where checkout_key = (p->>'checkoutKey')::uuid;
  end if;
  return public.price_order(
    p->'lines', case when coalesce(p->>'zoneId', '') ~* uuid_re then (p->>'zoneId')::uuid end, p->>'code', held
  ) - 'discountId';
end $$;

create or replace function public.place_order(p jsonb) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  key uuid;
  prev public.orders;
  reuse boolean := false;
  held jsonb;
  priced jsonb;
  settings jsonb;
  made jsonb;
  v_total numeric;
begin
  if jsonb_typeof(p) is distinct from 'object'
     or length(btrim(coalesce(p->>'name', ''))) not between 2 and 100
     or coalesce(p->>'phone', '') !~ '^\+971(5[0-9]{8}|[234679][0-9]{7})$'
     or (coalesce(p->>'email', '') <> '' and (length(p->>'email') > 255 or p->>'email' !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'))
     or length(btrim(coalesce(p->>'area', ''))) not between 2 and 120
     or length(btrim(coalesce(p->>'villa', ''))) not between 1 and 40
     or length(coalesce(p->>'locationUrl', '')) > 500
     or coalesce(p->>'locationUrl', '') !~* '^https?://[^[:space:]<>"'']+$'
     or length(coalesce(p->>'address', '')) > 500
     or length(coalesce(p->>'notes', '')) > 500
     or coalesce(p->>'language', '') not in ('en', 'ar')
  then raise exception 'INVALID_ORDER'; end if;
  -- card payment is the only way to pay at checkout
  if p->>'paymentMethod' is distinct from 'online' then return jsonb_build_object('ok', false, 'error', 'METHOD_UNAVAILABLE'); end if;

  select data into settings from public.payment_settings where id = 1;
  if coalesce(settings->>'online_enabled', 'true') = 'false' or settings->>'webhook_registered_at' is null
     or not exists (select 1 from public.server_keys)
  then return jsonb_build_object('ok', false, 'error', 'ONLINE_UNAVAILABLE'); end if;

  if coalesce(p->>'checkoutKey', '') ~* uuid_re then
    key := (p->>'checkoutKey')::uuid;
    perform pg_advisory_xact_lock(hashtextextended(key::text, 0));
    select * into prev from public.orders where checkout_key = key for update;
    if found then
      if prev.id::text is distinct from p->>'previousOrderId' then
        -- made by a submission that was running at the same time
        return jsonb_build_object('ok', true, 'public_token', prev.public_token, 'order_number', prev.order_number);
      end if;
      -- an order whose money is moving or needs checking is never changed underneath it
      reuse := coalesce(p->'reuse' = 'true'::jsonb, false)
        and prev.status = 'new' and prev.payment_status = 'unpaid' and prev.payment_method = 'online'
        and not exists (select 1 from public.payments x where x.order_id = prev.id
          and (x.status in ('paid', 'review') or (x.status = 'pending' and x.provider_status in ('pending', 'completed'))));
      if reuse then held := public.held_by_order(prev.id); end if;
    end if;
  end if;

  priced := public.price_order(
    p->'lines', case when coalesce(p->>'zoneId', '') ~* uuid_re then (p->>'zoneId')::uuid end, p->>'code', held
  );
  if not (priced->>'ok')::boolean then return priced; end if;
  if (priced->>'zoneRequired')::boolean and priced->>'zone' is null then return jsonb_build_object('ok', false, 'error', 'ZONE_REQUIRED'); end if;
  if priced->>'discountProblem' is not null then return jsonb_build_object('ok', false, 'error', 'DISCOUNT_INVALID'); end if;
  v_total := (priced->>'total')::numeric;
  if v_total < 2 then return jsonb_build_object('ok', false, 'error', 'ONLINE_UNAVAILABLE'); end if;
  -- a logo must be a file that was really uploaded
  if exists (select 1 from jsonb_array_elements(priced->'items') i where i->>'logo_path' <> ''
      and not exists (select 1 from storage.objects o where o.bucket_id = 'media' and o.name = i->>'logo_path'))
  then return jsonb_build_object('ok', false, 'error', 'LOGO_REQUIRED'); end if;

  begin
    made := public.create_order(jsonb_build_object(
      'checkout_key', coalesce(key::text, ''),
      'previous_order_id', coalesce(prev.id::text, ''),
      'reuse', reuse,
      'customer_name', btrim(p->>'name'),
      'customer_phone', p->>'phone',
      'customer_email', coalesce(p->>'email', ''),
      'zone_id', coalesce(priced->'zone'->>'id', ''),
      'zone_name_en', coalesce(priced->'zone'->>'name_en', ''),
      'zone_name_ar', coalesce(priced->'zone'->>'name_ar', ''),
      'area', btrim(p->>'area'),
      'villa_number', btrim(p->>'villa'),
      'location_url', p->>'locationUrl',
      'address', btrim(coalesce(p->>'address', '')),
      'notes', btrim(coalesce(p->>'notes', '')),
      'payment_method', 'online',
      'language', p->>'language',
      'subtotal', priced->'subtotal',
      'discount_code', case when (priced->>'discountAmount')::numeric > 0 then upper(btrim(p->>'code')) else '' end,
      'discount_id', case when (priced->>'discountAmount')::numeric > 0 then priced->>'discountId' else '' end,
      'discount_amount', priced->'discountAmount',
      'delivery_fee', priced->'deliveryFee',
      'total', priced->'total',
      'items', priced->'items'
    ));
  exception when raise_exception then
    -- everything create_order had started is undone
    if sqlerrm like 'OUT_OF_STOCK:%' then return jsonb_build_object('ok', false, 'error', 'OUT_OF_STOCK', 'productId', split_part(sqlerrm, ':', 2)); end if;
    if sqlerrm = 'DISCOUNT_UNAVAILABLE' then return jsonb_build_object('ok', false, 'error', 'DISCOUNT_INVALID'); end if;
    raise;
  end;

  return jsonb_build_object('ok', true, 'public_token', made->>'public_token', 'order_number', made->>'order_number');
end $$;

-- Knowing an order's unguessable token is what lets a customer see it.
create or replace function public.get_order(_token uuid) returns jsonb
language sql security definer stable
set search_path = ''
as $$
  select jsonb_build_object(
    'order_number', o.order_number, 'invoice_number', o.invoice_number, 'public_token', o.public_token, 'status', o.status,
    'payment_method', o.payment_method, 'payment_status', o.payment_status, 'customer_name', o.customer_name,
    'customer_phone', o.customer_phone, 'customer_email', o.customer_email, 'zone_name_en', o.zone_name_en,
    'zone_name_ar', o.zone_name_ar, 'area', o.area, 'villa_number', o.villa_number, 'location_url', o.location_url,
    'address', o.address, 'notes', o.notes, 'subtotal', o.subtotal, 'discount_code', o.discount_code,
    'discount_amount', o.discount_amount, 'delivery_fee', o.delivery_fee, 'total', o.total, 'created_at', o.created_at,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'name_en', i.name_en, 'name_ar', i.name_ar, 'options_en', i.options_en, 'options_ar', i.options_ar,
        'image_url', i.image_url, 'unit_price', i.unit_price, 'quantity', i.quantity, 'line_total', i.line_total,
        'logo_path', i.logo_path, 'custom_note', i.custom_note))
      from public.order_items i where i.order_id = o.id), '[]'::jsonb))
  from public.orders o where o.public_token = _token
$$;

-- The order a browser's private checkout key belongs to.
create or replace function public.checkout_state(_key uuid) returns jsonb
language sql security definer stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id, 'public_token', o.public_token, 'order_number', o.order_number, 'status', o.status,
    'payment_status', o.payment_status, 'payment_method', o.payment_method, 'customer_phone', o.customer_phone,
    'area', o.area, 'villa_number', o.villa_number, 'paid_at', o.paid_at, 'discount_code', o.discount_code,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'product_id', i.product_id, 'options_en', i.options_en, 'quantity', i.quantity, 'logo_path', i.logo_path, 'custom_note', i.custom_note))
      from public.order_items i where i.order_id = o.id), '[]'::jsonb))
  from public.orders o where o.checkout_key = _key
$$;

create or replace function public.payment_state(_token uuid) returns jsonb
language sql security definer stable
set search_path = ''
as $$
  select jsonb_build_object(
    'order', jsonb_build_object('order_number', o.order_number, 'total', o.total, 'status', o.status,
      'payment_method', o.payment_method, 'payment_status', o.payment_status),
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x.id, 'intent_id', x.intent_id, 'status', x.status, 'provider_status', x.provider_status,
        'redirect_url', x.redirect_url, 'created_at', x.created_at) order by x.created_at desc)
      from public.payments x where x.order_id = o.id), '[]'::jsonb))
  from public.orders o where o.public_token = _token
$$;

-- What every visitor's page is built from, and whether this host's server key is the trusted one.
create or replace function public.shop_config(_key text default null) returns jsonb
language plpgsql security definer stable
set search_path = ''
as $$
declare
  site jsonb;
  pay jsonb;
begin
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into site
    from public.site_settings s cross join lateral jsonb_each(s.data) e
    where s.id = 1 and e.key in ('logo_url', 'announcement', 'hero', 'story', 'promo', 'contact', 'payment', 'invoice');
  select data into pay from public.payment_settings where id = 1;
  return jsonb_build_object(
    'settings', site,
    'payment', jsonb_build_object('webhook_url', pay->'webhook_url', 'webhook_registered_at', pay->'webhook_registered_at', 'online_enabled', pay->'online_enabled'),
    'customerAlerts', (select n.data->'customer' from public.notification_settings n where n.id = 1),
    'serverKnown', coalesce(public.server_key_ok(_key), false)
  );
end $$;

-- One-time permission for the server to store a customer's logo after it has checked the file.
create table public.upload_tickets (
  path text primary key,
  expires_at timestamptz not null default now() + interval '2 minutes'
);
revoke all on public.upload_tickets from public, anon, authenticated;
grant all on public.upload_tickets to service_role;
alter table public.upload_tickets enable row level security;

create or replace function public.upload_allowed(_name text) returns boolean
language sql security definer stable
set search_path = ''
as $$
  select exists (select 1 from public.upload_tickets t where t.path = _name and t.expires_at > now())
$$;

create policy "Server-approved customer logo uploads" on storage.objects
  for insert to anon
  with check (bucket_id = 'media' and public.upload_allowed(name));

-- Everything that records a payment. Refused without the server key.
create or replace function public.server_action(_key text, p jsonb) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  o public.orders;
  pay_id uuid;
  amount integer;
begin
  if not coalesce(public.server_key_ok(_key), false) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;

  case p->>'action'
  when 'begin' then
    select * into o from public.orders where public_token = (p->>'token')::uuid for update;
    if not found or o.payment_method <> 'online' or o.payment_status <> 'unpaid' or o.status = 'cancelled' then
      return jsonb_build_object('error', 'NOT_PAYABLE');
    end if;
    amount := round(o.total * 100)::integer;
    if amount < 200 then return jsonb_build_object('error', 'UNAVAILABLE'); end if;
    -- a payment that never reached Ziina is closed after a minute
    update public.payments set status = 'failed', error_message = 'NOT_CREATED'
      where order_id = o.id and status = 'creating' and intent_id is null and created_at < now() - interval '1 minute';
    begin
      insert into public.payments (order_id, amount_minor, currency, status) values (o.id, amount, 'AED', 'creating') returning id into pay_id;
    exception when unique_violation then
      return jsonb_build_object('error', 'BUSY');
    end;
    return jsonb_build_object('id', pay_id, 'amount', amount);
  when 'attach' then
    update public.payments set intent_id = p->>'intent_id', operation_id = p->>'operation_id', redirect_url = p->>'url',
      status = 'pending', provider_status = p->>'status'
      where id = (p->>'id')::uuid and status = 'creating';
    return jsonb_build_object('ok', found);
  when 'fail' then
    update public.payments set status = 'failed', error_message = left(p->>'code', 100) where id = (p->>'id')::uuid and status = 'creating';
    return jsonb_build_object('ok', found);
  when 'result' then
    return jsonb_build_object('result', public.apply_payment_result(
      p->>'intent_id', p->>'status', (p->>'amount')::integer, p->>'currency', coalesce(p->'details', '{}'::jsonb)));
  when 'event_lookup' then
    return jsonb_build_object(
      'seen', exists (select 1 from public.payment_events e where e.event_hash = p->>'hash'),
      'known', exists (select 1 from public.payments x where x.intent_id = p->>'intent_id'));
  when 'event' then
    insert into public.payment_events (event_hash, event, intent_id, provider_status, result)
      values (p->>'hash', p->>'event', p->>'intent_id', p->>'provider_status', p->>'result')
      on conflict (event_hash) do nothing;
    return jsonb_build_object('ok', true);
  when 'webhook_registered' then
    update public.payment_settings set data = data || jsonb_build_object(
      'webhook_url', p->>'url', 'webhook_registered_at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
      where id = 1;
    return jsonb_build_object('ok', found);
  when 'allow_upload' then
    if coalesce(p->>'path', '') !~ '^customer-logos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$' then
      raise exception 'INVALID_PATH';
    end if;
    delete from public.upload_tickets where expires_at < now();
    insert into public.upload_tickets (path) values (p->>'path') on conflict (path) do nothing;
    return jsonb_build_object('ok', true);
  else
    raise exception 'UNKNOWN_ACTION';
  end case;
end $$;

-- A copy of the site without the master key cannot send alerts itself, so the database asks the main site to send them.
-- Each request carries a new one-time number that the main site checks and removes.
create table public.alert_pings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);
revoke all on public.alert_pings from public, anon, authenticated;
grant all on public.alert_pings to service_role;
alter table public.alert_pings enable row level security;

create or replace function public.ping_alert_sender() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  ping uuid;
begin
  if not exists (select 1 from added) then return null; end if;
  delete from public.alert_pings where created_at < now() - interval '1 day';
  insert into public.alert_pings default values returning id into ping;
  perform net.http_post(
    url := 'https://jachoco.lovable.app/api/public/notifications/dispatch',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-alert-ping', ping));
  return null;
exception when others then
  -- sending is also retried on a schedule; an alert must never stop an order
  raise warning 'ping_alert_sender failed: %', sqlerrm;
  return null;
end $$;

create trigger notification_deliveries_ping
  after insert on public.notification_deliveries
  referencing new table as added
  for each statement execute function public.ping_alert_sender();

-- Supabase grants new functions to visitors by default: close everything, then open only what is meant to be public.
revoke all on function public.server_key_ok(text) from public, anon, authenticated;
revoke all on function public.set_server_key(text) from public, anon, authenticated;
revoke all on function public.held_by_order(uuid) from public, anon, authenticated;
revoke all on function public.ping_alert_sender() from public, anon, authenticated;
grant execute on function public.set_server_key(text) to authenticated, service_role;

revoke all on function public.quote_order(jsonb) from public;
revoke all on function public.place_order(jsonb) from public;
revoke all on function public.get_order(uuid) from public;
revoke all on function public.checkout_state(uuid) from public;
revoke all on function public.payment_state(uuid) from public;
revoke all on function public.shop_config(text) from public;
revoke all on function public.upload_allowed(text) from public;
revoke all on function public.server_action(text, jsonb) from public;
grant execute on function public.quote_order(jsonb), public.place_order(jsonb), public.get_order(uuid),
  public.checkout_state(uuid), public.payment_state(uuid), public.shop_config(text),
  public.upload_allowed(text), public.server_action(text, jsonb) to anon, authenticated, service_role;
