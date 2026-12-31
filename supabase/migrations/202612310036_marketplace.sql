-- VITASHOP como mercado: direcciones guardadas, alta de vendedores y portada.
-- Sólo agrega. Los datos del alta son privados: nunca salen en la tienda pública.

create table if not exists public.shop_addresses (
  id uuid primary key,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  label text not null default '' check (char_length(label) <= 24),
  address jsonb not null check (jsonb_typeof(address) = 'object' and pg_column_size(address) < 2000),
  main boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists shop_addresses_user_idx on public.shop_addresses (user_id, created_at desc);
create unique index if not exists shop_addresses_main_idx on public.shop_addresses (user_id) where main;

create table if not exists public.shop_sellers (
  user_id uuid primary key references public.social_profiles(user_id) on delete cascade,
  kind text not null check (kind in ('person', 'business')),
  legal_name text not null check (char_length(legal_name) between 3 and 120),
  rfc text not null check (rfc ~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$' and char_length(rfc) = case kind when 'person' then 13 else 12 end),
  phone text not null check (char_length(phone) between 10 and 18),
  email text not null check (char_length(email) between 5 and 120),
  address jsonb not null check (jsonb_typeof(address) = 'object' and pg_column_size(address) < 2000),
  categories text[] not null check (cardinality(categories) between 1 and 9),
  terms_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.shop_addresses enable row level security;
alter table public.shop_sellers enable row level security;
revoke all on public.shop_addresses, public.shop_sellers from anon, authenticated;
grant select, insert, update, delete on public.shop_addresses, public.shop_sellers to service_role;

-- ---------- Direcciones ----------
create or replace function public.shop_address_list(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(address || jsonb_build_object('id', id, 'label', label, 'main', main) order by main desc, created_at desc), '[]'::jsonb) from public.shop_addresses where user_id = p_user;
$$;

create or replace function public.shop_address_save(p_user uuid, p_id uuid, p_label text, p_address jsonb, p_main boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_main boolean;
begin
  perform public.social_require_profile(p_user);
  perform 1 from public.social_profiles where user_id = p_user for update;
  if exists (select 1 from public.shop_addresses where id = p_id and user_id <> p_user) then raise exception 'ADDRESS_NOT_FOUND'; end if;
  if not exists (select 1 from public.shop_addresses where id = p_id) and (select count(*) from public.shop_addresses where user_id = p_user) >= 10 then raise exception 'ADDRESS_LIMIT'; end if;
  -- La primera siempre queda como principal, y la principal sólo cambia al elegir otra.
  v_main := p_main or not exists (select 1 from public.shop_addresses where user_id = p_user and main and id <> p_id);
  if v_main then update public.shop_addresses set main = false where user_id = p_user and main and id <> p_id; end if;
  insert into public.shop_addresses (id, user_id, label, address, main) values (p_id, p_user, btrim(p_label), p_address, v_main)
  on conflict (id) do update set label = excluded.label, address = excluded.address, main = excluded.main;
  return public.shop_address_list(p_user);
end $$;

create or replace function public.shop_address_remove(p_user uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  delete from public.shop_addresses where id = p_id and user_id = p_user;
  if not exists (select 1 from public.shop_addresses where user_id = p_user and main) then
    update public.shop_addresses set main = true where id = (select id from public.shop_addresses where user_id = p_user order by created_at desc limit 1);
  end if;
  return public.shop_address_list(p_user);
end $$;

-- ---------- Alta de vendedores ----------
create or replace function public.shop_seller_get(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('kind', kind, 'legalName', legal_name, 'rfc', rfc, 'phone', phone, 'email', email, 'address', address, 'categories', to_jsonb(categories), 'since', created_at) from public.shop_sellers where user_id = p_user;
$$;

create or replace function public.shop_seller_save(p_user uuid, p_seller jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.shop_member(p_user);
  insert into public.shop_sellers (user_id, kind, legal_name, rfc, phone, email, address, categories)
  values (p_user, p_seller->>'kind', btrim(p_seller->>'legalName'), upper(p_seller->>'rfc'), btrim(p_seller->>'phone'), lower(btrim(p_seller->>'email')), p_seller->'address', array(select jsonb_array_elements_text(p_seller->'categories')))
  on conflict (user_id) do update set kind = excluded.kind, legal_name = excluded.legal_name, rfc = excluded.rfc, phone = excluded.phone, email = excluded.email, address = excluded.address, categories = excluded.categories, updated_at = now();
  return public.shop_seller_get(p_user);
end $$;

-- Abrir tienda y publicar productos nuevos pide el alta completa. Lo que ya estaba publicado sigue.
create or replace function public.shop_needs_seller() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_known boolean;
begin
  if tg_table_name = 'shop_stores' then v_user := new.user_id; v_known := exists (select 1 from public.shop_stores where user_id = new.user_id);
  else v_user := new.seller; v_known := exists (select 1 from public.shop_products where id = new.id); end if;
  if not v_known and not exists (select 1 from public.shop_sellers where user_id = v_user) then raise exception 'SHOP_SELLER'; end if;
  return new;
end $$;
drop trigger if exists shop_stores_seller on public.shop_stores;
create trigger shop_stores_seller before insert on public.shop_stores for each row execute function public.shop_needs_seller();
drop trigger if exists shop_products_seller on public.shop_products;
create trigger shop_products_seller before insert on public.shop_products for each row execute function public.shop_needs_seller();

-- ---------- Mi cuenta y portada ----------
create or replace function public.shop_account(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('adult', public.social_adult(p_user), 'addresses', public.shop_address_list(p_user),
    'orders', (select count(*) from public.shop_orders where buyer = p_user and state in ('unpaid', 'requested', 'accepted', 'paid', 'shipped', 'problem')),
    'saved', (select count(*) from public.shop_saved s join public.shop_products p on p.id = s.product_id where s.user_id = p_user and p.deleted_at is null),
    'registered', exists (select 1 from public.shop_sellers where user_id = p_user),
    'store', public.shop_store_json(p_user, p_user),
    'todo', (select count(*) from public.shop_orders where seller = p_user and state in ('requested', 'accepted', 'paid', 'problem')));
$$;

create or replace function public.shop_cards(p_user uuid, p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.shop_card(p_user, p) order by array_position(p_ids, p.id)), '[]'::jsonb) from public.shop_products p where p.id = any(p_ids) and public.shop_visible(p_user, p);
$$;

create or replace function public.shop_home(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with open as materialized (
    select p, public.shop_stock(p.options) as stock, row_number() over (partition by p.seller order by p.sold desc, p.created_at desc) as turn from public.shop_products p
    where p.deleted_at is null and p.hidden_at is null and not p.paused and p.seller <> p_user and public.shop_visible(p_user, p)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = p.id))
  select jsonb_build_object(
    'offers', (select coalesce(jsonb_agg(public.shop_card(p_user, x.p) order by x.off desc), '[]'::jsonb) from (select p, 1 - (p).price::numeric / (p).before_price as off from open where stock > 0 and (p).before_price is not null order by off desc limit 12) x),
    'best', (select coalesce(jsonb_agg(public.shop_card(p_user, x.p) order by x.sold desc), '[]'::jsonb) from (select p, (p).sold as sold from open where stock > 0 and (p).sold > 0 order by (p).sold desc, (p).id limit 10) x),
    'stores', (select coalesce(jsonb_agg(public.shop_store_json(p_user, x.seller) || jsonb_build_object('photos', x.photos) order by x.score desc), '[]'::jsonb) from (
      select (p).seller as seller, array_agg((p).photos[1] order by turn) filter (where turn <= 3) as photos, count(*) + sum((p).sold) * 3 as score from open group by (p).seller order by score desc limit 10) x),
    'categories', (select coalesce(jsonb_object_agg(category, total), '{}'::jsonb) from (select (p).category as category, count(*) as total from open group by 1) x));
$$;

do $$ declare f text; begin
  foreach f in array array['shop_address_list(uuid)', 'shop_address_save(uuid, uuid, text, jsonb, boolean)', 'shop_address_remove(uuid, uuid)', 'shop_seller_get(uuid)', 'shop_seller_save(uuid, jsonb)', 'shop_needs_seller()', 'shop_account(uuid)', 'shop_cards(uuid, uuid[])', 'shop_home(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
