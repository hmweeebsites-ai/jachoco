-- The one place an order is priced. Prices, stock, delivery fee and discount all come from the shop's own rows;
-- nothing the caller sends is used as a price. Only called from inside other database functions.
create or replace function public.price_order(
  _lines jsonb, _zone_id uuid, _code text, _held jsonb default null, _now timestamptz default now()
) returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  line jsonb;
  grp jsonb;
  choices jsonb;
  choice jsonb;
  p public.products;
  d public.discounts;
  z public.delivery_zones;
  pid uuid;
  qty integer;
  wanted jsonb := '{}'::jsonb;
  total_wanted integer;
  held_qty integer;
  custom boolean;
  logo text;
  unit numeric;
  i integer;
  pick integer;
  parts_en text[];
  parts_ar text[];
  items jsonb := '[]'::jsonb;
  subtotal numeric := 0;
  v_code text := upper(btrim(coalesce(_code, '')));
  used integer;
  problem text;
  discount numeric := 0;
  discount_id uuid;
  after_discount numeric;
  fee numeric := 0;
  zone jsonb;
begin
  if jsonb_typeof(_lines) is distinct from 'array' then raise exception 'INVALID_ORDER'; end if;
  if jsonb_array_length(_lines) = 0 then return jsonb_build_object('ok', false, 'error', 'EMPTY'); end if;
  if jsonb_array_length(_lines) > 50 or length(v_code) > 40 then raise exception 'INVALID_ORDER'; end if;

  for line in select t.value from jsonb_array_elements(_lines) with ordinality as t(value, n) order by t.n loop
    if jsonb_typeof(line) is distinct from 'object'
       or coalesce(line->>'productId', '') !~* uuid_re
       or coalesce(line->>'quantity', '') !~ '^[1-9][0-9]?$'
       or jsonb_typeof(coalesce(line->'choices', '[]'::jsonb)) <> 'array'
       or length(coalesce(line->>'note', '')) > 500
       or coalesce(line->>'logoPath', '') !~ '^(customer-logos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp|pdf))?$'
    then raise exception 'INVALID_ORDER'; end if;
    if jsonb_array_length(coalesce(line->'choices', '[]'::jsonb)) > 10
       or exists (select 1 from jsonb_array_elements_text(coalesce(line->'choices', '[]'::jsonb)) c where coalesce(c, '') !~ '^([0-9]|[1-4][0-9]|50)$')
    then raise exception 'INVALID_ORDER'; end if;

    pid := (line->>'productId')::uuid;
    qty := (line->>'quantity')::integer;
    select * into p from public.products where id = pid;
    if not found or not p.is_active then return jsonb_build_object('ok', false, 'error', 'UNAVAILABLE', 'productId', pid); end if;

    total_wanted := coalesce((wanted->>pid::text)::integer, 0) + qty;
    wanted := wanted || jsonb_build_object(pid::text, total_wanted);
    -- what the unpaid order being replaced already holds counts as available
    select coalesce(sum((h->>'quantity')::integer), 0) into held_qty
      from jsonb_array_elements(coalesce(_held->'items', '[]'::jsonb)) h where h->>'product_id' = pid::text;
    if total_wanted > p.stock + held_qty then return jsonb_build_object('ok', false, 'error', 'OUT_OF_STOCK', 'productId', pid); end if;

    custom := p.allows_logo and coalesce(line->'custom' = 'true'::jsonb, false);
    logo := coalesce(line->>'logoPath', '');
    if custom and p.custom_price is null then return jsonb_build_object('ok', false, 'error', 'CUSTOM_UNAVAILABLE', 'productId', pid); end if;
    if custom and logo = '' then return jsonb_build_object('ok', false, 'error', 'LOGO_REQUIRED', 'productId', pid); end if;

    unit := case when custom then p.custom_price else p.price end;
    parts_en := case when not p.allows_logo then '{}'::text[] when custom then array['Custom Tray'] else array['Regular Tray'] end;
    parts_ar := case when not p.allows_logo then '{}'::text[] when custom then array['صينية مخصصة'] else array['صينية عادية'] end;
    i := 0;
    for grp in
      select t.value from jsonb_array_elements(case when jsonb_typeof(p.options) = 'array' then p.options else '[]'::jsonb end) with ordinality as t(value, n) order by t.n
    loop
      if jsonb_typeof(grp) <> 'object' then continue; end if;
      select coalesce(jsonb_agg(t.value order by t.n), '[]'::jsonb) into choices
        from jsonb_array_elements(case when jsonb_typeof(grp->'choices') = 'array' then grp->'choices' else '[]'::jsonb end) with ordinality as t(value, n)
        where jsonb_typeof(t.value) = 'object';
      if jsonb_array_length(choices) = 0 then continue; end if;
      pick := coalesce((line->'choices'->>i)::integer, 0);
      i := i + 1;
      choice := choices->pick;
      if choice is null then continue; end if;
      if coalesce(choice->>'price_delta', '') ~ '^-?[0-9]+(\.[0-9]+)?$' then unit := unit + (choice->>'price_delta')::numeric; end if;
      parts_en := parts_en || (coalesce(grp->>'name_en', '') || ': ' || coalesce(choice->>'label_en', ''));
      parts_ar := parts_ar || (coalesce(grp->>'name_ar', '') || ': ' || coalesce(choice->>'label_ar', ''));
    end loop;
    unit := round(greatest(unit, 0), 2);

    items := items || jsonb_build_array(jsonb_build_object(
      'product_id', p.id, 'name_en', p.name_en, 'name_ar', p.name_ar,
      'options_en', array_to_string(parts_en, ', '), 'options_ar', array_to_string(parts_ar, '، '),
      'image_url', coalesce((
        select t.value #>> '{}' from jsonb_array_elements(case when jsonb_typeof(p.images) = 'array' then p.images else '[]'::jsonb end) with ordinality as t(value, n)
        where jsonb_typeof(t.value) = 'string' and t.value #>> '{}' <> '' order by t.n limit 1), ''),
      'unit_price', unit, 'quantity', qty, 'line_total', round(unit * qty, 2),
      'logo_path', case when custom then logo else '' end,
      'custom_note', case when custom then btrim(coalesce(line->>'note', ''), E' \t\r\n') else '' end
    ));
    subtotal := subtotal + round(unit * qty, 2);
  end loop;

  if v_code <> '' then
    select * into d from public.discounts x where x.code = v_code;
    if not found then problem := 'NOT_FOUND';
    else
      used := greatest(d.used_count - case when _held->>'discount_code' = d.code then 1 else 0 end, 0);
      problem := case
        when not d.is_active then 'INACTIVE'
        when d.starts_at > _now then 'NOT_STARTED'
        when d.ends_at < _now then 'EXPIRED'
        when d.max_uses is not null and used >= d.max_uses then 'USED_UP'
        when subtotal < d.min_order then 'MIN_ORDER'
      end;
      if problem is null then
        discount := case when d.kind = 'percent' then round(subtotal * least(d.value, 100) / 100, 2) else least(d.value, subtotal) end;
        discount_id := d.id;
      end if;
    end if;
  end if;

  after_discount := subtotal - discount;
  select * into z from public.delivery_zones where id = _zone_id and is_active;
  if found then
    fee := case when z.free_over is not null and after_discount >= z.free_over then 0 else z.fee end;
    zone := jsonb_build_object('id', z.id, 'name_en', z.name_en, 'name_ar', z.name_ar);
  end if;

  return jsonb_build_object(
    'ok', true, 'items', items, 'subtotal', subtotal, 'discountAmount', discount, 'discountProblem', problem,
    'discountId', discount_id, 'deliveryFee', fee, 'total', round(after_discount + fee, 2),
    'zone', zone, 'zoneRequired', exists (select 1 from public.delivery_zones where is_active)
  );
end $$;

revoke all on function public.price_order(jsonb, uuid, text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.price_order(jsonb, uuid, text, jsonb, timestamptz) to service_role;
