-- roles
create type public.app_role as enum ('admin');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users read their own roles" on public.user_roles for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

-- categories
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_en text not null,
  name_ar text not null,
  description_en text not null default '',
  description_ar text not null default '',
  image_url text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
grant select on public.categories to anon;
grant select, insert, update, delete on public.categories to authenticated;
grant all on public.categories to service_role;
alter table public.categories enable row level security;
create policy "Visitors read active categories" on public.categories for select to anon using (is_active);
create policy "Signed-in read categories" on public.categories for select to authenticated using (is_active or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admin adds categories" on public.categories for insert to authenticated with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin edits categories" on public.categories for update to authenticated using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin deletes categories" on public.categories for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

-- products
create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  slug text not null unique,
  name_en text not null,
  name_ar text not null,
  description_en text not null default '',
  description_ar text not null default '',
  price numeric(10,2) not null check (price >= 0),
  compare_at_price numeric(10,2) check (compare_at_price is null or compare_at_price >= 0),
  stock integer not null default 0 check (stock >= 0),
  low_stock_threshold integer not null default 5,
  images jsonb not null default '[]'::jsonb,
  options jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  is_featured boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_category_id_idx on public.products (category_id);
grant select on public.products to anon;
grant select, insert, update, delete on public.products to authenticated;
grant all on public.products to service_role;
alter table public.products enable row level security;
create policy "Visitors read active products" on public.products for select to anon using (is_active);
create policy "Signed-in read products" on public.products for select to authenticated using (is_active or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admin adds products" on public.products for insert to authenticated with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin edits products" on public.products for update to authenticated using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin deletes products" on public.products for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

-- delivery zones
create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  name_en text not null,
  name_ar text not null,
  fee numeric(10,2) not null default 0 check (fee >= 0),
  free_over numeric(10,2) check (free_over is null or free_over >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
grant select on public.delivery_zones to anon;
grant select, insert, update, delete on public.delivery_zones to authenticated;
grant all on public.delivery_zones to service_role;
alter table public.delivery_zones enable row level security;
create policy "Visitors read active zones" on public.delivery_zones for select to anon using (is_active);
create policy "Signed-in read zones" on public.delivery_zones for select to authenticated using (is_active or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admin adds zones" on public.delivery_zones for insert to authenticated with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin edits zones" on public.delivery_zones for update to authenticated using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin deletes zones" on public.delivery_zones for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

-- discounts (admin only)
create table public.discounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  kind text not null default 'percent' check (kind in ('percent','fixed')),
  value numeric(10,2) not null check (value >= 0),
  min_order numeric(10,2) not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  max_uses integer,
  used_count integer not null default 0,
  is_active boolean not null default true,
  note text not null default '',
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.discounts to authenticated;
grant all on public.discounts to service_role;
alter table public.discounts enable row level security;
create policy "Admin reads discounts" on public.discounts for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin adds discounts" on public.discounts for insert to authenticated with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin edits discounts" on public.discounts for update to authenticated using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin deletes discounts" on public.discounts for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

-- orders
create sequence public.order_number_seq start 1001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  invoice_number text not null unique,
  public_token uuid not null unique default gen_random_uuid(),
  status text not null default 'new' check (status in ('new','confirmed','preparing','out_for_delivery','delivered','cancelled')),
  payment_method text not null default 'pending' check (payment_method in ('pending','cod','bank_transfer','online')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','paid','refunded')),
  paid_at timestamptz,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  zone_id uuid references public.delivery_zones(id) on delete set null,
  zone_name_en text not null default '',
  zone_name_ar text not null default '',
  address text not null,
  notes text not null default '',
  admin_notes text not null default '',
  subtotal numeric(10,2) not null,
  discount_code text,
  discount_amount numeric(10,2) not null default 0,
  delivery_fee numeric(10,2) not null default 0,
  total numeric(10,2) not null,
  language text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_created_at_idx on public.orders (created_at desc);
create index orders_status_idx on public.orders (status);
create index orders_customer_phone_idx on public.orders (customer_phone);
create index orders_zone_id_idx on public.orders (zone_id);
grant select, update, delete on public.orders to authenticated;
grant all on public.orders to service_role;
grant usage, select on sequence public.order_number_seq to service_role;
alter table public.orders enable row level security;
create policy "Admin reads orders" on public.orders for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin edits orders" on public.orders for update to authenticated using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin deletes orders" on public.orders for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  name_en text not null,
  name_ar text not null,
  options_en text not null default '',
  options_ar text not null default '',
  image_url text,
  unit_price numeric(10,2) not null,
  quantity integer not null check (quantity > 0),
  line_total numeric(10,2) not null
);
create index order_items_order_id_idx on public.order_items (order_id);
create index order_items_product_id_idx on public.order_items (product_id);
grant select on public.order_items to authenticated;
grant all on public.order_items to service_role;
alter table public.order_items enable row level security;
create policy "Admin reads order items" on public.order_items for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

-- site settings (single row)
create table public.site_settings (
  id integer primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
grant select on public.site_settings to anon;
grant select, update on public.site_settings to authenticated;
grant all on public.site_settings to service_role;
alter table public.site_settings enable row level security;
create policy "Visitors read settings" on public.site_settings for select to anon using (true);
create policy "Signed-in read settings" on public.site_settings for select to authenticated using (true);
create policy "Admin edits settings" on public.site_settings for update to authenticated using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));

-- updated_at
create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;
create trigger products_touch before update on public.products for each row execute function public.touch_updated_at();
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();
create trigger settings_touch before update on public.site_settings for each row execute function public.touch_updated_at();

-- stock comes back when an order is cancelled, and is taken again if it is re-opened
create or replace function public.orders_cancel_stock() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.products p set stock = p.stock + oi.quantity
      from (select product_id, sum(quantity)::int as quantity from public.order_items where order_id = new.id and product_id is not null group by product_id) oi
      where oi.product_id = p.id;
  elsif old.status = 'cancelled' and new.status <> 'cancelled' then
    update public.products p set stock = greatest(p.stock - oi.quantity, 0)
      from (select product_id, sum(quantity)::int as quantity from public.order_items where order_id = new.id and product_id is not null group by product_id) oi
      where oi.product_id = p.id;
  end if;
  if new.payment_status = 'paid' and old.payment_status <> 'paid' then new.paid_at = now(); end if;
  if new.payment_status <> 'paid' then new.paid_at = null; end if;
  return new;
end $$;
revoke execute on function public.orders_cancel_stock() from public, anon, authenticated;
create trigger orders_cancel_stock before update on public.orders for each row execute function public.orders_cancel_stock();

-- place an order atomically (called by the server only)
create or replace function public.create_order(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n bigint;
  o public.orders;
  it jsonb;
  pid uuid;
  q integer;
  did uuid;
begin
  for it in select value from jsonb_array_elements(p->'items') order by value->>'product_id' loop
    pid := (it->>'product_id')::uuid;
    q := (it->>'quantity')::int;
    update public.products set stock = stock - q where id = pid and is_active and stock >= q;
    if not found then raise exception 'OUT_OF_STOCK:%', pid; end if;
  end loop;

  did := nullif(p->>'discount_id','')::uuid;
  if did is not null then
    update public.discounts set used_count = used_count + 1 where id = did and is_active and (max_uses is null or used_count < max_uses);
    if not found then raise exception 'DISCOUNT_UNAVAILABLE'; end if;
  end if;

  n := nextval('public.order_number_seq');
  insert into public.orders (order_number, invoice_number, payment_method, customer_name, customer_phone, customer_email, zone_id, zone_name_en, zone_name_ar, address, notes, subtotal, discount_code, discount_amount, delivery_fee, total, language)
  values ('AJ-' || n, 'INV-' || to_char(now() at time zone 'Asia/Dubai', 'YYYY') || '-' || lpad(n::text, 5, '0'),
    coalesce(p->>'payment_method','pending'), p->>'customer_name', p->>'customer_phone', nullif(p->>'customer_email',''),
    nullif(p->>'zone_id','')::uuid, coalesce(p->>'zone_name_en',''), coalesce(p->>'zone_name_ar',''), p->>'address', coalesce(p->>'notes',''),
    (p->>'subtotal')::numeric, nullif(p->>'discount_code',''), coalesce((p->>'discount_amount')::numeric,0), coalesce((p->>'delivery_fee')::numeric,0), (p->>'total')::numeric, coalesce(p->>'language','en'))
  returning * into o;

  insert into public.order_items (order_id, product_id, name_en, name_ar, options_en, options_ar, image_url, unit_price, quantity, line_total)
  select o.id, (value->>'product_id')::uuid, value->>'name_en', value->>'name_ar', coalesce(value->>'options_en',''), coalesce(value->>'options_ar',''), nullif(value->>'image_url',''),
    (value->>'unit_price')::numeric, (value->>'quantity')::int, (value->>'line_total')::numeric
  from jsonb_array_elements(p->'items');

  return jsonb_build_object('public_token', o.public_token, 'order_number', o.order_number);
end $$;
revoke execute on function public.create_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_order(jsonb) to service_role;

-- reports (run as the signed-in admin; row rules still apply)
create or replace function public.admin_sales_by_day(_from date, _to date)
returns table (day date, orders bigint, revenue numeric) language sql stable security invoker set search_path = public as $$
  select d::date, count(o.id), coalesce(sum(o.total), 0)
  from generate_series(_from, _to, interval '1 day') d
  left join public.orders o on (o.created_at at time zone 'Asia/Dubai')::date = d::date and o.status <> 'cancelled'
  group by d order by d
$$;
create or replace function public.admin_top_products(_from date, _to date)
returns table (name_en text, name_ar text, quantity bigint, revenue numeric) language sql stable security invoker set search_path = public as $$
  select oi.name_en, max(oi.name_ar), sum(oi.quantity), sum(oi.line_total)
  from public.order_items oi join public.orders o on o.id = oi.order_id
  where o.status <> 'cancelled' and (o.created_at at time zone 'Asia/Dubai')::date between _from and _to
  group by oi.name_en order by sum(oi.quantity) desc limit 20
$$;
create or replace function public.admin_customers()
returns table (customer_phone text, customer_name text, customer_email text, orders_count bigint, total_spent numeric, last_order_at timestamptz) language sql stable security invoker set search_path = public as $$
  select o.customer_phone, (array_agg(o.customer_name order by o.created_at desc))[1], (array_agg(o.customer_email order by o.created_at desc) filter (where o.customer_email is not null))[1],
    count(*), coalesce(sum(o.total) filter (where o.status <> 'cancelled'), 0), max(o.created_at)
  from public.orders o group by o.customer_phone order by max(o.created_at) desc
$$;
create or replace function public.admin_overview()
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'orders_today', (select count(*) from public.orders where status <> 'cancelled' and (created_at at time zone 'Asia/Dubai')::date = (now() at time zone 'Asia/Dubai')::date),
    'revenue_today', (select coalesce(sum(total),0) from public.orders where status <> 'cancelled' and (created_at at time zone 'Asia/Dubai')::date = (now() at time zone 'Asia/Dubai')::date),
    'revenue_month', (select coalesce(sum(total),0) from public.orders where status <> 'cancelled' and date_trunc('month', created_at at time zone 'Asia/Dubai') = date_trunc('month', now() at time zone 'Asia/Dubai')),
    'orders_total', (select count(*) from public.orders),
    'new_orders', (select count(*) from public.orders where status = 'new'),
    'unpaid_orders', (select count(*) from public.orders where payment_status = 'unpaid' and status <> 'cancelled'),
    'unpaid_amount', (select coalesce(sum(total),0) from public.orders where payment_status = 'unpaid' and status <> 'cancelled'),
    'customers', (select count(distinct customer_phone) from public.orders),
    'low_stock', (select count(*) from public.products where stock <= low_stock_threshold)
  )
$$;
revoke execute on function public.admin_sales_by_day(date, date), public.admin_top_products(date, date), public.admin_customers(), public.admin_overview() from public, anon;
grant execute on function public.admin_sales_by_day(date, date), public.admin_top_products(date, date), public.admin_customers(), public.admin_overview() to authenticated, service_role;

-- store images: only the admin can upload, replace or remove
create policy "Admin reads media" on storage.objects for select to authenticated using (bucket_id = 'media' and (select public.has_role((select auth.uid()), 'admin')));
create policy "Admin uploads media" on storage.objects for insert to authenticated with check (bucket_id = 'media' and (select public.has_role((select auth.uid()), 'admin')));
create policy "Admin replaces media" on storage.objects for update to authenticated using (bucket_id = 'media' and (select public.has_role((select auth.uid()), 'admin'))) with check (bucket_id = 'media' and (select public.has_role((select auth.uid()), 'admin')));
create policy "Admin removes media" on storage.objects for delete to authenticated using (bucket_id = 'media' and (select public.has_role((select auth.uid()), 'admin')));

-- starting content
insert into public.site_settings (id, data) values (1, '{}'::jsonb);

insert into public.categories (id, slug, name_en, name_ar, sort_order) values
  ('00000000-0000-0000-0000-0000000000a1', 'chocolate-boxes', 'Chocolate Boxes', 'علب الشوكولاتة', 1),
  ('00000000-0000-0000-0000-0000000000a2', 'trays', 'Trays', 'الصواني', 2);

insert into public.products (category_id, slug, name_en, name_ar, price, stock, images, is_featured, sort_order) values
  ('00000000-0000-0000-0000-0000000000a1', 'crunchy', 'Crunchy', 'كرانشي', 68, 25, '["/__l5e/assets-v1/5f7e3ad8-3d78-431b-89b5-03b7c1e69b27/crunchy.jpg"]', true, 1),
  ('00000000-0000-0000-0000-0000000000a1', 'wafer', 'Wafer', 'ويفر', 68, 25, '["/__l5e/assets-v1/90af6d47-e166-487f-8b84-8f707a227922/wafer.jpg"]', true, 2),
  ('00000000-0000-0000-0000-0000000000a1', 'sesame-choco', 'Sesame Choco', 'سمسمية', 68, 25, '["/__l5e/assets-v1/1079aaf0-e8a7-43e7-a2aa-d4fc8bbc2c74/sesame-choco.jpg"]', true, 3),
  ('00000000-0000-0000-0000-0000000000a1', 'hibat-dubai', 'Hibat Dubai', 'هبة دبي', 68, 25, '["/__l5e/assets-v1/609a8dbd-871b-4610-9479-e7e4fce9ded4/hibat-dubai.jpg"]', true, 4),
  ('00000000-0000-0000-0000-0000000000a1', 'choco-flakes', 'Choco Flakes', 'شوكوفليكس', 68, 25, '["/__l5e/assets-v1/0477197c-5b92-4138-a25b-a37e464eea06/choco-flakes.jpg"]', true, 5),
  ('00000000-0000-0000-0000-0000000000a1', 'rocky-road', 'Rocky Road', 'روكي رود', 68, 25, '["/__l5e/assets-v1/74fd5a85-5077-4561-b207-257d8b31b749/rocky-road.jpg"]', true, 6);

insert into public.delivery_zones (name_en, name_ar, fee, sort_order) values
  ('Abu Dhabi', 'أبوظبي', 0, 1),
  ('Dubai', 'دبي', 0, 2),
  ('Sharjah', 'الشارقة', 0, 3),
  ('Ajman', 'عجمان', 0, 4),
  ('Umm Al Quwain', 'أم القيوين', 0, 5),
  ('Ras Al Khaimah', 'رأس الخيمة', 0, 6),
  ('Fujairah', 'الفجيرة', 0, 7);