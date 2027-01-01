alter table public.orders add column if not exists checkout_key uuid;
comment on column public.orders.checkout_key is 'Random key kept in the customer''s browser; a retry with the same key updates the same unpaid order instead of making another.';
create unique index if not exists orders_checkout_key_idx on public.orders (checkout_key) where checkout_key is not null;

create or replace function public.create_order(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n bigint;
  o public.orders;
  prev public.orders;
  it jsonb;
  pid uuid;
  q integer;
  did uuid;
  key uuid := nullif(p->>'checkout_key','')::uuid;
  reuse boolean := false;
begin
  if key is not null then
    -- two submissions of the same checkout are handled one after the other
    perform pg_advisory_xact_lock(hashtextextended(key::text, 0));
    select * into prev from public.orders where checkout_key = key for update;
    if found then
      if prev.id is distinct from nullif(p->>'previous_order_id','')::uuid then
        -- made by a submission that was running at the same time
        return jsonb_build_object('public_token', prev.public_token, 'order_number', prev.order_number, 'existing', true);
      end if;
      reuse := coalesce((p->>'reuse')::boolean, false) and prev.status = 'new' and prev.payment_status = 'unpaid' and prev.payment_method = 'online';
      if reuse then
        -- give back what the unpaid order was holding before taking the new quantities
        update public.products pr set stock = pr.stock + oi.quantity
          from (select product_id, sum(quantity)::int as quantity from public.order_items where order_id = prev.id and product_id is not null group by product_id) oi
          where oi.product_id = pr.id;
        if prev.discount_code is not null then
          update public.discounts set used_count = greatest(used_count - 1, 0) where code = prev.discount_code;
        end if;
      else
        -- a separate order: the earlier one stays exactly as it is
        update public.orders set checkout_key = null where id = prev.id;
      end if;
    end if;
  end if;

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

  if reuse then
    -- a payment page opened for a different amount must not be used any more
    if (p->>'total')::numeric <> prev.total then
      update public.payments set status = 'cancelled', error_message = 'REPLACED' where order_id = prev.id and status in ('creating','pending');
    end if;
    update public.orders set
      customer_name = p->>'customer_name', customer_phone = p->>'customer_phone', customer_email = nullif(p->>'customer_email',''),
      zone_id = nullif(p->>'zone_id','')::uuid, zone_name_en = coalesce(p->>'zone_name_en',''), zone_name_ar = coalesce(p->>'zone_name_ar',''),
      area = coalesce(p->>'area',''), villa_number = coalesce(p->>'villa_number',''), location_url = coalesce(p->>'location_url',''),
      address = coalesce(p->>'address',''), notes = coalesce(p->>'notes',''),
      subtotal = (p->>'subtotal')::numeric, discount_code = nullif(p->>'discount_code',''), discount_amount = coalesce((p->>'discount_amount')::numeric,0),
      delivery_fee = coalesce((p->>'delivery_fee')::numeric,0), total = (p->>'total')::numeric, language = coalesce(p->>'language','en')
    where id = prev.id
    returning * into o;
    delete from public.order_items where order_id = prev.id;
  else
    n := nextval('public.order_number_seq');
    insert into public.orders (order_number, invoice_number, checkout_key, payment_method, customer_name, customer_phone, customer_email, zone_id, zone_name_en, zone_name_ar, area, villa_number, location_url, address, notes, subtotal, discount_code, discount_amount, delivery_fee, total, language)
    values ('JA-' || n, 'INV-' || to_char(now() at time zone 'Asia/Dubai', 'YYYY') || '-' || lpad(n::text, 5, '0'), key,
      coalesce(p->>'payment_method','pending'), p->>'customer_name', p->>'customer_phone', nullif(p->>'customer_email',''),
      nullif(p->>'zone_id','')::uuid, coalesce(p->>'zone_name_en',''), coalesce(p->>'zone_name_ar',''),
      coalesce(p->>'area',''), coalesce(p->>'villa_number',''), coalesce(p->>'location_url',''),
      coalesce(p->>'address',''), coalesce(p->>'notes',''),
      (p->>'subtotal')::numeric, nullif(p->>'discount_code',''), coalesce((p->>'discount_amount')::numeric,0), coalesce((p->>'delivery_fee')::numeric,0), (p->>'total')::numeric, coalesce(p->>'language','en'))
    returning * into o;
  end if;

  insert into public.order_items (order_id, product_id, name_en, name_ar, options_en, options_ar, image_url, unit_price, quantity, line_total, logo_path, custom_note)
  select o.id, (value->>'product_id')::uuid, value->>'name_en', value->>'name_ar', coalesce(value->>'options_en',''), coalesce(value->>'options_ar',''), nullif(value->>'image_url',''),
    (value->>'unit_price')::numeric, (value->>'quantity')::int, (value->>'line_total')::numeric,
    nullif(value->>'logo_path',''), coalesce(value->>'custom_note','')
  from jsonb_array_elements(p->'items');

  return jsonb_build_object('public_token', o.public_token, 'order_number', o.order_number, 'reused', reuse);
end $$;
revoke execute on function public.create_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_order(jsonb) to service_role;

-- One order takes one successful payment. A second completed payment is set aside for the owner to refund.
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
    if exists (select 1 from public.payments x where x.order_id = p.order_id and x.id <> p.id and x.status = 'paid') then
      update public.payments set status = 'review', provider_status = _provider_status, error_message = 'DUPLICATE_PAYMENT',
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
  -- a closed attempt is not reopened when another one has taken its place
  if st = 'pending' and p.status in ('failed','cancelled') and (coalesce(p.error_message, '') = 'REPLACED'
     or exists (select 1 from public.payments x where x.order_id = p.order_id and x.id <> p.id and x.status in ('creating','pending'))) then
    return p.status;
  end if;
  update public.payments set status = st, provider_status = _provider_status,
    error_message = case when st = 'failed' then nullif(left(coalesce(_details->>'error', ''), 300), '') when p.error_message = 'REPLACED' then 'REPLACED' else null end,
    details = coalesce(_details, '{}'::jsonb), verified_at = now() where id = p.id;
  return st;
end $$;
revoke execute on function public.apply_payment_result(text, text, integer, text, jsonb) from public, anon, authenticated;
grant execute on function public.apply_payment_result(text, text, integer, text, jsonb) to service_role;