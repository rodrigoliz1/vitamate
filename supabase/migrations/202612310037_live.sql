-- Transmisiones en vivo: quién transmite, quién ve, qué se comenta y qué producto está en pantalla.
-- La imagen y el sonido no pasan por aquí ni se graban.

create table if not exists public.live_rooms (
  id uuid primary key,
  host uuid not null references public.profiles(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 80),
  audience text not null check (audience in ('everyone', 'followers', 'friends', 'close')),
  -- Directo: del teléfono de quien transmite a cada persona. Red: pasa por un servidor de medios.
  route text not null default 'direct' check (route in ('direct', 'network')),
  media jsonb,
  started_at timestamptz not null default now(),
  beat_at timestamptz not null default now(),
  ended_at timestamptz,
  hidden_at timestamptz,
  hearts bigint not null default 0,
  peak integer not null default 0,
  pinned uuid references public.shop_products(id) on delete set null
);
create unique index if not exists live_rooms_one on public.live_rooms (host) where ended_at is null;
create index if not exists live_rooms_open on public.live_rooms (started_at desc) where ended_at is null;

create table if not exists public.live_viewers (
  room uuid not null references public.live_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  seen_at timestamptz,
  removed boolean not null default false,
  media text,
  primary key (room, user_id)
);
create table if not exists public.live_comments (
  n bigint generated always as identity primary key,
  id uuid not null unique,
  room uuid not null references public.live_rooms(id) on delete cascade,
  author uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'join')),
  body text not null default '' check (char_length(body) <= 200),
  hidden_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists live_comments_room on public.live_comments (room, n);
create table if not exists public.live_products (
  room uuid not null references public.live_rooms(id) on delete cascade,
  product uuid not null references public.shop_products(id) on delete cascade,
  place integer not null,
  opened integer not null default 0,
  primary key (room, product)
);
create table if not exists public.live_signals (
  n bigint generated always as identity primary key,
  room uuid not null references public.live_rooms(id) on delete cascade,
  sender uuid not null references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists live_signals_to on public.live_signals (room, recipient, n);

-- Sigue al aire mientras el teléfono de quien transmite dé señales de vida.
create or replace function public.live_on(p_room public.live_rooms) returns boolean
language sql stable set search_path = public as $$ select p_room.ended_at is null and p_room.hidden_at is null and p_room.beat_at > now() - interval '45 seconds'; $$;

create or replace function public.live_room_for(p_user uuid, p_id uuid) returns public.live_rooms
language plpgsql stable security definer set search_path = public as $$
declare v_room public.live_rooms;
begin
  select * into v_room from public.live_rooms where id = p_id;
  if v_room.id is null or not public.social_can_see(p_user, v_room.host, v_room.audience) or exists (select 1 from public.live_viewers where room = p_id and user_id = p_user and removed) then raise exception 'LIVE_NOT_FOUND'; end if;
  return v_room;
end $$;

create or replace function public.live_count(p_room uuid) returns integer
language sql stable security definer set search_path = public as $$ select count(*)::integer from public.live_viewers where room = p_room and seen_at > now() - interval '15 seconds' and not removed; $$;

create or replace function public.live_card(p_user uuid, p_room public.live_rooms) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_room.id, 'host', public.social_person(p_room.host), 'title', p_room.title, 'audience', p_room.audience, 'startedAt', p_room.started_at, 'mine', p_room.host = p_user, 'route', p_room.route,
    'on', public.live_on(p_room), 'feed', md5(p_room.media->>'session'), 'viewers', public.live_count(p_room.id), 'hearts', p_room.hearts, 'products', (select count(*) from public.live_products where room = p_room.id),
    'pinned', (select public.shop_card(p_user, p) from public.shop_products p where p.id = p_room.pinned and public.shop_visible(p_user, p)));
$$;

create or replace function public.live_set_products(p_user uuid, p_id uuid, p_products uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.live_rooms where id = p_id and host = p_user and ended_at is null) then raise exception 'LIVE_NOT_FOUND'; end if;
  if coalesce(array_length(p_products, 1), 0) > 30 then raise exception 'LIVE_PRODUCTS'; end if;
  -- Sólo se muestra lo propio, con registro de vendedor y a la venta.
  if exists (select 1 from unnest(p_products) x where not exists (select 1 from public.shop_products p join public.shop_sellers s on s.user_id = p.seller where p.id = x and p.seller = p_user and p.deleted_at is null and p.hidden_at is null and not p.paused)) then raise exception 'LIVE_PRODUCTS'; end if;
  delete from public.live_products where room = p_id and not product = any(p_products);
  insert into public.live_products (room, product, place) select p_id, x.id, x.place from unnest(p_products) with ordinality x(id, place) on conflict (room, product) do update set place = excluded.place;
  update public.live_rooms set pinned = null where id = p_id and pinned is not null and not pinned = any(p_products);
end $$;

create or replace function public.live_end(p_user uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_room public.live_rooms; v_end timestamptz;
begin
  select * into v_room from public.live_rooms where id = p_id and host = p_user for update;
  if v_room.id is null then raise exception 'LIVE_NOT_FOUND'; end if;
  -- Si se cortó sola, terminó con la última señal de vida.
  v_end := coalesce(v_room.ended_at, case when v_room.beat_at < now() - interval '45 seconds' then v_room.beat_at else now() end);
  update public.live_rooms set ended_at = v_end, pinned = null, media = null where id = p_id;
  delete from public.live_signals where room = p_id;
  delete from public.social_notices where entity = p_id and kind = 'live' and read_at is null;
  return jsonb_build_object('seconds', greatest(0, floor(extract(epoch from v_end - v_room.started_at))), 'people', (select count(*) from public.live_viewers where room = p_id), 'peak', v_room.peak, 'hearts', v_room.hearts,
    'comments', (select count(*) from public.live_comments where room = p_id and kind = 'text' and hidden_at is null), 'opened', (select coalesce(sum(opened), 0) from public.live_products where room = p_id));
end $$;

create or replace function public.live_start(p_user uuid, p_id uuid, p_title text, p_audience text, p_route text, p_products uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_room public.live_rooms; v_old uuid; v_person uuid;
begin
  perform public.social_require_profile(p_user);
  if not public.social_adult(p_user) then raise exception 'LIVE_ADULT'; end if;
  select * into v_room from public.live_rooms where id = p_id;
  if v_room.id is not null then
    if v_room.host <> p_user then raise exception 'LIVE_NOT_FOUND'; end if;
    return public.live_card(p_user, v_room);
  end if;
  if (select count(*) from public.live_rooms where host = p_user and started_at > now() - interval '24 hours') >= 20 then raise exception 'LIVE_LIMIT'; end if;
  for v_old in select id from public.live_rooms where host = p_user and ended_at is null loop perform public.live_end(p_user, v_old); end loop;
  -- Lo de hace un mes ya no hace falta.
  delete from public.live_rooms where host = p_user and ended_at < now() - interval '30 days' and not exists (select 1 from public.social_reports r where r.content_id = live_rooms.id and r.closed_at is null);
  insert into public.live_rooms (id, host, title, audience, route) values (p_id, p_user, trim(p_title), p_audience, p_route) returning * into v_room;
  perform public.live_set_products(p_user, p_id, coalesce(p_products, '{}'));
  for v_person in
    select person from (select follower as person from public.social_follows where followee = p_user union select case when requester = p_user then addressee else requester end from public.social_friendships where status = 'accepted' and p_user in (requester, addressee)) x
    where public.social_can_see(person, p_user, p_audience) limit 1000
  loop perform public.social_notify(v_person, p_user, 'live', p_id, trim(p_title)); end loop;
  return public.live_card(p_user, v_room);
end $$;

/* Lo que está al aire y puede ver. */
create or replace function public.live_now(p_user uuid, p_shop boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  with seen as (
    select r, (exists (select 1 from public.social_follows where follower = p_user and followee = r.host) or public.social_are_friends(p_user, r.host)) as near from public.live_rooms r
    where r.ended_at is null and public.live_on(r) and public.social_can_see(p_user, r.host, r.audience)
      and not exists (select 1 from public.live_viewers v where v.room = r.id and v.user_id = p_user and v.removed)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = r.id)
      and (not p_shop or exists (select 1 from public.live_products l where l.room = r.id))
    order by 2 desc, r.started_at desc limit 30)
  select coalesce(jsonb_agg(public.live_card(p_user, r) || jsonb_build_object('near', near, 'cover', (select p.photos[1] from public.live_products l join public.shop_products p on p.id = l.product where l.room = (r).id order by (l.product = (r).pinned) desc nulls last, l.place limit 1)) order by near desc, (r).started_at desc), '[]'::jsonb) from seen;
$$;

/* Entrar no hace fila: si ya no cabe nadie más en una transmisión directa, se dice. */
create or replace function public.live_join(p_user uuid, p_id uuid, p_limit integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_room public.live_rooms; v_new boolean;
begin
  perform public.social_require_profile(p_user);
  v_room := public.live_room_for(p_user, p_id);
  if v_room.host = p_user or not public.live_on(v_room) then raise exception 'LIVE_OVER'; end if;
  perform 1 from public.live_rooms where id = p_id for update;
  if v_room.route = 'direct' and (select count(*) from public.live_viewers where room = p_id and user_id <> p_user and not removed and seen_at > now() - interval '15 seconds') >= p_limit then raise exception 'LIVE_FULL'; end if;
  v_new := not exists (select 1 from public.live_viewers where room = p_id and user_id = p_user);
  insert into public.live_viewers (room, user_id, seen_at) values (p_id, p_user, now()) on conflict (room, user_id) do update set seen_at = now(), media = null;
  delete from public.live_signals where room = p_id and p_user in (sender, recipient);
  update public.live_rooms set peak = greatest(peak, public.live_count(p_id)) where id = p_id returning * into v_room;
  if v_new then insert into public.live_comments (id, room, author, kind) values (gen_random_uuid(), p_id, p_user, 'join'); end if;
  if v_room.route = 'direct' then insert into public.live_signals (room, sender, recipient, data) values (p_id, p_user, v_room.host, '{"join": true}'); perform public.social_signal(v_room.host, 'live', '{}'::jsonb); end if;
  update public.social_notices set read_at = now() where user_id = p_user and entity = p_id and kind = 'live' and read_at is null;
  -- Los comentarios anteriores no se pierden: se ven los últimos.
  return public.live_card(p_user, v_room) || jsonb_build_object('from', coalesce((select min(n) - 1 from (select n from public.live_comments where room = p_id and hidden_at is null order by n desc limit 15) x), 0));
end $$;

/* Cómo va: sirve de señal de vida y trae lo nuevo. */
create or replace function public.live_state(p_user uuid, p_id uuid, p_comments bigint, p_signals bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_room public.live_rooms;
begin
  v_room := public.live_room_for(p_user, p_id);
  if v_room.host = p_user then
    if v_room.ended_at is null then update public.live_rooms set beat_at = now(), peak = greatest(peak, public.live_count(p_id)) where id = p_id returning * into v_room; end if;
  else update public.live_viewers set seen_at = now() where room = p_id and user_id = p_user and not removed; end if;
  delete from public.live_signals where room = p_id and recipient = p_user and n <= p_signals;
  return public.live_card(p_user, v_room) || jsonb_build_object(
    'comments', coalesce((select jsonb_agg(jsonb_build_object('n', c.n, 'id', c.id, 'kind', c.kind, 'body', c.body, 'person', public.social_person(c.author), 'mine', c.author = p_user, 'host', c.author = v_room.host) order by c.n)
      from (select * from public.live_comments where room = p_id and n > p_comments and hidden_at is null and not public.social_blocked(p_user, author) order by n limit 60) c), '[]'::jsonb),
    'gone', coalesce((select jsonb_agg(id) from public.live_comments where room = p_id and hidden_at > now() - interval '30 seconds'), '[]'::jsonb),
    'signals', coalesce((select jsonb_agg(jsonb_build_object('n', s.n, 'from', s.sender, 'data', s.data) order by s.n) from (select * from public.live_signals where room = p_id and recipient = p_user and n > p_signals order by n limit 60) s), '[]'::jsonb));
end $$;

create or replace function public.live_send(p_user uuid, p_id uuid, p_to uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_room public.live_rooms; v_to uuid;
begin
  v_room := public.live_room_for(p_user, p_id);
  if v_room.ended_at is not null then raise exception 'LIVE_OVER'; end if;
  -- Quien ve sólo le habla a quien transmite, y quien transmite sólo a quien está viendo.
  v_to := case when v_room.host = p_user then p_to else v_room.host end;
  if v_to is null or (v_room.host = p_user and not exists (select 1 from public.live_viewers where room = p_id and user_id = v_to and not removed)) then return; end if;
  if (select count(*) from public.live_signals where room = p_id and sender = p_user) > 4000 then raise exception 'LIVE_LIMIT'; end if;
  insert into public.live_signals (room, sender, recipient, data) select p_id, p_user, v_to, x.item from jsonb_array_elements(p_data) with ordinality x(item, place) order by place;
  perform public.social_signal(v_to, 'live', '{}'::jsonb);
end $$;

create or replace function public.live_comment(p_user uuid, p_id uuid, p_comment uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare v_room public.live_rooms;
begin
  perform public.social_require_profile(p_user);
  v_room := public.live_room_for(p_user, p_id);
  if not public.live_on(v_room) then raise exception 'LIVE_OVER'; end if;
  if v_room.host <> p_user and not exists (select 1 from public.live_viewers where room = p_id and user_id = p_user) then raise exception 'LIVE_NOT_FOUND'; end if;
  if (select count(*) from public.live_comments where room = p_id and author = p_user and created_at > now() - interval '30 seconds') >= 12 then raise exception 'LIVE_SLOW'; end if;
  insert into public.live_comments (id, room, author, body) values (p_comment, p_id, p_user, p_body) on conflict (id) do nothing;
end $$;
create or replace function public.live_hide_comment(p_user uuid, p_id uuid, p_comment uuid) returns void
language sql security definer set search_path = public as $$
  update public.live_comments c set hidden_at = coalesce(c.hidden_at, now()) from public.live_rooms r where r.id = p_id and c.room = r.id and c.id = p_comment and p_user in (c.author, r.host);
$$;
create or replace function public.live_heart(p_user uuid, p_id uuid, p_count integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.live_viewers where room = p_id and user_id = p_user and not removed and seen_at > now() - interval '60 seconds') then update public.live_rooms set hearts = hearts + least(greatest(p_count, 0), 40) where id = p_id and ended_at is null; end if;
end $$;
create or replace function public.live_pin(p_user uuid, p_id uuid, p_product uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_product is not null and not exists (select 1 from public.live_products where room = p_id and product = p_product) then raise exception 'LIVE_PRODUCTS'; end if;
  update public.live_rooms set pinned = p_product where id = p_id and host = p_user and ended_at is null;
  if not found then raise exception 'LIVE_NOT_FOUND'; end if;
end $$;
create or replace function public.live_shelf(p_user uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.live_room_for(p_user, p_id);
  return coalesce((select jsonb_agg(public.shop_card(p_user, p) order by l.place) from public.live_products l join public.shop_products p on p.id = l.product where l.room = p_id and public.shop_visible(p_user, p)), '[]'::jsonb);
end $$;
create or replace function public.live_open_product(p_user uuid, p_id uuid, p_product uuid) returns void
language sql security definer set search_path = public as $$
  update public.live_products set opened = opened + 1 where room = p_id and product = p_product and exists (select 1 from public.live_viewers where room = p_id and user_id = p_user and not removed);
$$;
create or replace function public.live_people(p_user uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.live_rooms where id = p_id and host = p_user) then raise exception 'LIVE_NOT_FOUND'; end if;
  return coalesce((select jsonb_agg(public.social_person(user_id) order by joined_at) from (select user_id, joined_at from public.live_viewers where room = p_id and not removed and seen_at > now() - interval '15 seconds' order by joined_at limit 200) v), '[]'::jsonb);
end $$;
create or replace function public.live_remove(p_user uuid, p_id uuid, p_person uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_media text;
begin
  if not exists (select 1 from public.live_rooms where id = p_id and host = p_user) or p_person = p_user then raise exception 'LIVE_NOT_FOUND'; end if;
  insert into public.live_viewers (room, user_id, removed) values (p_id, p_person, true) on conflict (room, user_id) do update set removed = true returning media into v_media;
  update public.live_comments set hidden_at = coalesce(hidden_at, now()) where room = p_id and author = p_person;
  delete from public.live_signals where room = p_id and p_person in (sender, recipient);
  return v_media;
end $$;
create or replace function public.live_leave(p_user uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_host uuid;
begin
  update public.live_viewers set seen_at = null where room = p_id and user_id = p_user and seen_at is not null;
  if not found then return; end if;
  select host into v_host from public.live_rooms where id = p_id and ended_at is null and route = 'direct';
  if v_host is not null then insert into public.live_signals (room, sender, recipient, data) values (p_id, p_user, v_host, '{"bye": true}'); end if;
end $$;

/* El servidor de medios: qué publica quien transmite y con qué sesión mira cada persona. */
create or replace function public.live_media(p_user uuid, p_id uuid, p_media jsonb default null, p_session text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_room public.live_rooms;
begin
  v_room := public.live_room_for(p_user, p_id);
  if v_room.ended_at is not null or v_room.hidden_at is not null or v_room.route <> 'network' then raise exception 'LIVE_OVER'; end if;
  if v_room.host = p_user then
    if p_media is not null then update public.live_rooms set media = p_media where id = p_id returning * into v_room; end if;
  else
    if p_session is not null then update public.live_viewers set media = p_session where room = p_id and user_id = p_user and not removed; end if;
    if not exists (select 1 from public.live_viewers where room = p_id and user_id = p_user and not removed) then raise exception 'LIVE_NOT_FOUND'; end if;
  end if;
  return jsonb_build_object('host', v_room.host = p_user, 'media', v_room.media, 'session', (select media from public.live_viewers where room = p_id and user_id = p_user));
end $$;

-- ---------- Moderación: se suma «live» a lo que ya se podía reportar ----------

create or replace function public.social_report(p_user uuid, p_type text, p_id uuid, p_reason text, p_evidence jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_text text; v_evidence jsonb;
begin
  if not exists (select 1 from public.social_profiles where user_id = p_user) then raise exception 'USERNAME_REQUIRED'; end if;
  if p_type = 'post' then select author, body into v_author, v_text from public.social_posts where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'comment' then select c.author, c.body into v_author, v_text from public.social_comments c join public.social_posts p on p.id = c.post_id where c.id = p_id and public.social_can_see(p_user, p.author, p.audience);
  elsif p_type = 'story' then select author, body into v_author, v_text from public.social_stories where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'moment' then select author, body into v_author, v_text from public.social_moments where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'message' then
    -- Sólo se conoce lo que quien reporta decidió mandar de ese mensaje.
    select sender, body into v_author, v_text from public.social_messages m where id = p_id and event is null and (recipient = p_user or exists (select 1 from public.social_group_members g where g.group_id = m.group_id and g.user_id = p_user and m.created_at >= g.joined_at));
    v_evidence := p_evidence; v_text := coalesce(nullif(p_evidence->>'text', ''), v_text);
  elsif p_type = 'person' then select user_id, about into v_author, v_text from public.social_meet where user_id = p_id and active and hidden_at is null;
  elsif p_type = 'live' then select host, title into v_author, v_text from public.live_rooms where id = p_id and public.social_can_see(p_user, host, audience);
  end if;
  if v_author is null or v_author = p_user then raise exception 'POST_NOT_FOUND'; end if;
  if not exists (select 1 from public.social_reports where reporter = p_user and content_id = p_id) then
    insert into public.social_reports (reporter, reported, reported_username, reason, content_type, content_id, excerpt, evidence)
    values (p_user, v_author, (select username from public.social_profiles where user_id = v_author), p_reason, p_type, p_id, left(v_text, case when p_type = 'message' then 2000 else 300 end), v_evidence);
  end if;
  insert into public.social_hidden (user_id, content_id) values (p_user, p_id) on conflict do nothing;
  -- Tres personas distintas lo sacan de la vista mientras se revisa.
  if (select count(distinct reporter) from public.social_reports where content_id = p_id and closed_at is null) >= 3 then
    update public.social_posts set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.social_comments set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.social_moments set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.social_stories set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.live_rooms set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    if p_type = 'person' then update public.social_meet set hidden_at = coalesce(hidden_at, now()) where user_id = p_id; end if;
  end if;
end $$;

create or replace function public.social_staff_content(p_type text, p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case p_type
    when 'post' then (select jsonb_build_object('body', body, 'photos', to_jsonb(photos), 'video', video, 'hidden', hidden_at is not null) from public.social_posts where id = p_id)
    when 'comment' then (select jsonb_build_object('body', body, 'hidden', hidden_at is not null) from public.social_comments where id = p_id)
    when 'story' then (select jsonb_build_object('body', body, 'photos', to_jsonb(array_remove(array[photo, media->>'overlay'], null)), 'video', media->>'video', 'hidden', hidden_at is not null) from public.social_stories where id = p_id)
    when 'moment' then (select jsonb_build_object('body', body, 'photos', to_jsonb(array_remove(array[photo, front], null)), 'hidden', hidden_at is not null) from public.social_moments where id = p_id)
    when 'person' then (select jsonb_build_object('body', about, 'hidden', hidden_at is not null) from public.social_meet where user_id = p_id)
    when 'product' then (select jsonb_build_object('body', title || E'\n' || body, 'photos', to_jsonb(photos), 'hidden', hidden_at is not null) from public.shop_products where id = p_id and deleted_at is null)
    when 'question' then (select jsonb_build_object('body', body, 'hidden', hidden_at is not null) from public.shop_questions where id = p_id)
    when 'ad' then (select jsonb_build_object('body', headline || E'\n' || body, 'hidden', hidden_at is not null) from public.ad_campaigns where id = p_id and deleted_at is null)
    when 'live' then (select jsonb_build_object('body', title || E'\n' || coalesce((select string_agg('@' || a.username || ': ' || c.body, E'\n' order by c.n) from (select * from public.live_comments where room = p_id and kind = 'text' order by n desc limit 20) c join public.social_profiles a on a.user_id = c.author), ''), 'hidden', hidden_at is not null) from public.live_rooms where id = p_id) end;
$$;

create or replace function public.social_staff_close(p_user uuid, p_type text, p_id uuid, p_remove boolean) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_files text[] := '{}'; v_author uuid;
begin
  if not public.social_is_staff(p_user) then raise exception 'STAFF_ONLY'; end if;
  select reported into v_author from public.social_reports where coalesce(content_id, reported) = p_id limit 1;
  if p_remove then
    if p_type = 'post' then select author into v_author from public.social_posts where id = p_id; if found then v_files := public.social_delete_post(v_author, p_id); end if;
    elsif p_type = 'story' then select author into v_author from public.social_stories where id = p_id; if found then v_files := public.social_delete_story(v_author, p_id); end if;
    elsif p_type = 'moment' then select author into v_author from public.social_moments where id = p_id; if found then v_files := public.social_delete_moment(v_author, p_id); end if;
    elsif p_type = 'comment' then delete from public.social_comments where id = p_id;
    elsif p_type = 'message' then select sender into v_author from public.social_messages where id = p_id and deleted_at is null; if found then v_files := public.social_delete_message(v_author, p_id); end if;
    elsif p_type = 'person' then update public.social_meet set hidden_at = coalesce(hidden_at, now()) where user_id = p_id;
    elsif p_type = 'product' then update public.shop_products set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'question' then update public.shop_questions set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'live' then update public.live_rooms set hidden_at = coalesce(hidden_at, now()), ended_at = coalesce(ended_at, now()) where id = p_id;
    elsif p_type = 'ad' then update public.ad_campaigns set hidden_at = coalesce(hidden_at, now()) where id = p_id; end if;
  else
    update public.social_posts set hidden_at = null where id = p_id; update public.social_comments set hidden_at = null where id = p_id;
    update public.social_stories set hidden_at = null where id = p_id; update public.social_moments set hidden_at = null where id = p_id;
    update public.live_rooms set hidden_at = null where id = p_id;
    update public.shop_products set hidden_at = null where id = p_id; update public.shop_questions set hidden_at = null where id = p_id; update public.ad_campaigns set hidden_at = null where id = p_id;
    if p_type = 'person' then update public.social_meet set hidden_at = null where user_id = p_id; end if;
  end if;
  -- Las copias de un chat se borran en cuanto se decide.
  select v_files || coalesce(array_agg(file), '{}') into v_files from public.social_reports r, jsonb_array_elements_text(coalesce(r.evidence->'photos', '[]'::jsonb)) file where coalesce(r.content_id, r.reported) = p_id;
  update public.social_reports set closed_at = now(), outcome = case when p_remove then 'removed' else 'kept' end, evidence = null, excerpt = case when content_type = 'message' then null else excerpt end where coalesce(content_id, reported) = p_id and closed_at is null;
  insert into public.social_staff_log (staff, action, content_type, content_id, person) values (p_user, case when p_remove then 'remove' else 'keep' end, p_type, p_id, v_author);
  return v_files;
end $$;

-- Quien está en suspensión tampoco sigue al aire.
create or replace function public.live_cut_suspended() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.live_rooms set ended_at = coalesce(ended_at, now()) where host = new.user_id and ended_at is null;
  return null;
end $$;
drop trigger if exists live_cut_suspended on public.social_suspensions;
create trigger live_cut_suspended after insert or update on public.social_suspensions for each row execute function public.live_cut_suspended();

do $$
declare v_table text; v_function regprocedure;
begin
  foreach v_table in array array['live_rooms', 'live_viewers', 'live_comments', 'live_products', 'live_signals'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from anon, authenticated', v_table);
    execute format('grant select, insert, update, delete on public.%I to service_role', v_table);
  end loop;
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'live\_%' or proname in ('social_report', 'social_staff_content', 'social_staff_close')) loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
