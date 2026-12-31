-- Buscador de Social (publicaciones, reels, hashtags), Descubrir y secciones nuevas de VITASHOP.
-- Se puede ejecutar más de una vez.

-- ---------- Hashtags y texto buscable ----------
alter table public.social_posts add column if not exists found tsvector;
create index if not exists social_posts_found_idx on public.social_posts using gin (found);

create table if not exists public.social_post_tags (
  post_id uuid not null references public.social_posts(id) on delete cascade,
  tag text not null check (char_length(tag) between 1 and 40),
  shown text not null check (char_length(shown) between 1 and 40),
  created_at timestamptz not null default now(),
  primary key (tag, post_id)
);
create index if not exists social_post_tags_post_idx on public.social_post_tags (post_id);
create index if not exists social_post_tags_recent_idx on public.social_post_tags (created_at desc);
create index if not exists social_post_tags_prefix_idx on public.social_post_tags (tag text_pattern_ops);
alter table public.social_post_tags enable row level security;
revoke all on public.social_post_tags from public, anon, authenticated;
grant all on public.social_post_tags to service_role;

-- Los hashtags de un texto, sin acentos ni mayúsculas. Un enlace con # no cuenta y uno de puros números tampoco.
create or replace function public.social_tags_in(p_text text) returns table (tag text, shown text)
language sql immutable set search_path = public as $$
  select key, (array_agg(word order by place))[1] from (
    select left(lower(m[2]), 40) as word, left(public.social_plain(m[2]), 40) as key, place
    from regexp_matches(regexp_replace(coalesce(p_text, ''), '(https?://|www\.)\S+', ' ', 'gi'), '(^|[^[:alnum:]_&/#])#([[:alnum:]_]+)', 'g') with ordinality as x(m, place)) words
  where word ~ '[^0-9_]' group by key order by min(place) limit 30;
$$;

create or replace function public.social_post_index() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.found := to_tsvector('simple', public.social_plain(new.body));
  return new;
end $$;
create or replace function public.social_post_tag() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then delete from public.social_post_tags where post_id = new.id; end if;
  insert into public.social_post_tags (post_id, tag, shown, created_at) select new.id, t.tag, t.shown, new.created_at from public.social_tags_in(new.body) t on conflict do nothing;
  return null;
end $$;
drop trigger if exists social_posts_index on public.social_posts;
create trigger social_posts_index before insert or update of body on public.social_posts for each row execute function public.social_post_index();
drop trigger if exists social_posts_tag on public.social_posts;
create trigger social_posts_tag after insert or update of body on public.social_posts for each row execute function public.social_post_tag();
-- Lo ya publicado.
update public.social_posts set found = to_tsvector('simple', public.social_plain(body)) where found is null;
insert into public.social_post_tags (post_id, tag, shown, created_at)
  select p.id, t.tag, t.shown, p.created_at from public.social_posts p, public.social_tags_in(p.body) t where strpos(p.body, '#') > 0 on conflict do nothing;

-- Lo que puede salir en una búsqueda: lo que esa persona ya podía ver, y de quien no se ocultó del buscador.
create or replace function public.social_findable(p_user uuid, p_post public.social_posts) returns boolean
language sql stable security definer set search_path = public as $$
  select p_post.hidden_at is null and p_post.audience <> 'archived' and public.social_can_see(p_user, p_post.author, p_post.audience)
    and (p_post.author = p_user or exists (select 1 from public.social_profiles where user_id = p_post.author and searchable)
      or exists (select 1 from public.social_follows where follower = p_user and followee = p_post.author))
    and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id in (p_post.id, p_post.author));
$$;
create or replace function public.social_heat(p_post public.social_posts) returns numeric
language sql stable security definer set search_path = public as $$
  select ln(1 + (select count(*) from public.social_post_likes where post_id = p_post.id) * 2 + (select count(*) from public.social_comments where post_id = p_post.id) * 3
    + (select count(*) from public.social_reel_views where post_id = p_post.id) * .3)::numeric - (extract(epoch from now() - p_post.created_at) / 1209600)::numeric;
$$;

-- Palabras completas o su inicio: «entre» encuentra «entrenamiento».
create or replace function public.social_words(p_query text) returns tsquery
language sql immutable set search_path = public as $$
  select case when count(*) = 0 then null else to_tsquery('simple', string_agg(word || ':*', ' & ')) end
  from (select word from regexp_split_to_table(public.social_plain(p_query), '[^[:alnum:]]+') word where word <> '' limit 8) words;
$$;

create or replace function public.social_find(p_user uuid, p_query text, p_tag text, p_kind text, p_new boolean, p_offset integer) returns jsonb
language sql stable security definer set search_path = public as $$
  with asked as (select public.social_words(p_query) as words, nullif(public.social_plain(p_tag), '') as tag),
  near as (
    select p from public.social_posts p, asked
    where case when asked.tag is not null then p.id in (select post_id from public.social_post_tags where tag = asked.tag)
        else asked.words is not null and p.found @@ asked.words end
      and (p_kind = 'all' or (p.video is not null) = (p_kind = 'reels')) and public.social_findable(p_user, p)
    order by p.created_at desc limit 600),
  page as (select (p).id, row_number() over (order by case when p_new then extract(epoch from (p).created_at) else public.social_heat(p) end desc, (p).id) as place from near order by place offset p_offset limit 24)
  select coalesce(jsonb_agg(public.social_post_json(p_user, id) order by place), '[]'::jsonb) from page;
$$;

-- Hashtags que empiezan así; sin texto, los que más se usan este mes. Sólo cuenta lo que esa persona puede ver.
create or replace function public.social_tag_list(p_user uuid, p_query text) returns jsonb
language sql stable security definer set search_path = public as $$
  with asked as (select public.social_plain(regexp_replace(coalesce(p_query, ''), '[^[:alnum:]_]', '', 'g')) as q),
  near as (
    select t.tag, t.shown, t.created_at from asked, public.social_post_tags t join public.social_posts p on p.id = t.post_id
    where (case when asked.q = '' then t.created_at > now() - interval '30 days' else starts_with(t.tag, asked.q) end) and public.social_findable(p_user, p)
    order by t.created_at desc limit 3000),
  page as (select tag, mode() within group (order by shown) as shown, count(*) as posts, tag = (select q from asked) as exact from near group by tag order by exact desc, posts desc, tag limit 20)
  select coalesce(jsonb_agg(jsonb_build_object('tag', tag, 'shown', shown, 'posts', posts) order by exact desc, posts desc, tag), '[]'::jsonb) from page;
$$;

create or replace function public.social_tag(p_user uuid, p_tag text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('tag', public.social_plain(p_tag), 'shown', coalesce(mode() within group (order by t.shown), lower(p_tag)), 'posts', count(*))
  from public.social_post_tags t join public.social_posts p on p.id = t.post_id where t.tag = public.social_plain(p_tag) and public.social_findable(p_user, p);
$$;

-- Descubrir: publicaciones y reels abiertos, sin repetir los que ya se mostraron ni dejar que una cuenta llene la pantalla.
create or replace function public.social_explore(p_user uuid, p_skip uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  with near as (
    select p from public.social_posts p
    where p.author <> p_user and (p.video is not null or cardinality(p.photos) > 0) and not p.id = any(coalesce(p_skip, '{}')) and public.social_findable(p_user, p)
    order by p.created_at desc limit 400),
  scored as (select p, public.social_heat(p) + case when (p).author in (select followee from public.social_follows where follower = p_user) then 0 else .4 end as score from near),
  turns as (select p, score - .3 * row_number() over (partition by (p).author order by score desc) as score from scored),
  page as (select (p).id, score from turns order by score desc, (p).id limit 24)
  select coalesce(jsonb_agg(public.social_post_json(p_user, id) order by score desc, id), '[]'::jsonb) from page;
$$;

-- ---------- VITASHOP ----------
-- «playeras» encuentra «playera» y «guantes», «guante».
create or replace function public.shop_word(p_words text, p_word text) returns boolean
language sql immutable set search_path = public as $$
  select position(p_word in p_words) > 0 or (char_length(p_word) > 4 and right(p_word, 1) = 's' and position(left(p_word, -1) in p_words) > 0)
    or (char_length(p_word) > 5 and right(p_word, 2) = 'es' and position(left(p_word, -2) in p_words) > 0);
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
      and (p_filter->>'q' is null or not exists (select 1 from regexp_split_to_table(public.social_plain(p_filter->>'q'), '\s+') word where word <> '' and not public.shop_word(p.words, word))))
  select coalesce(jsonb_agg(public.shop_card(p_user, page.p) order by page.place), '[]'::jsonb) from (
    select p, row_number() over (order by (public.shop_stock((p).options) > 0) desc,
      case when p_filter->>'sort' = 'cheap' then (p).price end, case when p_filter->>'sort' = 'dear' then -(p).price end,
      case when p_filter->>'sort' = 'new' then extract(epoch from (p).created_at) end desc,
      -- Lo recomendado mezcla ventas, guardados y novedad, y no deja que una sola tienda llene la pantalla.
      ln(1 + (p).sold * 3 + liked * 2) - extract(epoch from now() - (p).created_at) / 1209600 - turn * .35 desc, (p).id) as place
    from found order by place offset p_offset limit 24) page;
$$;

-- Lo que se sugiere mientras se escribe: títulos y tiendas.
create or replace function public.shop_suggest(p_user uuid, p_query text) returns jsonb
language sql stable security definer set search_path = public as $$
  with asked as (select btrim(public.social_plain(p_query)) as q),
  open as materialized (select p.title, p.sold, p.seller, public.social_plain(p.title) as plain, p.words from public.shop_products p
    where p.deleted_at is null and p.hidden_at is null and not p.paused and p.seller <> p_user and public.shop_visible(p_user, p))
  select jsonb_build_object(
    'titles', (select coalesce(jsonb_agg(title order by first desc, sold desc, title), '[]'::jsonb) from (
      select min(title) as title, bool_or(starts_with(plain, q)) as first, sum(sold) as sold from open, asked
      where not exists (select 1 from regexp_split_to_table(q, '\s+') word where word <> '' and not public.shop_word(plain, word)) group by plain order by first desc, sold desc, title limit 6) x),
    'stores', (select coalesce(jsonb_agg(public.shop_store_json(p_user, s.user_id) order by s.name), '[]'::jsonb) from (
      select s.user_id, s.name from public.shop_stores s, asked where (starts_with(public.social_plain(s.name), q) or strpos(public.social_plain(s.name), ' ' || q) > 0) and s.user_id in (select seller from open) order by s.name limit 3) s));
$$;

create or replace function public.shop_home(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with open as materialized (
    select p, public.shop_stock(p.options) as stock, row_number() over (partition by p.seller order by p.sold desc, p.created_at desc) as turn from public.shop_products p
    where p.deleted_at is null and p.hidden_at is null and not p.paused and p.seller <> p_user and public.shop_visible(p_user, p)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = p.id)),
  ranked as (select p, row_number() over (partition by (p).category order by (p).sold desc, (p).created_at desc) as place, count(*) over (partition by (p).category) as total from open where stock > 0)
  select jsonb_build_object(
    'offers', (select coalesce(jsonb_agg(public.shop_card(p_user, x.p) order by x.off desc), '[]'::jsonb) from (select p, 1 - (p).price::numeric / (p).before_price as off from open where stock > 0 and (p).before_price is not null order by off desc limit 12) x),
    'best', (select coalesce(jsonb_agg(public.shop_card(p_user, x.p) order by x.sold desc), '[]'::jsonb) from (select p, (p).sold as sold from open where stock > 0 and (p).sold > 0 order by (p).sold desc, (p).id limit 10) x),
    'fresh', (select coalesce(jsonb_agg(public.shop_card(p_user, x.p) order by x.at desc), '[]'::jsonb) from (select p, (p).created_at as at from open where stock > 0 and (p).created_at > now() - interval '30 days' order by at desc limit 10) x),
    -- Una vitrina por categoría cuando de verdad hay qué enseñar.
    'shelves', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'products', products) order by total desc, category), '[]'::jsonb) from (
      select (p).category as category, max(total) as total, jsonb_agg(public.shop_card(p_user, p) order by place) as products from ranked where place <= 4 and total >= 4 group by 1 order by 2 desc limit 4) x),
    'stores', (select coalesce(jsonb_agg(public.shop_store_json(p_user, x.seller) || jsonb_build_object('photos', x.photos) order by x.score desc), '[]'::jsonb) from (
      select (p).seller as seller, array_agg((p).photos[1] order by turn) filter (where turn <= 3) as photos, count(*) + sum((p).sold) * 3 as score from open group by (p).seller order by score desc limit 10) x),
    'categories', (select coalesce(jsonb_object_agg(category, total), '{}'::jsonb) from (select (p).category as category, count(*) as total from open group by 1) x));
$$;

do $$ declare f text; begin
  foreach f in array array['social_tags_in(text)', 'social_post_index()', 'social_post_tag()', 'social_findable(uuid, public.social_posts)', 'social_heat(public.social_posts)', 'social_words(text)', 'social_find(uuid, text, text, text, boolean, integer)', 'social_tag_list(uuid, text)', 'social_tag(uuid, text)', 'social_explore(uuid, uuid[])', 'shop_word(text, text)', 'shop_find(uuid, jsonb, integer)', 'shop_suggest(uuid, text)', 'shop_home(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- Cuatro en línea: un juego más en las listas permitidas.
do $$
declare v_table text; v_name text;
begin
  foreach v_table in array array['game_solos', 'game_matches'] loop
    for v_name in select conname from pg_constraint where conrelid = ('public.' || v_table)::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%checkers%' loop
      execute format('alter table public.%I drop constraint %I', v_table, v_name);
    end loop;
  end loop;
  alter table public.game_solos add constraint game_solos_game_check check (game in ('chess', 'checkers', 'stars', 'line', 'domino', 'cards', 'sudoku', 'crossword'));
  alter table public.game_matches add constraint game_matches_game_check check (game in ('chess', 'checkers', 'stars', 'line', 'domino', 'cards'));
end $$;
