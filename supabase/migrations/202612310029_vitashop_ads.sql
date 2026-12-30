-- VITASHOP (tienda entre personas) y anuncios pagados.
-- Sólo agrega. Los importes van en centavos de peso mexicano.

-- ---------- Tablas ----------

create table if not exists public.shop_stores (
  user_id uuid primary key references public.social_profiles(user_id) on delete cascade,
  name text not null check (char_length(name) between 2 and 40),
  about text not null default '' check (char_length(about) <= 300),
  place text not null default '' check (char_length(place) <= 60),
  photo text,
  paused boolean not null default false,
  terms_at timestamptz not null default now(),
  stripe_account text unique,
  stripe_ready boolean not null default false,
  -- Una cuenta de prueba no sirve con las claves reales, ni al revés.
  stripe_live boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.shop_products (
  id uuid primary key,
  seller uuid not null references public.shop_stores(user_id) on delete cascade,
  title text not null check (char_length(title) between 3 and 80),
  body text not null default '' check (char_length(body) <= 2000),
  category text not null check (category in ('apparel', 'shoes', 'equipment', 'accessories', 'supplements', 'food', 'wellness', 'books', 'other')),
  condition text not null default 'new' check (condition in ('new', 'used', 'handmade')),
  price integer not null check (price between 1000 and 10000000),
  before_price integer check (before_price is null or before_price > price),
  photos text[] not null check (cardinality(photos) between 1 and 8),
  -- [{"id","name","stock"}]; al menos una. Sin variantes hay una sola sin nombre.
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 1 and 30),
  shipping integer check (shipping is null or shipping between 0 and 1000000),
  pickup boolean not null default false,
  days integer not null default 3 check (days between 1 and 30),
  paused boolean not null default false,
  deleted_at timestamptz,
  hidden_at timestamptz,
  sold integer not null default 0,
  words text generated always as (translate(lower(title || ' ' || body), 'áéíóúüñ', 'aeiouun')) stored,
  created_at timestamptz not null default clock_timestamp(),
  check (shipping is not null or pickup)
);
create index if not exists shop_products_seller_idx on public.shop_products (seller, created_at desc);
create index if not exists shop_products_open_idx on public.shop_products (category, created_at desc) where deleted_at is null and hidden_at is null and not paused;

create table if not exists public.shop_saved (
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  product_id uuid not null references public.shop_products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
create index if not exists shop_saved_product_idx on public.shop_saved (product_id);

-- Un pedido guarda lo que se compró tal como estaba: cambiar el producto no lo altera.
create table if not exists public.shop_orders (
  id uuid primary key,
  number bigint generated always as identity unique,
  buyer uuid references public.social_profiles(user_id) on delete set null,
  seller uuid references public.social_profiles(user_id) on delete set null,
  store_name text not null,
  pay text not null check (pay in ('card', 'direct')),
  state text not null check (state in ('unpaid', 'requested', 'accepted', 'paid', 'shipped', 'delivered', 'cancelled', 'refunded', 'problem')),
  items jsonb not null,
  subtotal integer not null, shipping integer not null, total integer not null, fee integer not null default 0,
  delivery text not null check (delivery in ('shipping', 'pickup')),
  address jsonb,
  note text not null default '' check (char_length(note) <= 300),
  tracking jsonb,
  reason text,
  live boolean not null default true,
  stripe_session text unique, stripe_payment text, stripe_charge text, stripe_transfer text, stripe_refund text,
  created_at timestamptz not null default clock_timestamp(),
  paid_at timestamptz, shipped_at timestamptz, closed_at timestamptz, problem_at timestamptz, money_tried_at timestamptz
);
create index if not exists shop_orders_buyer_idx on public.shop_orders (buyer, created_at desc);
create index if not exists shop_orders_seller_idx on public.shop_orders (seller, created_at desc);
create index if not exists shop_orders_money_idx on public.shop_orders (money_tried_at) where stripe_refund = 'pending' or (state = 'delivered' and pay = 'card' and stripe_transfer is null);
create index if not exists shop_orders_open_idx on public.shop_orders (state, created_at) where state in ('unpaid', 'requested', 'shipped');

create table if not exists public.shop_order_messages (
  id uuid primary key,
  order_id uuid not null references public.shop_orders(id) on delete cascade,
  sender uuid not null references public.social_profiles(user_id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists shop_order_messages_idx on public.shop_order_messages (order_id, created_at);
create index if not exists shop_order_messages_sender_idx on public.shop_order_messages (sender);

create table if not exists public.shop_reviews (
  order_id uuid not null references public.shop_orders(id) on delete cascade,
  product_id uuid not null references public.shop_products(id) on delete cascade,
  buyer uuid not null references public.social_profiles(user_id) on delete cascade,
  stars integer not null check (stars between 1 and 5),
  body text not null default '' check (char_length(body) <= 500),
  hidden_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  primary key (order_id, product_id)
);
create index if not exists shop_reviews_product_idx on public.shop_reviews (product_id, created_at desc);
create index if not exists shop_reviews_buyer_idx on public.shop_reviews (buyer);

create table if not exists public.shop_questions (
  id uuid primary key,
  product_id uuid not null references public.shop_products(id) on delete cascade,
  asker uuid not null references public.social_profiles(user_id) on delete cascade,
  body text not null check (char_length(body) between 2 and 300),
  answer text check (char_length(answer) between 1 and 500),
  hidden_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists shop_questions_product_idx on public.shop_questions (product_id, created_at desc);
create index if not exists shop_questions_asker_idx on public.shop_questions (asker);

-- Anuncios: presupuesto prepagado; se cobra por vez que una persona lo ve.
create table if not exists public.ad_campaigns (
  id uuid primary key,
  owner uuid not null references public.social_profiles(user_id) on delete cascade,
  product_id uuid references public.shop_products(id) on delete cascade,
  post_id uuid references public.social_posts(id) on delete set null,
  headline text not null check (char_length(headline) between 3 and 40),
  body text not null default '' check (char_length(body) <= 125),
  places text[] not null check (cardinality(places) between 1 and 2 and places <@ array['feed', 'shop']),
  fresh boolean not null default false,
  daily integer not null check (daily between 2000 and 1000000),
  paid integer not null default 0 check (paid >= 0),
  spent integer not null default 0 check (spent >= 0),
  paused boolean not null default false,
  live boolean not null default true,
  hidden_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  -- Si se borra la publicación, el anuncio se queda sin ella pero conserva su saldo para devolverlo.
  check (num_nonnulls(product_id, post_id) <= 1),
  check (spent <= paid)
);
create index if not exists ad_campaigns_owner_idx on public.ad_campaigns (owner, created_at desc);
create index if not exists ad_campaigns_product_idx on public.ad_campaigns (product_id);
create index if not exists ad_campaigns_post_idx on public.ad_campaigns (post_id);
create index if not exists ad_campaigns_open_idx on public.ad_campaigns (id) where not paused and hidden_at is null and deleted_at is null and paid > spent;

create table if not exists public.ad_payments (
  id uuid primary key,
  campaign_id uuid references public.ad_campaigns(id) on delete set null,
  owner uuid references public.social_profiles(user_id) on delete set null,
  amount integer not null check (amount between 5000 and 5000000),
  refunded integer not null default 0,
  live boolean not null default true,
  stripe_session text unique, stripe_payment text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ad_payments_campaign_idx on public.ad_payments (campaign_id);
create index if not exists ad_payments_owner_idx on public.ad_payments (owner);

-- Devoluciones por hacer y hechas. No dependen de la cuenta ni del anuncio: el dinero se devuelve aunque se borren.
create table if not exists public.ad_refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.ad_payments(id),
  stripe_payment text not null,
  amount integer not null check (amount > 0),
  live boolean not null,
  stripe_refund text,
  tried_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists ad_refunds_payment_idx on public.ad_refunds (payment_id);
create index if not exists ad_refunds_open_idx on public.ad_refunds (created_at) where stripe_refund is null;

-- Cada vez que un anuncio se manda a un teléfono. Se borra a los 30 días; a quien anuncia sólo le llegan totales.
create table if not exists public.ad_serves (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  place text not null,
  created_at timestamptz not null default clock_timestamp(),
  seen_at timestamptz,
  opened_at timestamptz
);
create index if not exists ad_serves_user_idx on public.ad_serves (user_id, campaign_id, created_at desc);
create index if not exists ad_serves_campaign_idx on public.ad_serves (campaign_id);
create index if not exists ad_serves_old_idx on public.ad_serves (created_at);

create table if not exists public.ad_days (
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  day date not null,
  views integer not null default 0, people integer not null default 0, opens integer not null default 0, spent integer not null default 0, orders integer not null default 0, sales integer not null default 0,
  primary key (campaign_id, day)
);

do $$
declare v_table text;
begin
  foreach v_table in array array['shop_stores', 'shop_products', 'shop_saved', 'shop_orders', 'shop_order_messages', 'shop_reviews', 'shop_questions', 'ad_campaigns', 'ad_payments', 'ad_refunds', 'ad_serves', 'ad_days'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from public, anon, authenticated', v_table);
    execute format('grant all on public.%I to service_role', v_table);
  end loop;
end $$;

alter table public.social_notices drop constraint if exists social_notices_kind_check;
alter table public.social_notices add constraint social_notices_kind_check check (kind in ('request', 'accepted', 'follow', 'like', 'comment', 'reply', 'comment_like', 'mention', 'story_like', 'story_mention', 'story_answer', 'message', 'cheer', 'challenge', 'challenge_joined', 'workout_accepted', 'missed_call', 'shop_order', 'shop_message', 'shop_question', 'shop_answer', 'shop_review'));
alter table public.social_reports drop constraint if exists social_reports_reason_check;
alter table public.social_reports add constraint social_reports_reason_check check (reason in ('username', 'harassment', 'other', 'spam', 'sexual', 'violence', 'self_harm', 'prohibited', 'scam'));

-- ---------- Tienda ----------

create or replace function public.shop_today() returns date language sql stable set search_path = public as $$ select (now() at time zone 'America/Mexico_City')::date; $$;

create or replace function public.shop_member(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  if not public.social_adult(p_user) then raise exception 'SHOP_ADULT'; end if;
end $$;

create or replace function public.shop_stock(p_options jsonb) returns integer
language sql immutable set search_path = public as $$ select coalesce(sum((item->>'stock')::integer), 0)::integer from jsonb_array_elements(p_options) item; $$;

create or replace function public.shop_store_json(p_user uuid, p_seller uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', s.user_id, 'name', s.name, 'about', s.about, 'place', s.place, 'photo', s.photo, 'paused', s.paused, 'card', s.stripe_ready, 'cardLive', s.stripe_live, 'since', s.created_at,
    'person', public.social_person(s.user_id), 'mine', s.user_id = p_user,
    'products', (select count(*) from public.shop_products p where p.seller = s.user_id and p.deleted_at is null and p.hidden_at is null and not p.paused),
    'sold', (select count(*) from public.shop_orders o where o.seller = s.user_id and o.state = 'delivered' and o.live),
    'stars', (select round(avg(r.stars), 1) from public.shop_reviews r join public.shop_products p on p.id = r.product_id where p.seller = s.user_id and r.hidden_at is null),
    'reviews', (select count(*) from public.shop_reviews r join public.shop_products p on p.id = r.product_id where p.seller = s.user_id and r.hidden_at is null))
  from public.shop_stores s where s.user_id = p_seller;
$$;

-- Lo que alguien más puede comprar hoy.
create or replace function public.shop_visible(p_user uuid, p_product public.shop_products) returns boolean
language sql stable security definer set search_path = public as $$
  select p_product.deleted_at is null and (p_product.seller = p_user or (p_product.hidden_at is null and not p_product.paused and not public.social_blocked(p_user, p_product.seller)
    and (p_product.category <> 'supplements' or public.social_adult(p_user))
    and exists (select 1 from public.shop_stores s where s.user_id = p_product.seller and not s.paused)));
$$;

create or replace function public.shop_card(p_user uuid, p_product public.shop_products) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_product.id, 'title', p_product.title, 'category', p_product.category, 'condition', p_product.condition, 'price', p_product.price, 'before', p_product.before_price, 'photo', p_product.photos[1],
    'shipping', p_product.shipping, 'pickup', p_product.pickup, 'stock', public.shop_stock(p_product.options), 'sold', p_product.sold, 'mine', p_product.seller = p_user,
    'store', (select jsonb_build_object('id', user_id, 'name', name, 'place', place, 'verified', (select verified_at is not null from public.social_profiles where social_profiles.user_id = s.user_id)) from public.shop_stores s where user_id = p_product.seller),
    'saved', exists (select 1 from public.shop_saved where user_id = p_user and product_id = p_product.id),
    'stars', (select round(avg(stars), 1) from public.shop_reviews where product_id = p_product.id and hidden_at is null), 'reviews', (select count(*) from public.shop_reviews where product_id = p_product.id and hidden_at is null))
    || case when p_product.seller = p_user then jsonb_build_object('paused', p_product.paused, 'hidden', p_product.hidden_at is not null) else '{}'::jsonb end;
$$;

create or replace function public.shop_find(p_user uuid, p_filter jsonb, p_offset integer) returns jsonb
language sql stable security definer set search_path = public as $$
  with found as (
    select p, (select count(*) from public.shop_saved s where s.product_id = p.id) as liked,
      row_number() over (partition by p.seller order by p.created_at desc) as turn
    from public.shop_products p
    where p.deleted_at is null and p.hidden_at is null and not p.paused
      and (p_filter->>'seller' is not null or p.seller <> p_user) and public.shop_visible(p_user, p)
      and (p_filter->>'seller' is null or p.seller = (p_filter->>'seller')::uuid)
      and (p_filter->>'category' is null or p.category = p_filter->>'category')
      and (p_filter->>'condition' is null or p.condition = p_filter->>'condition')
      and (p_filter->>'max' is null or p.price <= (p_filter->>'max')::integer)
      and (p_filter->>'min' is null or p.price >= (p_filter->>'min')::integer)
      and (not coalesce((p_filter->>'free')::boolean, false) or p.shipping = 0)
      and (not coalesce((p_filter->>'pickup')::boolean, false) or p.pickup)
      and (not coalesce((p_filter->>'offer')::boolean, false) or p.before_price is not null)
      and (not coalesce((p_filter->>'saved')::boolean, false) or exists (select 1 from public.shop_saved s where s.user_id = p_user and s.product_id = p.id))
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = p.id)
      and (p_filter->>'q' is null or not exists (select 1 from regexp_split_to_table(translate(lower(p_filter->>'q'), 'áéíóúüñ', 'aeiouun'), '\s+') word where word <> '' and position(word in p.words) = 0)))
  select coalesce(jsonb_agg(public.shop_card(p_user, page.p) order by page.place), '[]'::jsonb) from (
    select p, row_number() over (order by (public.shop_stock((p).options) > 0) desc,
      case when p_filter->>'sort' = 'cheap' then (p).price end, case when p_filter->>'sort' = 'dear' then -(p).price end,
      case when p_filter->>'sort' = 'new' then extract(epoch from (p).created_at) end desc,
      -- Lo recomendado mezcla ventas, guardados y novedad, y no deja que una sola tienda llene la pantalla.
      ln(1 + (p).sold * 3 + liked * 2) - extract(epoch from now() - (p).created_at) / 1209600 - turn * .35 desc, (p).id) as place
    from found order by place offset p_offset limit 24) page;
$$;

create or replace function public.shop_product(p_user uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_row public.shop_products;
begin
  select * into v_row from public.shop_products where id = p_id;
  if v_row.id is null or not public.shop_visible(p_user, v_row) then raise exception 'PRODUCT_NOT_FOUND'; end if;
  return public.shop_card(p_user, v_row) || jsonb_build_object('body', v_row.body, 'photos', to_jsonb(v_row.photos), 'options', v_row.options, 'days', v_row.days, 'createdAt', v_row.created_at, 'seller', public.shop_store_json(p_user, v_row.seller),
    'latest', coalesce((select jsonb_agg(jsonb_build_object('id', r.order_id, 'person', public.social_person(r.buyer), 'stars', r.stars, 'body', r.body, 'createdAt', r.created_at) order by r.created_at desc) from (select * from public.shop_reviews where product_id = p_id and hidden_at is null and not public.social_blocked(p_user, buyer) order by created_at desc limit 30) r), '[]'::jsonb),
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'mine', q.asker = p_user, 'body', q.body, 'answer', q.answer, 'createdAt', q.created_at) order by q.created_at desc) from (select * from public.shop_questions where product_id = p_id and hidden_at is null
      and (answer is not null or asker = p_user or v_row.seller = p_user) and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = shop_questions.id) order by created_at desc limit 40) q), '[]'::jsonb));
end $$;

create or replace function public.shop_save(p_user uuid, p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  if not p_on then delete from public.shop_saved where user_id = p_user and product_id = p_id; return; end if;
  if not exists (select 1 from public.shop_products p where p.id = p_id and public.shop_visible(p_user, p)) then raise exception 'PRODUCT_NOT_FOUND'; end if;
  insert into public.shop_saved (user_id, product_id) values (p_user, p_id) on conflict do nothing;
end $$;

create or replace function public.shop_store_save(p_user uuid, p_store jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.shop_member(p_user);
  insert into public.shop_stores (user_id, name, about, place, photo, paused) values (p_user, btrim(p_store->>'name'), coalesce(p_store->>'about', ''), coalesce(p_store->>'place', ''), p_store->>'photo', coalesce((p_store->>'paused')::boolean, false))
  on conflict (user_id) do update set name = excluded.name, about = excluded.about, place = excluded.place, photo = excluded.photo, paused = excluded.paused;
  return public.shop_store_json(p_user, p_user);
end $$;

-- Regresa las fotos que ya no se usan.
create or replace function public.shop_product_save(p_user uuid, p_product jsonb) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p_product->>'id')::uuid; v_old public.shop_products; v_photos text[]; v_options jsonb;
begin
  perform public.shop_member(p_user);
  if not exists (select 1 from public.shop_stores where user_id = p_user) then raise exception 'SHOP_STORE'; end if;
  select array_agg(value) into v_photos from jsonb_array_elements_text(p_product->'photos');
  select * into v_old from public.shop_products where id = v_id for update;
  if v_old.id is not null and (v_old.seller <> p_user or v_old.deleted_at is not null) then raise exception 'PRODUCT_NOT_FOUND'; end if;
  -- «was» es lo que había al abrir el formulario: si se vendió algo mientras tanto, se aplica sólo la diferencia.
  select jsonb_agg(jsonb_build_object('id', item->>'id', 'name', item->>'name', 'stock', case when item->>'was' is not null and now_item is not null then greatest(0, (now_item->>'stock')::integer + (item->>'stock')::integer - (item->>'was')::integer) else (item->>'stock')::integer end) order by place) into v_options
  from jsonb_array_elements(p_product->'options') with ordinality as list(item, place) left join lateral (select value as now_item from jsonb_array_elements(v_old.options) where value->>'id' = item->>'id' limit 1) old on true;
  if v_old.id is null and ((select count(*) from public.shop_products where seller = p_user and deleted_at is null) >= 200 or (select count(*) from public.shop_products where seller = p_user and created_at > now() - interval '1 day') >= 40) then raise exception 'SHOP_LIMIT'; end if;
  insert into public.shop_products (id, seller, title, body, category, condition, price, before_price, photos, options, shipping, pickup, days, paused)
  values (v_id, p_user, btrim(p_product->>'title'), coalesce(p_product->>'body', ''), p_product->>'category', p_product->>'condition', (p_product->>'price')::integer, (p_product->>'before')::integer, v_photos, v_options,
    (p_product->>'shipping')::integer, (p_product->>'pickup')::boolean, (p_product->>'days')::integer, coalesce((p_product->>'paused')::boolean, false))
  on conflict (id) do update set title = excluded.title, body = excluded.body, category = excluded.category, condition = excluded.condition, price = excluded.price, before_price = excluded.before_price, photos = excluded.photos, options = excluded.options,
    shipping = excluded.shipping, pickup = excluded.pickup, days = excluded.days, paused = excluded.paused;
  return coalesce((select array_agg(file) from unnest(v_old.photos) file where file <> all(v_photos) and not public.shop_file_used(file)), '{}');
end $$;

-- Un pedido sigue enseñando la foto aunque el producto cambie o se borre.
create or replace function public.shop_file_used(p_file text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shop_orders where items @> jsonb_build_array(jsonb_build_object('photo', p_file)));
$$;

create or replace function public.shop_product_remove(p_user uuid, p_id uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_products;
begin
  update public.shop_products set deleted_at = now() where id = p_id and seller = p_user and deleted_at is null returning * into v_row;
  if v_row.id is null then raise exception 'PRODUCT_NOT_FOUND'; end if;
  delete from public.shop_saved where product_id = p_id;
  update public.ad_campaigns set paused = true where product_id = p_id;
  return coalesce((select array_agg(file) from unnest(v_row.photos) file where not public.shop_file_used(file)), '{}');
end $$;

create or replace function public.shop_ask(p_user uuid, p_product uuid, p_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_products;
begin
  perform public.social_require_profile(p_user);
  select * into v_row from public.shop_products where id = p_product;
  if v_row.id is null or v_row.seller = p_user or not public.shop_visible(p_user, v_row) then raise exception 'PRODUCT_NOT_FOUND'; end if;
  if (select count(*) from public.shop_questions where asker = p_user and created_at > now() - interval '1 day') >= 30 then raise exception 'SHOP_LIMIT'; end if;
  insert into public.shop_questions (id, product_id, asker, body) values (p_id, p_product, p_user, btrim(p_body)) on conflict (id) do nothing;
  if found then perform public.social_notify(v_row.seller, p_user, 'shop_question', p_product, p_body); end if;
  return v_row.seller;
end $$;

create or replace function public.shop_answer(p_user uuid, p_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_questions;
begin
  update public.shop_questions q set answer = btrim(p_body) from public.shop_products p where q.id = p_id and p.id = q.product_id and p.seller = p_user returning q.* into v_row;
  if v_row.id is null then raise exception 'PRODUCT_NOT_FOUND'; end if;
  perform public.social_notify(v_row.asker, p_user, 'shop_answer', v_row.product_id, p_body);
  return v_row.asker;
end $$;

create or replace function public.shop_report(p_user uuid, p_type text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_text text;
begin
  perform public.social_require_profile(p_user);
  if p_type = 'product' then select seller, title into v_author, v_text from public.shop_products where id = p_id;
  elsif p_type = 'question' then select asker, body into v_author, v_text from public.shop_questions where id = p_id;
  elsif p_type = 'ad' then select owner, headline into v_author, v_text from public.ad_campaigns where id = p_id; end if;
  if v_author is null or v_author = p_user then raise exception 'PRODUCT_NOT_FOUND'; end if;
  if not exists (select 1 from public.social_reports where reporter = p_user and content_id = p_id) then
    insert into public.social_reports (reporter, reported, reported_username, reason, content_type, content_id, excerpt)
    values (p_user, v_author, (select username from public.social_profiles where user_id = v_author), p_reason, p_type, p_id, left(v_text, 300));
  end if;
  insert into public.social_hidden (user_id, content_id) values (p_user, p_id) on conflict do nothing;
  if (select count(distinct reporter) from public.social_reports where content_id = p_id) >= 3 then
    update public.shop_products set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.shop_questions set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.ad_campaigns set hidden_at = coalesce(hidden_at, now()) where id = p_id;
  end if;
end $$;

-- ---------- Pedidos ----------

create or replace function public.shop_order_json(p_user uuid, p_order public.shop_orders) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_order.id, 'number', p_order.number, 'selling', p_order.seller = p_user, 'pay', p_order.pay, 'state', p_order.state, 'items', p_order.items, 'subtotal', p_order.subtotal, 'shipping', p_order.shipping, 'total', p_order.total,
    'delivery', p_order.delivery, 'note', p_order.note, 'tracking', p_order.tracking, 'reason', p_order.reason, 'test', not p_order.live, 'storeName', p_order.store_name, 'createdAt', p_order.created_at, 'paidAt', p_order.paid_at, 'shippedAt', p_order.shipped_at, 'closedAt', p_order.closed_at,
    'person', case when p_order.seller = p_user then public.social_person(p_order.buyer) else public.social_person(p_order.seller) end,
    'address', case when p_order.buyer = p_user or p_order.state in ('accepted', 'paid', 'shipped', 'delivered', 'problem') then p_order.address end)
    || case when p_order.seller = p_user then jsonb_build_object('fee', p_order.fee, 'sent', p_order.stripe_transfer is not null) else '{}'::jsonb end;
$$;

-- Mueve existencias de cada artículo del pedido.
create or replace function public.shop_move_stock(p_items jsonb, p_sign integer) returns void
language plpgsql security definer set search_path = public as $$
declare v_item jsonb;
begin
  for v_item in select value from jsonb_array_elements(p_items) order by value->>'product' loop
    update public.shop_products set options = (select jsonb_agg(case when item->>'id' = v_item->>'option' then item || jsonb_build_object('stock', greatest(0, (item->>'stock')::integer + p_sign * (v_item->>'count')::integer)) else item end order by place) from jsonb_array_elements(options) with ordinality as list(item, place)),
      sold = greatest(0, sold - p_sign * (v_item->>'count')::integer) where id = (v_item->>'product')::uuid;
  end loop;
end $$;

create or replace function public.shop_close_order(p_id uuid, p_state text, p_reason text) returns public.shop_orders
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_orders; v_before text;
begin
  select * into v_row from public.shop_orders where id = p_id for update;
  if v_row.state in ('cancelled', 'refunded', 'delivered') then return v_row; end if;
  v_before := v_row.state;
  update public.shop_orders set state = p_state, reason = p_reason, closed_at = clock_timestamp() where id = p_id returning * into v_row;
  -- Lo que ya se envió no regresa solo al inventario.
  if p_state in ('cancelled', 'refunded') and v_before in ('unpaid', 'requested', 'accepted', 'paid') then perform public.shop_move_stock(v_row.items, 1); end if;
  return v_row;
end $$;

-- Apartados sin pagar, solicitudes sin respuesta y entregas que nadie confirmó.
create or replace function public.shop_expire(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_orders;
begin
  for v_row in select * from public.shop_orders where (p_user is null or p_user in (buyer, seller)) and ((state = 'unpaid' and created_at < now() - interval '70 minutes') or (state = 'requested' and created_at < now() - interval '5 days') or (state = 'shipped' and shipped_at < now() - interval '10 days')) loop
    perform public.shop_close_order(v_row.id, case when v_row.state = 'shipped' then 'delivered' else 'cancelled' end, case when v_row.state = 'shipped' then 'auto' else 'expired' end);
  end loop;
  -- El domicilio sólo se guarda mientras sirve.
  update public.shop_orders set address = null where address is not null and (closed_at < now() - interval '90 days' or (buyer is null and state not in ('paid', 'accepted')));
  -- Si la tienda no contesta un problema en 7 días, el dinero vuelve a quien compró.
  update public.shop_orders o set stripe_refund = 'pending' where state = 'problem' and pay = 'card' and paid_at is not null and stripe_refund is null and stripe_transfer is null and problem_at < now() - interval '7 days'
    and not exists (select 1 from public.shop_order_messages m where m.order_id = o.id and m.sender = o.seller and m.created_at > o.problem_at);
end $$;

-- Crea un pedido por tienda. El precio siempre sale de la base, nunca del teléfono.
create or replace function public.shop_order_create(p_user uuid, p_order jsonb, p_fee_percent numeric, p_live boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p_order->>'id')::uuid; v_pay text := p_order->>'pay'; v_delivery text := p_order->>'delivery'; v_row public.shop_orders; v_item jsonb; v_product public.shop_products; v_option jsonb; v_count integer;
  v_store public.shop_stores; v_items jsonb := '[]'; v_subtotal bigint := 0; v_shipping integer := 0; v_fee integer := 0;
begin
  perform public.shop_member(p_user);
  select * into v_row from public.shop_orders where id = v_id;
  if v_row.id is not null then
    if v_row.buyer is distinct from p_user then raise exception 'ORDER_NOT_FOUND'; end if;
    return public.shop_order_json(p_user, v_row);
  end if;
  select * into v_store from public.shop_stores where user_id = (p_order->>'seller')::uuid;
  if v_store.user_id is null or v_store.paused or v_store.user_id = p_user or public.social_blocked(p_user, v_store.user_id) then raise exception 'PRODUCT_NOT_FOUND'; end if;
  if v_pay = 'card' and not (v_store.stripe_ready and v_store.stripe_live = p_live) then raise exception 'SHOP_NO_CARD'; end if;
  if (select count(*) from public.shop_orders where buyer = p_user and state in ('unpaid', 'requested') and created_at > now() - interval '1 day') >= 15 then raise exception 'SHOP_LIMIT'; end if;
  for v_item in select value from jsonb_array_elements(p_order->'items') order by value->>'product' loop
    v_count := (v_item->>'count')::integer;
    select * into v_product from public.shop_products where id = (v_item->>'product')::uuid and seller = v_store.user_id for update;
    if v_product.id is null or not public.shop_visible(p_user, v_product) then raise exception 'PRODUCT_NOT_FOUND'; end if;
    select item into v_option from jsonb_array_elements(v_product.options) item where item->>'id' = v_item->>'option';
    if v_option is null or (v_option->>'stock')::integer < v_count or v_count < 1 then raise exception 'SHOP_STOCK'; end if;
    -- Si el precio cambió mientras se compraba, se avisa antes de cobrar.
    if (v_item->>'price')::integer is distinct from v_product.price then raise exception 'SHOP_PRICE'; end if;
    if (v_delivery = 'shipping' and v_product.shipping is null) or (v_delivery = 'pickup' and not v_product.pickup) then raise exception 'SHOP_DELIVERY'; end if;
    v_items := v_items || jsonb_build_object('product', v_product.id, 'option', v_option->>'id', 'optionName', v_option->>'name', 'title', v_product.title, 'photo', v_product.photos[1], 'price', v_product.price, 'count', v_count);
    -- Dos renglones de la misma opción no pueden pasarse de lo que hay.
    perform public.shop_move_stock(jsonb_build_array(v_items->-1), -1);
    v_subtotal := v_subtotal + v_product.price::bigint * v_count;
    if v_delivery = 'shipping' then v_shipping := greatest(v_shipping, v_product.shipping); end if;
  end loop;
  if v_subtotal = 0 or v_subtotal + v_shipping > 20000000 then raise exception 'SHOP_LIMIT'; end if;
  if v_pay = 'card' then v_fee := round(v_subtotal * p_fee_percent / 100); end if;
  insert into public.shop_orders (id, buyer, seller, store_name, pay, state, items, subtotal, shipping, total, fee, delivery, address, note, live)
  values (v_id, p_user, v_store.user_id, v_store.name, v_pay, case when v_pay = 'card' then 'unpaid' else 'requested' end, v_items, v_subtotal, v_shipping, v_subtotal + v_shipping, v_fee, v_delivery, case when v_delivery = 'shipping' then p_order->'address' end, coalesce(p_order->>'note', ''), p_live)
  returning * into v_row;
  if v_pay = 'direct' then perform public.social_notify(v_store.user_id, p_user, 'shop_order', v_id, 'requested'); end if;
  return public.shop_order_json(p_user, v_row);
end $$;

-- Siempre guarda la sesión, aunque el pedido se haya cancelado mientras se creaba; avisa si todavía se puede pagar.
create or replace function public.shop_order_session(p_id uuid, p_session text) returns boolean
language sql security definer set search_path = public as $$ update public.shop_orders set stripe_session = p_session where id = p_id and (stripe_session is null or stripe_session = p_session) returning state = 'unpaid'; $$;

-- El pago llega por el aviso de Stripe y por el regreso de quien compra: sólo cuenta una vez.
create or replace function public.shop_order_paid(p_session text, p_id uuid, p_payment text, p_charge text, p_amount integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_orders;
begin
  select * into v_row from public.shop_orders where stripe_session = p_session or (id = p_id and stripe_session is null) for update;
  if v_row.id is null then return null; end if;
  if v_row.paid_at is not null then return jsonb_build_object('id', v_row.id, 'seller', v_row.seller, 'done', true); end if;
  if p_amount is distinct from v_row.total then raise exception 'SHOP_PRICE'; end if;
  -- Pagó cuando el apartado ya había vencido, o alguna de las dos cuentas ya no existe: se devuelve.
  if v_row.state <> 'unpaid' or v_row.seller is null or v_row.buyer is null then
    if v_row.state = 'unpaid' then perform public.shop_close_order(v_row.id, 'cancelled', 'expired'); end if;
    update public.shop_orders set stripe_session = p_session, stripe_payment = p_payment, stripe_charge = p_charge, paid_at = clock_timestamp(), stripe_refund = 'pending' where id = v_row.id;
    return jsonb_build_object('id', v_row.id, 'refund', true);
  end if;
  update public.shop_orders set state = 'paid', stripe_session = p_session, stripe_payment = p_payment, stripe_charge = p_charge, paid_at = clock_timestamp() where id = v_row.id;
  perform public.social_notify(v_row.seller, v_row.buyer, 'shop_order', v_row.id, 'paid');
  if v_row.live then perform public.ad_sale(v_row); end if;
  return jsonb_build_object('id', v_row.id, 'seller', v_row.seller, 'done', false);
end $$;

create or replace function public.shop_orders_list(p_user uuid, p_selling boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.shop_expire(p_user);
  return coalesce((select jsonb_agg(public.shop_order_json(p_user, o) order by o.created_at desc) from (select * from public.shop_orders where case when p_selling then seller = p_user and state <> 'unpaid' and not (state = 'cancelled' and pay = 'card' and paid_at is null) else buyer = p_user end order by created_at desc limit 100) o), '[]'::jsonb);
end $$;

create or replace function public.shop_order(p_user uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_orders;
begin
  perform public.shop_expire(p_user);
  select * into v_row from public.shop_orders where id = p_id and (buyer = p_user or (seller = p_user and state <> 'unpaid'));
  if v_row.id is null then raise exception 'ORDER_NOT_FOUND'; end if;
  update public.social_notices set read_at = coalesce(read_at, now()) where user_id = p_user and entity = p_id and kind in ('shop_order', 'shop_message');
  return public.shop_order_json(p_user, v_row) || jsonb_build_object('messages', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'mine', sender = p_user, 'body', body, 'createdAt', created_at) order by created_at) from public.shop_order_messages where order_id = p_id), '[]'::jsonb),
    'reviewed', coalesce((select jsonb_agg(product_id) from public.shop_reviews where order_id = p_id), '[]'::jsonb));
end $$;

-- Lo que necesita el servidor para cobrar, devolver o pagar. Nunca sale al teléfono.
create or replace function public.shop_order_money(p_user uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_row public.shop_orders;
begin
  select * into v_row from public.shop_orders where id = p_id and (p_user is null or p_user in (buyer, seller));
  if v_row.id is null then raise exception 'ORDER_NOT_FOUND'; end if;
  return to_jsonb(v_row) - 'address' - 'note' || jsonb_build_object('account', (select stripe_account from public.shop_stores where user_id = v_row.seller));
end $$;

-- Pasos del pedido. Los que mueven dinero («refund») los confirma el servidor después de hablar con Stripe.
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
    update public.shop_orders set state = 'problem', reason = left(p_data->>'reason', 300), problem_at = clock_timestamp() where id = p_id; v_told := 'problem';
  elsif p_step = 'cancel' and v_row.state in ('requested', 'accepted', 'unpaid') and v_row.paid_at is null and (not v_sells or v_row.state <> 'unpaid') then
    perform public.shop_close_order(p_id, 'cancelled', case when v_sells then 'seller' else 'buyer' end); v_told := 'cancelled';
  else raise exception 'ORDER_STEP'; end if;
  if v_row.state <> 'unpaid' then perform public.social_notify(v_other, p_user, 'shop_order', p_id, v_told); end if;
  return jsonb_build_object('other', v_other);
end $$;

-- Reserva la devolución antes de pedirla: dos toques o dos personas no devuelven dos veces.
create or replace function public.shop_refund_check(p_user uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_orders;
begin
  select * into v_row from public.shop_orders where id = p_id and p_user in (buyer, seller) for update;
  if v_row.id is null then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_row.pay <> 'card' or v_row.paid_at is null or v_row.stripe_transfer is not null or not (v_row.state = 'paid' or (v_row.seller is null and v_row.state in ('shipped', 'problem')) or v_row.stripe_refund is not distinct from 'pending' or (coalesce(v_row.seller = p_user, false) and v_row.state in ('shipped', 'problem'))) then raise exception 'ORDER_STEP'; end if;
  -- Mientras se devuelve no puede enviarse ni pagarse a la tienda.
  update public.shop_orders set state = 'problem', reason = coalesce(reason, 'refund'), stripe_refund = coalesce(stripe_refund, 'pending') where id = p_id;
end $$;

create or replace function public.shop_refunded(p_user uuid, p_id uuid, p_refund text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_orders; v_other uuid;
begin
  select * into v_row from public.shop_orders where id = p_id for update;
  update public.shop_orders set stripe_refund = p_refund where id = p_id;
  if v_row.state = 'refunded' then return null; end if;
  update public.shop_orders set state = 'refunded', closed_at = clock_timestamp(), reason = case when p_user = v_row.seller then 'seller' when p_user = v_row.buyer then 'buyer' when v_row.state = 'cancelled' then 'expired' else 'review' end where id = p_id;
  -- Si nunca salió de la tienda, vuelve al inventario. Un apartado vencido ya había regresado.
  if v_row.shipped_at is null and v_row.state <> 'cancelled' then perform public.shop_move_stock(v_row.items, 1); end if;
  v_other := case when p_user = v_row.seller then v_row.buyer else v_row.seller end;
  if p_user is not null then if v_other is not null then perform public.social_notify(v_other, p_user, 'shop_order', p_id, 'refunded'); end if;
  elsif v_row.state <> 'cancelled' and v_row.seller is not null and v_row.buyer is not null then
    perform public.social_notify(v_row.buyer, v_row.seller, 'shop_order', p_id, 'refunded'); perform public.social_notify(v_row.seller, v_row.buyer, 'shop_order', p_id, 'refunded');
  end if;
  return v_other;
end $$;

-- Dinero que falta mover, de cualquier persona. Cada pedido se aparta 10 minutos para que dos servidores no lo intenten a la vez.
create or replace function public.shop_payouts(p_live boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_out jsonb;
begin
  perform public.shop_expire(null);
  with due as (
    select o.id from public.shop_orders o join public.shop_stores s on s.user_id = o.seller
    where o.state = 'delivered' and o.pay = 'card' and o.live = p_live and o.stripe_transfer is null and o.stripe_refund is null and o.stripe_charge is not null and s.stripe_account is not null and s.stripe_ready and s.stripe_live = p_live
      and (o.money_tried_at is null or o.money_tried_at < now() - interval '10 minutes')
    order by o.money_tried_at nulls first limit 5 for update of o skip locked
  ), claimed as (update public.shop_orders o set money_tried_at = clock_timestamp() from due where o.id = due.id returning o.*)
  select jsonb_agg(jsonb_build_object('id', c.id, 'amount', c.total - c.fee, 'charge', c.stripe_charge, 'account', s.stripe_account)) into v_out from claimed c join public.shop_stores s on s.user_id = c.seller;
  return coalesce(v_out, '[]'::jsonb);
end $$;
create or replace function public.shop_refunds_due(p_live boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_out jsonb;
begin
  with due as (select id from public.shop_orders where stripe_refund = 'pending' and live = p_live and (money_tried_at is null or money_tried_at < now() - interval '10 minutes') order by money_tried_at nulls first limit 5 for update skip locked),
  claimed as (update public.shop_orders o set money_tried_at = clock_timestamp() from due where o.id = due.id returning o.*)
  select jsonb_agg(jsonb_build_object('id', id, 'payment', stripe_payment)) into v_out from claimed;
  return coalesce(v_out, '[]'::jsonb);
end $$;

-- Para el equipo de VITAMATE, desde el editor de la base: casos sin acuerdo y su resolución.
create or replace function public.shop_cases() returns table (number bigint, total numeric, reason text, since timestamptz, messages bigint)
language sql stable security definer set search_path = public as $$
  select o.number, o.total / 100.0, o.reason, o.problem_at, (select count(*) from public.shop_order_messages where order_id = o.id) from public.shop_orders o where o.state = 'problem' and o.pay = 'card' and o.stripe_refund is null order by o.problem_at;
$$;
create or replace function public.shop_resolve(p_number bigint, p_refund boolean) returns text
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_orders;
begin
  select * into v_row from public.shop_orders where number = p_number and state = 'problem' and pay = 'card' and stripe_refund is null and stripe_transfer is null for update;
  if v_row.id is null then raise exception 'ORDER_STEP'; end if;
  if p_refund then update public.shop_orders set stripe_refund = 'pending' where id = v_row.id; return 'refund'; end if;
  perform public.shop_close_order(v_row.id, 'delivered', 'review');
  return 'release';
end $$;
create or replace function public.shop_paid_out(p_id uuid, p_transfer text) returns void
language sql security definer set search_path = public as $$ update public.shop_orders set stripe_transfer = p_transfer where id = p_id; $$;

-- Dinero de otras personas que todavía depende de esta cuenta.
create or replace function public.shop_open_sales(p_user uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.shop_orders where live and pay = 'card' and ((seller = p_user and (state in ('paid', 'shipped', 'problem') or (state = 'delivered' and stripe_transfer is null and stripe_refund is null))) or (buyer = p_user and state in ('paid', 'problem')));
$$;

create or replace function public.shop_order_say(p_user uuid, p_id uuid, p_message uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_orders; v_other uuid;
begin
  select * into v_row from public.shop_orders where id = p_id and p_user in (buyer, seller) and state <> 'unpaid';
  v_other := case when v_row.seller = p_user then v_row.buyer else v_row.seller end;
  if v_row.id is null or v_other is null then raise exception 'ORDER_NOT_FOUND'; end if;
  -- Un pedido vigente se puede platicar aunque haya bloqueo; uno cerrado hace un mes, ya no.
  if v_row.closed_at < now() - interval '30 days' then raise exception 'ORDER_STEP'; end if;
  insert into public.shop_order_messages (id, order_id, sender, body) values (p_message, p_id, p_user, btrim(p_body)) on conflict (id) do nothing;
  if found then perform public.social_notify(v_other, p_user, 'shop_message', p_id, p_body); end if;
  return v_other;
end $$;

create or replace function public.shop_review(p_user uuid, p_order uuid, p_product uuid, p_stars integer, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_row public.shop_orders;
begin
  select * into v_row from public.shop_orders where id = p_order and buyer = p_user and state = 'delivered' and live and items @> jsonb_build_array(jsonb_build_object('product', p_product));
  if v_row.id is null then raise exception 'ORDER_STEP'; end if;
  insert into public.shop_reviews (order_id, product_id, buyer, stars, body) values (p_order, p_product, p_user, p_stars, btrim(p_body))
  on conflict (order_id, product_id) do update set stars = excluded.stars, body = excluded.body;
  perform public.social_notify(v_row.seller, p_user, 'shop_review', p_product, p_stars::text);
  return v_row.seller;
end $$;

-- Panel de quien vende.
create or replace function public.shop_panel(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.shop_expire(p_user);
  return jsonb_build_object('store', public.shop_store_json(p_user, p_user), 'adult', public.social_adult(p_user), 'linked', exists (select 1 from public.shop_stores where user_id = p_user and stripe_account is not null),
    'products', coalesce((select jsonb_agg(public.shop_card(p_user, p) || jsonb_build_object('waiting', (select count(*) from public.shop_questions q where q.product_id = p.id and q.answer is null and q.hidden_at is null)) order by p.created_at desc) from public.shop_products p where p.seller = p_user and p.deleted_at is null), '[]'::jsonb),
    'todo', (select count(*) from public.shop_orders where seller = p_user and state in ('requested', 'accepted', 'paid', 'problem')),
    'month', (select jsonb_build_object('orders', count(*), 'sales', coalesce(sum(subtotal), 0)) from public.shop_orders where seller = p_user and live and state in ('paid', 'accepted', 'shipped', 'delivered') and created_at > now() - interval '30 days'),
    'held', (select coalesce(sum(total - fee), 0) from public.shop_orders where seller = p_user and live and pay = 'card' and state in ('paid', 'shipped', 'problem')),
    'sent', (select coalesce(sum(total - fee), 0) from public.shop_orders where seller = p_user and live and stripe_transfer is not null));
end $$;

create or replace function public.shop_stripe(p_user uuid, p_account text, p_ready boolean, p_live boolean) returns text
language plpgsql security definer set search_path = public as $$
declare v_account text;
begin
  update public.shop_stores set stripe_account = null, stripe_ready = false, stripe_live = p_live where user_id = p_user and stripe_live <> p_live;
  update public.shop_stores set stripe_account = coalesce(p_account, stripe_account), stripe_ready = coalesce(p_ready, stripe_ready) where user_id = p_user returning stripe_account into v_account;
  if not found then raise exception 'SHOP_STORE'; end if;
  return v_account;
end $$;

-- ---------- Anuncios ----------

-- Lo que cuesta que una persona vea un anuncio: 6 centavos, es decir, 60 pesos por cada mil.
create or replace function public.ad_price() returns integer language sql immutable set search_path = public as $$ select 6; $$;

create or replace function public.ad_json(p_ad public.ad_campaigns) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_ad.id, 'headline', p_ad.headline, 'body', p_ad.body, 'places', to_jsonb(p_ad.places), 'fresh', p_ad.fresh, 'daily', p_ad.daily, 'paid', p_ad.paid, 'spent', p_ad.spent, 'paused', p_ad.paused, 'hidden', p_ad.hidden_at is not null, 'createdAt', p_ad.created_at,
    'product', (select public.shop_card(p_ad.owner, p) from public.shop_products p where p.id = p_ad.product_id and p.deleted_at is null),
    'post', (select jsonb_build_object('id', id, 'body', left(body, 120), 'photo', photos[1]) from public.social_posts where id = p_ad.post_id),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'views', views, 'people', people, 'opens', opens, 'spent', spent, 'orders', orders, 'sales', sales) order by day) from public.ad_days where campaign_id = p_ad.id and day > public.shop_today() - 30), '[]'::jsonb),
    'totals', (select jsonb_build_object('views', coalesce(sum(views), 0), 'people', coalesce(sum(people), 0), 'opens', coalesce(sum(opens), 0), 'orders', coalesce(sum(orders), 0), 'sales', coalesce(sum(sales), 0)) from public.ad_days where campaign_id = p_ad.id));
$$;

create or replace function public.ad_list(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.ad_json(c) order by c.created_at desc), '[]'::jsonb) from public.ad_campaigns c where owner = p_user and deleted_at is null;
$$;

create or replace function public.ad_save(p_user uuid, p_ad jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p_ad->>'id')::uuid; v_product uuid := (p_ad->>'product')::uuid; v_post uuid := (p_ad->>'post')::uuid; v_row public.ad_campaigns; v_places text[];
begin
  perform public.shop_member(p_user);
  select array_agg(value) into v_places from jsonb_array_elements_text(p_ad->'places');
  select * into v_row from public.ad_campaigns where id = v_id for update;
  if v_row.id is not null then
    if v_row.owner <> p_user or v_row.deleted_at is not null then raise exception 'AD_NOT_FOUND'; end if;
    update public.ad_campaigns set headline = btrim(p_ad->>'headline'), body = coalesce(p_ad->>'body', ''), places = v_places, fresh = (p_ad->>'fresh')::boolean, daily = (p_ad->>'daily')::integer, paused = coalesce((p_ad->>'paused')::boolean, false) where id = v_id returning * into v_row;
    return public.ad_json(v_row);
  end if;
  if (select count(*) from public.ad_campaigns where owner = p_user and deleted_at is null) >= 50 then raise exception 'SHOP_LIMIT'; end if;
  if v_product is not null then
    if not exists (select 1 from public.shop_products where id = v_product and seller = p_user and deleted_at is null and hidden_at is null) then raise exception 'PRODUCT_NOT_FOUND'; end if;
  -- Sólo se anuncia lo que ya es para todas las personas: pagar no abre algo privado.
  elsif not exists (select 1 from public.social_posts where id = v_post and author = p_user and hidden_at is null and audience = 'everyone') then raise exception 'AD_POST'; end if;
  insert into public.ad_campaigns (id, owner, product_id, post_id, headline, body, places, fresh, daily) values (v_id, p_user, v_product, case when v_product is null then v_post end, btrim(p_ad->>'headline'), coalesce(p_ad->>'body', ''), v_places, (p_ad->>'fresh')::boolean, (p_ad->>'daily')::integer) returning * into v_row;
  return public.ad_json(v_row);
end $$;

create or replace function public.ad_pay_start(p_user uuid, p_campaign uuid, p_id uuid, p_amount integer, p_live boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.ad_campaigns set live = p_live where id = p_campaign and owner = p_user and deleted_at is null and hidden_at is null and num_nonnulls(product_id, post_id) = 1 and (live = p_live or paid = 0);
  if not found then raise exception 'AD_NOT_FOUND'; end if;
  insert into public.ad_payments (id, campaign_id, owner, amount, live) values (p_id, p_campaign, p_user, p_amount, p_live);
end $$;
create or replace function public.ad_pay_session(p_id uuid, p_session text) returns void
language sql security definer set search_path = public as $$ update public.ad_payments set stripe_session = p_session where id = p_id; $$;

create or replace function public.ad_paid(p_session text, p_id uuid, p_payment text, p_amount integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_row public.ad_payments;
begin
  update public.ad_payments set paid_at = now(), stripe_payment = p_payment, stripe_session = p_session where (stripe_session = p_session or (id = p_id and stripe_session is null)) and paid_at is null and amount = p_amount returning * into v_row;
  if v_row.id is null then return exists (select 1 from public.ad_payments where stripe_session = p_session and paid_at is not null); end if;
  update public.ad_campaigns set paid = paid + v_row.amount, paused = false where id = v_row.campaign_id and deleted_at is null and live = v_row.live;
  -- Pagó un anuncio que ya se había terminado: se devuelve completo.
  if not found then
    update public.ad_payments set refunded = amount where id = v_row.id;
    insert into public.ad_refunds (payment_id, stripe_payment, amount, live) values (v_row.id, p_payment, v_row.amount, v_row.live);
  end if;
  return true;
end $$;

-- Termina un anuncio y anota lo que no se usó para devolverlo, del pago más nuevo al más viejo.
create or replace function public.ad_close(p_user uuid, p_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare v_row public.ad_campaigns; v_left integer; v_pay public.ad_payments; v_part integer; v_total integer := 0;
begin
  select * into v_row from public.ad_campaigns where id = p_id and owner = p_user for update;
  if v_row.id is null then raise exception 'AD_NOT_FOUND'; end if;
  v_left := v_row.paid - v_row.spent;
  update public.ad_campaigns set paid = spent, paused = true, deleted_at = coalesce(deleted_at, now()) where id = p_id;
  for v_pay in select * from public.ad_payments where campaign_id = p_id and paid_at is not null and stripe_payment is not null and amount > refunded order by paid_at desc for update loop
    v_part := least(v_left, v_pay.amount - v_pay.refunded);
    exit when v_part <= 0;
    update public.ad_payments set refunded = refunded + v_part where id = v_pay.id;
    insert into public.ad_refunds (payment_id, stripe_payment, amount, live) values (v_pay.id, v_pay.stripe_payment, v_part, v_pay.live);
    v_total := v_total + v_part; v_left := v_left - v_part;
  end loop;
  return v_total;
end $$;
-- Devoluciones pendientes; cada una se aparta 10 minutos para que no se intente dos veces a la vez.
create or replace function public.ad_refunds_due(p_live boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_out jsonb;
begin
  with due as (select id from public.ad_refunds where stripe_refund is null and live = p_live and (tried_at is null or tried_at < now() - interval '10 minutes') order by tried_at nulls first limit 5 for update skip locked),
  claimed as (update public.ad_refunds a set tried_at = clock_timestamp() from due where a.id = due.id returning a.*)
  select jsonb_agg(jsonb_build_object('id', id, 'payment', stripe_payment, 'amount', amount)) into v_out from claimed;
  return coalesce(v_out, '[]'::jsonb);
end $$;
create or replace function public.ad_refunded(p_id uuid, p_refund text) returns void
language sql security definer set search_path = public as $$ update public.ad_refunds set stripe_refund = p_refund where id = p_id; $$;

-- Elige anuncios para una persona. No usa su salud, su cuerpo, su actividad ni sus mensajes: sólo dónde está y si ya lo vio.
create or replace function public.ad_pick(p_user uuid, p_place text, p_count integer, p_live boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_out jsonb := '[]'; v_ad public.ad_campaigns; v_serve uuid;
begin
  delete from public.ad_serves where id in (select id from public.ad_serves where created_at < now() - interval '30 days' limit 500);
  -- Nadie ve más de 40 anuncios al día.
  if (select count(*) from public.ad_serves where user_id = p_user and seen_at > now() - interval '1 day') >= 40 then return v_out; end if;
  for v_ad in
    select c.* from public.ad_campaigns c left join public.ad_days d on d.campaign_id = c.id and d.day = public.shop_today()
    where not c.paused and c.live = p_live and num_nonnulls(c.product_id, c.post_id) = 1 and c.hidden_at is null and c.deleted_at is null and c.paid - c.spent >= public.ad_price() and c.owner <> p_user and p_place = any(c.places)
      and coalesce(d.spent, 0) + public.ad_price() <= c.daily
      -- El gasto del día se reparte: no se va todo en la primera hora.
      and coalesce(d.spent, 0) <= c.daily * (.15 + extract(epoch from (now() at time zone 'America/Mexico_City')::time) / 86400)
      and not public.social_blocked(p_user, c.owner)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id in (c.id, c.product_id, c.post_id))
      and (not c.fresh or not exists (select 1 from public.social_follows f where f.follower = p_user and f.followee = c.owner))
      and (select count(*) from public.ad_serves s where s.user_id = p_user and s.campaign_id = c.id and s.seen_at > now() - interval '1 day') < 3
      and not exists (select 1 from public.ad_serves s where s.user_id = p_user and s.campaign_id = c.id and s.seen_at > now() - interval '30 minutes')
      and (c.product_id is null or exists (select 1 from public.shop_products p where p.id = c.product_id and public.shop_visible(p_user, p) and public.shop_stock(p.options) > 0))
      and (c.post_id is null or exists (select 1 from public.social_posts p where p.id = c.post_id and p.hidden_at is null and p.audience = 'everyone'))
    order by random() limit least(p_count, 5)
  loop
    insert into public.ad_serves (campaign_id, user_id, place) values (v_ad.id, p_user, p_place) returning id into v_serve;
    v_out := v_out || (jsonb_build_object('serve', v_serve, 'id', v_ad.id, 'headline', v_ad.headline, 'body', v_ad.body, 'owner', public.social_person(v_ad.owner))
      || case when v_ad.product_id is not null then jsonb_build_object('product', (select public.shop_card(p_user, p) from public.shop_products p where p.id = v_ad.product_id))
         else jsonb_build_object('post', (select jsonb_build_object('id', id, 'photo', photos[1], 'body', left(body, 160)) from public.social_posts where id = v_ad.post_id)) end);
  end loop;
  return v_out;
end $$;

-- Una vista se cobra una vez, sólo si de verdad se mandó a esa persona hace poco y queda presupuesto.
create or replace function public.ad_seen(p_user uuid, p_serve uuid, p_opened boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_serve public.ad_serves; v_new boolean; v_price integer := public.ad_price();
begin
  select * into v_serve from public.ad_serves where id = p_serve and user_id = p_user and created_at > now() - interval '6 hours' for update;
  if v_serve.id is null then return; end if;
  if v_serve.seen_at is null then
    -- El tope por persona también vale aunque alguien pida muchos anuncios de golpe.
    perform 1 from public.ad_campaigns where id = v_serve.campaign_id for update;
    if (select count(*) from public.ad_serves where user_id = p_user and campaign_id = v_serve.campaign_id and seen_at > now() - interval '1 day') >= 3 then return; end if;
    update public.ad_campaigns set spent = spent + v_price where id = v_serve.campaign_id and paid - spent >= v_price and not paused and deleted_at is null and hidden_at is null
      and coalesce((select d.spent from public.ad_days d where d.campaign_id = v_serve.campaign_id and d.day = public.shop_today()), 0) + v_price <= daily;
    if not found then return; end if;
    v_new := not exists (select 1 from public.ad_serves where campaign_id = v_serve.campaign_id and user_id = p_user and seen_at is not null);
    update public.ad_serves set seen_at = clock_timestamp() where id = p_serve;
    insert into public.ad_days (campaign_id, day, views, people, spent) values (v_serve.campaign_id, public.shop_today(), 1, v_new::integer, v_price)
    on conflict (campaign_id, day) do update set views = ad_days.views + 1, people = ad_days.people + excluded.people, spent = ad_days.spent + v_price;
  end if;
  if p_opened and v_serve.opened_at is null then
    update public.ad_serves set opened_at = clock_timestamp() where id = p_serve;
    insert into public.ad_days (campaign_id, day, opens) values (v_serve.campaign_id, public.shop_today(), 1) on conflict (campaign_id, day) do update set opens = ad_days.opens + 1;
  end if;
end $$;

-- Una venta cuenta para el anuncio que esa persona abrió en los últimos 7 días.
create or replace function public.ad_sale(p_order public.shop_orders) returns void
language plpgsql security definer set search_path = public as $$
declare v_item jsonb; v_campaign uuid;
begin
  for v_item in select value from jsonb_array_elements(p_order.items) loop
    select s.campaign_id into v_campaign from public.ad_serves s join public.ad_campaigns c on c.id = s.campaign_id where s.user_id = p_order.buyer and c.product_id = (v_item->>'product')::uuid and s.opened_at > now() - interval '7 days' order by s.opened_at desc limit 1;
    if v_campaign is not null then
      insert into public.ad_days (campaign_id, day, orders, sales) values (v_campaign, public.shop_today(), 1, (v_item->>'price')::integer * (v_item->>'count')::integer)
      on conflict (campaign_id, day) do update set orders = ad_days.orders + 1, sales = ad_days.sales + excluded.sales;
    end if;
  end loop;
end $$;

create or replace function public.ad_hide(p_user uuid, p_id uuid) returns void
language sql security definer set search_path = public as $$ insert into public.social_hidden (user_id, content_id) select p_user, id from public.ad_campaigns where id = p_id on conflict do nothing; $$;

-- Las fotos de la tienda y de los pedidos también están en uso.
create or replace function public.social_unused_files(p_user uuid, p_files text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(file), '{}') from unnest(p_files) file
  where file like p_user::text || '/%'
    and not exists (select 1 from public.social_profiles where user_id = p_user and avatar_path = file)
    and not exists (select 1 from public.social_posts where author = p_user and (file = any(photos) or file = video))
    and not exists (select 1 from public.social_messages m where sender = p_user and public.social_message_live(m) and file = any(public.social_message_files(m)))
    and not exists (select 1 from public.shop_stores where user_id = p_user and photo = file)
    and not exists (select 1 from public.shop_products where seller = p_user and deleted_at is null and file = any(photos))
    and not public.shop_file_used(file)
    and not exists (select 1 from public.social_groups where photo = file)
    and not exists (select 1 from public.coach_messages where user_id = p_user and metadata->'voice'->>'clip' = file)
    and not exists (select 1 from public.social_stories where author = p_user and file = any(public.social_story_files(photo, media)));
$$;

-- ---------- Permisos ----------

-- Los avisos de compras y ventas no pertenecen a ningún grupo silenciable: hay dinero de por medio.
create or replace function public.social_quiet_group(p_kind text) returns text
language sql immutable set search_path = public as $$
  select case when p_kind like 'shop\_%' then 'shop' when p_kind in ('message', 'missed_call') then 'messages'
    when p_kind in ('like', 'comment', 'reply', 'comment_like', 'mention', 'story_like', 'story_mention', 'story_answer') then 'posts'
    when p_kind in ('cheer', 'challenge', 'challenge_joined', 'workout_accepted') then 'challenges' else 'people' end;
$$;

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'social\_%' or proname like 'shop\_%' or proname like 'ad\_%') and proname <> 'social_can_join' loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
