alter table public.products add column allows_logo boolean not null default false;

alter table public.orders
  add column area text not null default '',
  add column villa_number text not null default '',
  add column location_url text not null default '';

alter table public.order_items
  add column logo_path text,
  add column custom_note text not null default '';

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
  insert into public.orders (order_number, invoice_number, payment_method, customer_name, customer_phone, customer_email, zone_id, zone_name_en, zone_name_ar, area, villa_number, location_url, address, notes, subtotal, discount_code, discount_amount, delivery_fee, total, language)
  values ('AJ-' || n, 'INV-' || to_char(now() at time zone 'Asia/Dubai', 'YYYY') || '-' || lpad(n::text, 5, '0'),
    coalesce(p->>'payment_method','pending'), p->>'customer_name', p->>'customer_phone', nullif(p->>'customer_email',''),
    nullif(p->>'zone_id','')::uuid, coalesce(p->>'zone_name_en',''), coalesce(p->>'zone_name_ar',''),
    coalesce(p->>'area',''), coalesce(p->>'villa_number',''), coalesce(p->>'location_url',''),
    coalesce(p->>'address',''), coalesce(p->>'notes',''),
    (p->>'subtotal')::numeric, nullif(p->>'discount_code',''), coalesce((p->>'discount_amount')::numeric,0), coalesce((p->>'delivery_fee')::numeric,0), (p->>'total')::numeric, coalesce(p->>'language','en'))
  returning * into o;

  insert into public.order_items (order_id, product_id, name_en, name_ar, options_en, options_ar, image_url, unit_price, quantity, line_total, logo_path, custom_note)
  select o.id, (value->>'product_id')::uuid, value->>'name_en', value->>'name_ar', coalesce(value->>'options_en',''), coalesce(value->>'options_ar',''), nullif(value->>'image_url',''),
    (value->>'unit_price')::numeric, (value->>'quantity')::int, (value->>'line_total')::numeric,
    nullif(value->>'logo_path',''), coalesce(value->>'custom_note','')
  from jsonb_array_elements(p->'items');

  return jsonb_build_object('public_token', o.public_token, 'order_number', o.order_number);
end $$;
revoke execute on function public.create_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_order(jsonb) to service_role;