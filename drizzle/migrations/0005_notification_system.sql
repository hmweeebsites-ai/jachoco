create table public.notification_settings (
  id integer primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
grant select, update on public.notification_settings to authenticated;
grant all on public.notification_settings to service_role;
alter table public.notification_settings enable row level security;
create policy "Admin reads notification settings" on public.notification_settings for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin edits notification settings" on public.notification_settings for update to authenticated using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
create trigger notification_settings_touch before update on public.notification_settings for each row execute function public.touch_updated_at();

insert into public.notification_settings (id, data) values (1, '{
  "admin": {
    "in_app": {"enabled": true, "events": {"new_order": true, "status_change": true, "cancelled": true, "low_stock": true, "out_of_stock": true}},
    "push": {"enabled": true, "events": {"new_order": true, "status_change": false, "cancelled": true, "low_stock": true, "out_of_stock": true}},
    "email": {"enabled": true, "events": {"new_order": true, "status_change": false, "cancelled": false, "low_stock": true, "out_of_stock": true}}
  },
  "customer": {
    "push": {"enabled": true},
    "email": {"enabled": false},
    "whatsapp": {"enabled": false},
    "events": {"placed": true, "confirmed": true, "preparing": true, "out_for_delivery": true, "delivered": true, "cancelled": true}
  },
  "sound": {"enabled": true, "volume": 0.7},
  "language": "en"
}'::jsonb);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  dedupe_key text not null unique,
  order_id uuid references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_created_at_idx on public.notifications (created_at desc);
create index notifications_unread_idx on public.notifications (created_at desc) where read_at is null;
create index notifications_order_id_idx on public.notifications (order_id);
create index notifications_product_id_idx on public.notifications (product_id);
grant select, update, delete on public.notifications to authenticated;
grant all on public.notifications to service_role;
alter table public.notifications enable row level security;
create policy "Admin reads notifications" on public.notifications for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin marks notifications" on public.notifications for update to authenticated using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin deletes notifications" on public.notifications for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  audience text not null check (audience in ('admin','order')),
  user_id uuid,
  order_id uuid references public.orders(id) on delete cascade,
  lang text not null default 'en',
  created_at timestamptz not null default now()
);
create index push_subscriptions_order_id_idx on public.push_subscriptions (order_id);
create index push_subscriptions_audience_idx on public.push_subscriptions (audience);
grant select, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;
alter table public.push_subscriptions enable row level security;
create policy "Admin reads push devices" on public.push_subscriptions for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin removes push devices" on public.push_subscriptions for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null,
  kind text not null,
  channel text not null check (channel in ('push','email_admin','email_customer','whatsapp')),
  audience text not null check (audience in ('admin','customer')),
  subscription_id uuid references public.push_subscriptions(id) on delete cascade,
  order_id uuid references public.orders(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  lang text not null default 'en',
  status text not null default 'pending' check (status in ('pending','sending','sent','failed','skipped')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index notification_deliveries_once_idx on public.notification_deliveries (dedupe_key, channel, coalesce(subscription_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index notification_deliveries_due_idx on public.notification_deliveries (next_attempt_at) where status in ('pending','sending');
create index notification_deliveries_created_at_idx on public.notification_deliveries (created_at desc);
create index notification_deliveries_order_id_idx on public.notification_deliveries (order_id);
create index notification_deliveries_subscription_id_idx on public.notification_deliveries (subscription_id);
grant select on public.notification_deliveries to authenticated;
grant all on public.notification_deliveries to service_role;
alter table public.notification_deliveries enable row level security;
create policy "Admin reads deliveries" on public.notification_deliveries for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

-- the push signing keys: readable by the server only
create table public.notification_keys (
  id integer primary key default 1 check (id = 1),
  public_key text not null,
  private_key text not null,
  created_at timestamptz not null default now()
);
grant all on public.notification_keys to service_role;
alter table public.notification_keys enable row level security;

create or replace function public.notif_on(s jsonb, variadic path text[]) returns boolean language sql immutable set search_path = '' as $$
  select coalesce((s #>> path) = 'true', false)
$$;

-- records one event for every channel that is switched on; the same event key is never recorded twice
create or replace function public.emit_notification(_kind text, _key text, _order_id uuid, _product_id uuid, _data jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s jsonb;
  o public.orders;
  ck text;
begin
  select data into s from public.notification_settings where id = 1;
  s := coalesce(s, '{}'::jsonb);

  if public.notif_on(s, 'admin', 'in_app', 'enabled') and public.notif_on(s, 'admin', 'in_app', 'events', _kind) then
    insert into public.notifications (kind, dedupe_key, order_id, product_id, data)
    values (_kind, _key, _order_id, _product_id, _data) on conflict do nothing;
  end if;

  if public.notif_on(s, 'admin', 'push', 'enabled') and public.notif_on(s, 'admin', 'push', 'events', _kind) then
    insert into public.notification_deliveries (dedupe_key, kind, channel, audience, subscription_id, order_id, payload, lang)
    select _key, _kind, 'push', 'admin', ps.id, _order_id, _data, ps.lang from public.push_subscriptions ps where ps.audience = 'admin'
    on conflict do nothing;
  end if;

  if public.notif_on(s, 'admin', 'email', 'enabled') and public.notif_on(s, 'admin', 'email', 'events', _kind) then
    insert into public.notification_deliveries (dedupe_key, kind, channel, audience, order_id, payload, lang)
    values (_key, _kind, 'email_admin', 'admin', _order_id, _data, case when s->>'language' = 'ar' then 'ar' else 'en' end)
    on conflict do nothing;
  end if;

  if _order_id is not null then
    ck := case _kind when 'new_order' then 'placed' when 'cancelled' then 'cancelled' when 'status_change' then _data->>'status' else null end;
    if ck is not null and public.notif_on(s, 'customer', 'events', ck) then
      select * into o from public.orders where id = _order_id;
      if public.notif_on(s, 'customer', 'push', 'enabled') then
        insert into public.notification_deliveries (dedupe_key, kind, channel, audience, subscription_id, order_id, payload, lang)
        select _key || ':customer', _kind, 'push', 'customer', ps.id, _order_id, _data, ps.lang
        from public.push_subscriptions ps where ps.audience = 'order' and ps.order_id = _order_id
        on conflict do nothing;
      end if;
      if public.notif_on(s, 'customer', 'email', 'enabled') and coalesce(o.customer_email, '') <> '' then
        insert into public.notification_deliveries (dedupe_key, kind, channel, audience, order_id, payload, lang)
        values (_key || ':customer', _kind, 'email_customer', 'customer', _order_id, _data, case when o.language = 'ar' then 'ar' else 'en' end)
        on conflict do nothing;
      end if;
    end if;
  end if;
exception when others then
  -- an alert must never stop an order or a stock change
  raise warning 'emit_notification failed: %', sqlerrm;
end $$;
revoke execute on function public.emit_notification(text, text, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.emit_notification(text, text, uuid, uuid, jsonb) to service_role;

create or replace function public.orders_notify() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  d jsonb;
begin
  d := jsonb_build_object('order_number', new.order_number, 'customer_name', new.customer_name, 'total', new.total, 'status', new.status, 'token', new.public_token);
  if tg_op = 'INSERT' then
    perform public.emit_notification('new_order', 'order:' || new.id || ':new', new.id, null, d);
  elsif new.status is distinct from old.status then
    perform public.emit_notification(
      case when new.status = 'cancelled' then 'cancelled' else 'status_change' end,
      'order:' || new.id || ':' || old.status || '>' || new.status || ':' || (extract(epoch from clock_timestamp()) * 1000)::bigint,
      new.id, null, d || jsonb_build_object('old_status', old.status));
  end if;
  return null;
end $$;
revoke execute on function public.orders_notify() from public, anon, authenticated;
create trigger orders_notify_insert after insert on public.orders for each row execute function public.orders_notify();
create trigger orders_notify_status after update of status on public.orders for each row execute function public.orders_notify();

create or replace function public.products_notify_stock() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  k text;
begin
  if not new.is_active then return null; end if;
  if new.stock = 0 and old.stock > 0 then
    k := 'out_of_stock';
  elsif new.stock > 0 and new.stock <= new.low_stock_threshold and old.stock > old.low_stock_threshold then
    k := 'low_stock';
  else
    return null;
  end if;
  perform public.emit_notification(k, 'stock:' || new.id || ':' || k || ':' || (extract(epoch from clock_timestamp()) * 1000)::bigint, null, new.id,
    jsonb_build_object('name_en', new.name_en, 'name_ar', new.name_ar, 'stock', new.stock));
  return null;
end $$;
revoke execute on function public.products_notify_stock() from public, anon, authenticated;
create trigger products_notify_stock after update of stock on public.products for each row execute function public.products_notify_stock();

-- hands out deliveries that are due, each to one sender only
create or replace function public.claim_notification_deliveries(_limit integer)
returns setof public.notification_deliveries language sql security definer set search_path = '' as $$
  update public.notification_deliveries d
  set status = 'sending', attempts = d.attempts + 1, locked_until = now() + interval '2 minutes'
  where d.id in (
    select c.id from public.notification_deliveries c
    where (c.status = 'pending' and c.next_attempt_at <= now()) or (c.status = 'sending' and c.locked_until < now())
    order by c.created_at limit _limit for update skip locked
  )
  returning d.*
$$;
revoke execute on function public.claim_notification_deliveries(integer) from public, anon, authenticated;
grant execute on function public.claim_notification_deliveries(integer) to service_role;

alter publication supabase_realtime add table public.notifications;