-- VITASHOP terminada: pruebas en los problemas, revisión desde Moderación, avisos de guardados y cierre diario.

alter table public.shop_orders add column if not exists proof text[] not null default '{}' check (cardinality(proof) <= 4);
alter table public.shop_orders add column if not exists nudged_at timestamptz;

alter table public.social_notices drop constraint if exists social_notices_kind_check;
alter table public.social_notices add constraint social_notices_kind_check check (kind in ('request', 'accepted', 'follow', 'like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention', 'story_like', 'story_mention', 'story_answer', 'message', 'cheer', 'challenge', 'challenge_joined', 'workout_accepted', 'missed_call', 'moment_reaction', 'game_invite', 'game_turn', 'game_over', 'live', 'shop_order', 'shop_message', 'shop_question', 'shop_answer', 'shop_review', 'shop_saved'));

-- ---------- Pruebas de un problema ----------
create or replace function public.shop_file_used(p_file text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shop_orders where items @> jsonb_build_array(jsonb_build_object('photo', p_file)) or p_file = any(proof));
$$;
create or replace function public.shop_order_json(p_user uuid, p_order public.shop_orders) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_order.id, 'number', p_order.number, 'selling', p_order.seller = p_user, 'pay', p_order.pay, 'state', p_order.state, 'items', p_order.items, 'subtotal', p_order.subtotal, 'shipping', p_order.shipping, 'total', p_order.total,
    'delivery', p_order.delivery, 'note', p_order.note, 'tracking', p_order.tracking, 'reason', p_order.reason, 'photos', p_order.proof, 'test', not p_order.live, 'storeName', p_order.store_name, 'createdAt', p_order.created_at, 'paidAt', p_order.paid_at, 'shippedAt', p_order.shipped_at, 'closedAt', p_order.closed_at,
    'person', case when p_order.seller = p_user then public.social_person(p_order.buyer) else public.social_person(p_order.seller) end,
    'address', case when p_order.buyer = p_user or p_order.state in ('accepted', 'paid', 'shipped', 'delivered', 'problem') then p_order.address end)
    || case when p_order.seller = p_user then jsonb_build_object('fee', p_order.fee, 'sent', p_order.stripe_transfer is not null) else '{}'::jsonb end;
$$;

create or replace function public.shop_order_step(p_user uuid, p_id uuid, p_step text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_orders; v_sells boolean; v_other uuid; v_told text;
begin
  select * into v_row from public.shop_orders where id = p_id and p_user in (buyer, seller) for update;
  if v_row.id is null then raise exception 'ORDER_NOT_FOUND'; end if;
  v_sells := coalesce(v_row.seller = p_user, false); v_other := case when v_sells then v_row.buyer else v_row.seller end;
  if p_step = 'accept' and v_sells and v_row.state = 'requested' then
    update public.shop_orders set state = 'accepted' where id = p_id; v_told := 'accepted';
  elsif p_step = 'ship' and v_sells and v_row.state in ('accepted', 'paid') then
    update public.shop_orders set state = 'shipped', shipped_at = clock_timestamp(), tracking = nullif(p_data->'tracking', 'null'::jsonb) where id = p_id; v_told := case when v_row.delivery = 'pickup' then 'ready' else 'shipped' end;
  elsif p_step = 'receive' and not v_sells and v_row.state in ('shipped', 'problem') and v_row.stripe_refund is null then
    perform public.shop_close_order(p_id, 'delivered', null); v_told := 'delivered';
  elsif p_step = 'problem' and not v_sells and v_row.state = 'shipped' then
    update public.shop_orders set state = 'problem', reason = left(p_data->>'reason', 300), proof = coalesce((select array_agg(value) from jsonb_array_elements_text(coalesce(p_data->'photos', '[]'::jsonb))), '{}'), problem_at = clock_timestamp() where id = p_id; v_told := 'problem';
  elsif p_step = 'cancel' and v_row.state in ('requested', 'accepted', 'unpaid') and v_row.paid_at is null and (not v_sells or v_row.state <> 'unpaid') then
    perform public.shop_close_order(p_id, 'cancelled', case when v_sells then 'seller' else 'buyer' end); v_told := 'cancelled';
  else raise exception 'ORDER_STEP'; end if;
  if v_row.state <> 'unpaid' then perform public.social_notify(v_other, p_user, 'shop_order', p_id, v_told); end if;
  return jsonb_build_object('other', v_other);
end $$;

-- ---------- Revisión de problemas por el equipo ----------
create or replace function public.social_staff_me(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('staff', true, 'owner', owner, 'open', (select count(distinct coalesce(content_id, reported)) from public.social_reports where closed_at is null),
    'cases', (select count(*) from public.shop_orders where state = 'problem' and pay = 'card' and stripe_refund is null and stripe_transfer is null)) from public.social_staff where user_id = p_user;
$$;

-- Sólo pedidos con dinero retenido y un problema abierto. El chat del pedido se ve mientras dura la revisión.
create or replace function public.shop_staff_cases(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.social_is_staff(p_user) then raise exception 'STAFF_ONLY'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'total', o.total, 'reason', o.reason, 'at', o.problem_at, 'paidAt', o.paid_at, 'shippedAt', o.shipped_at, 'delivery', o.delivery, 'tracking', o.tracking, 'photos', o.proof, 'test', not o.live,
      'items', o.items, 'storeName', o.store_name, 'buyer', public.social_person(o.buyer), 'seller', public.social_person(o.seller),
      'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'from', case when m.sender = o.buyer then 'buyer' else 'seller' end, 'body', m.body, 'createdAt', m.created_at) order by m.created_at) from public.shop_order_messages m where m.order_id = o.id), '[]'::jsonb)) order by o.problem_at)
    from public.shop_orders o where o.state = 'problem' and o.pay = 'card' and o.stripe_refund is null and o.stripe_transfer is null), '[]'::jsonb);
end $$;

create or replace function public.shop_staff_resolve(p_user uuid, p_id uuid, p_refund boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_orders;
begin
  if not public.social_is_staff(p_user) then raise exception 'STAFF_ONLY'; end if;
  select * into v_row from public.shop_orders where id = p_id for update;
  -- Nadie decide sobre su propio dinero.
  if p_user in (v_row.buyer, v_row.seller) then raise exception 'ORDER_OWN'; end if;
  perform public.shop_resolve(v_row.number, p_refund);
  insert into public.social_staff_log (staff, action, content_type, content_id, person) values (p_user, case when p_refund then 'refund-order' else 'release-order' end, 'order', p_id, v_row.seller);
  if not p_refund then
    perform public.social_notify(v_row.buyer, v_row.seller, 'shop_order', p_id, 'settled');
    perform public.social_notify(v_row.seller, v_row.buyer, 'shop_order', p_id, 'settled');
  end if;
  return to_jsonb(array_remove(array[v_row.buyer, v_row.seller], null));
end $$;

-- ---------- Avisos de lo guardado ----------
create or replace function public.shop_stock_of(p_options jsonb) returns integer
language sql immutable set search_path = public as $$ select coalesce(sum((value->>'stock')::integer), 0)::integer from jsonb_array_elements(p_options); $$;

create or replace function public.shop_tell_savers() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_person uuid; v_news text;
begin
  if new.deleted_at is not null or new.hidden_at is not null or new.paused or public.shop_stock_of(new.options) = 0 then return null; end if;
  if public.shop_stock_of(old.options) = 0 then v_news := 'stock:'; elsif new.price <= old.price * 0.95 then v_news := 'price:'; else return null; end if;
  for v_person in select s.user_id from public.shop_saved s where s.product_id = new.id and s.user_id <> new.seller
      and not exists (select 1 from public.social_notices n where n.user_id = s.user_id and n.kind = 'shop_saved' and n.entity = new.id and n.created_at > now() - interval '1 day') order by s.created_at desc limit 300 loop
    perform public.social_notify(v_person, new.seller, 'shop_saved', new.id, v_news || new.title);
  end loop;
  return null;
end $$;
drop trigger if exists shop_tell_savers on public.shop_products;
create trigger shop_tell_savers after update of price, options on public.shop_products for each row when (old.price is distinct from new.price or old.options is distinct from new.options) execute function public.shop_tell_savers();

-- Quién tiene avisos de la tienda por mandar a su teléfono.
create or replace function public.shop_waiting(p_entity uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(distinct user_id), '[]'::jsonb) from public.social_notices where kind in ('shop_order', 'shop_saved') and delivered_at is null and read_at is null and created_at > now() - interval '1 day' and (p_entity is null or entity = p_entity);
$$;

-- ---------- Cierre diario ----------
create or replace function public.shop_tick() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_orders;
begin
  perform public.shop_expire(null);
  -- Pagado y sin enviar en 35 días: el dinero vuelve a quien compró.
  update public.shop_orders set state = 'problem', reason = 'refund', problem_at = clock_timestamp(), stripe_refund = 'pending' where state = 'paid' and pay = 'card' and stripe_refund is null and stripe_transfer is null and paid_at < now() - interval '35 days';
  -- Un recordatorio por paso, no más.
  for v_row in select * from public.shop_orders where buyer is not null and seller is not null and (
      (state = 'requested' and created_at < now() - interval '1 day' and nudged_at is null)
      or (state = 'paid' and paid_at < now() - interval '3 days' and (nudged_at is null or nudged_at < paid_at))
      or (state = 'shipped' and shipped_at < now() - interval '5 days' and (nudged_at is null or nudged_at < shipped_at))) limit 200 for update skip locked loop
    update public.shop_orders set nudged_at = clock_timestamp() where id = v_row.id;
    if v_row.state = 'shipped' then perform public.social_notify(v_row.buyer, v_row.seller, 'shop_order', v_row.id, 'remind_receive');
    else perform public.social_notify(v_row.seller, v_row.buyer, 'shop_order', v_row.id, case when v_row.state = 'paid' then 'remind_ship' else 'remind_accept' end); end if;
  end loop;
  -- Las fotos de un problema se sueltan con el domicilio, a los 90 días.
  update public.shop_orders set proof = '{}' where proof <> '{}' and closed_at < now() - interval '90 days';
  return public.shop_waiting(null);
end $$;

do $$ declare f text; begin
  foreach f in array array['shop_file_used(text)', 'shop_order_json(uuid, public.shop_orders)', 'shop_order_step(uuid, uuid, text, jsonb)', 'social_staff_me(uuid)', 'shop_staff_cases(uuid)', 'shop_staff_resolve(uuid, uuid, boolean)', 'shop_stock_of(jsonb)', 'shop_tell_savers()', 'shop_waiting(uuid)', 'shop_tick()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
