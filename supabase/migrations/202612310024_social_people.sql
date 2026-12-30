-- Mejores amigos, cuentas verificadas, votar en tu propia encuesta, video en
-- publicaciones, buscador de personas y la cuenta oficial con historia diaria.
-- Sólo agrega: no quita columnas ni cambia lo que ya está guardado.

-- ---------- Tablas ----------

create table if not exists public.social_close_friends (
  owner uuid not null references public.social_profiles(user_id) on delete cascade,
  person uuid not null references public.social_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner, person),
  check (owner <> person)
);
create index if not exists social_close_friends_person_idx on public.social_close_friends (person);

-- 'friends' se conserva para lo ya publicado y para versiones anteriores de la app.
alter table public.social_posts drop constraint if exists social_posts_audience_check;
alter table public.social_posts add constraint social_posts_audience_check check (audience in ('followers', 'friends', 'close'));
alter table public.social_stories drop constraint if exists social_stories_audience_check;
alter table public.social_stories add constraint social_stories_audience_check check (audience in ('followers', 'friends', 'close'));

alter table public.social_profiles add column if not exists verified_at timestamptz;
alter table public.social_profiles add column if not exists official boolean not null default false;
alter table public.social_profiles add column if not exists searchable boolean not null default true;
create unique index if not exists social_profiles_official_idx on public.social_profiles (official) where official;

create table if not exists public.social_verification_requests (
  user_id uuid primary key references public.social_profiles(user_id) on delete cascade,
  reason text not null check (char_length(reason) between 20 and 500),
  link text check (char_length(link) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

-- La portada va en `photos`: una versión anterior muestra esa imagen fija.
alter table public.social_posts add column if not exists video text;
alter table public.social_posts add column if not exists video_seconds real check (video_seconds between 0.3 and 61);

create table if not exists public.social_official_content (
  id integer primary key,
  kind text not null check (kind in ('story', 'post')),
  -- Día en que conviene (0 domingo a 6 sábado); vacío, cualquiera.
  weekday smallint check (weekday between 0 and 6),
  body text not null default '',
  payload jsonb not null,
  used_on date
);

do $$
declare v_table text;
begin
  foreach v_table in array array['social_close_friends', 'social_verification_requests', 'social_official_content'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from anon, authenticated', v_table);
    execute format('grant select, insert, update, delete on public.%I to service_role', v_table);
  end loop;
end $$;

-- ---------- Personas ----------

create or replace function public.social_person(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', s.user_id, 'username', s.username, 'name', coalesce(nullif(trim(p.preferred_name), ''), s.username), 'avatar', s.avatar_path)
    || case when s.verified_at is not null then '{"verified": true}'::jsonb else '{}'::jsonb end
    || case when s.official then '{"official": true}'::jsonb else '{}'::jsonb end
  from public.social_profiles s left join public.profiles p on p.id = s.user_id where s.user_id = p_user;
$$;

-- Mejores amigos: la lista es de quien publica y sólo vale mientras sigan siendo amigos.
create or replace function public.social_can_see(p_viewer uuid, p_author uuid, p_audience text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_viewer = p_author or (not public.social_blocked(p_viewer, p_author) and case
    when p_audience = 'close' then public.social_are_friends(p_viewer, p_author) and exists (select 1 from public.social_close_friends where owner = p_author and person = p_viewer)
    else public.social_are_friends(p_viewer, p_author)
      or (p_audience = 'followers' and (
        exists (select 1 from public.social_profiles where user_id = p_author and is_open)
        or exists (select 1 from public.social_follows where follower = p_viewer and followee = p_author))) end);
$$;

create or replace function public.social_close_list(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(person order by created_at), '[]'::jsonb) from public.social_close_friends c where owner = p_user and public.social_are_friends(p_user, c.person);
$$;

create or replace function public.social_set_close(p_user uuid, p_people uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  delete from public.social_close_friends where owner = p_user and not person = any(p_people);
  insert into public.social_close_friends (owner, person) select p_user, friend from unnest(p_people) friend where public.social_are_friends(p_user, friend) on conflict do nothing;
end $$;

-- Gente a la que sigo (o con quien tengo amistad) y que sigue a esa persona.
create or replace function public.social_common(p_user uuid, p_other uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with common as (
    select f.follower as person from public.social_follows f
    where f.followee = p_other and f.follower <> p_user
      and exists (select 1 from public.social_follows mine where mine.follower = p_user and mine.followee = f.follower)
      and not exists (select 1 from public.social_profiles where user_id = f.follower and official)
      and not public.social_blocked(p_user, f.follower) and not public.social_blocked(p_other, f.follower))
  select jsonb_build_object('mutual', (select count(*) from common), 'mutualNames',
    coalesce((select jsonb_agg(public.social_person(person)->>'username') from (select person from common order by person limit 2) few), '[]'::jsonb));
$$;

create or replace function public.social_result(p_user uuid, p_other uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.social_person(s.user_id) || public.social_common(p_user, s.user_id)
    || jsonb_build_object('relation', public.social_relation(p_user, s.user_id), 'isOpen', s.is_open,
      'following', exists (select 1 from public.social_follows where follower = p_user and followee = s.user_id))
  from public.social_profiles s where s.user_id = p_other;
$$;

create or replace function public.social_plain(p_text text) returns text
language sql immutable set search_path = public as $$
  select translate(lower(coalesce(p_text, '')), 'áéíóúüñàèìòùâêîôûäëïö', 'aeiouunaeiouaeiouaeio');
$$;

-- Por username o por nombre. Quien apagó «Aparecer en el buscador» sólo sale con su username exacto.
create or replace function public.social_search(p_user uuid, p_query text) returns jsonb
language sql stable security definer set search_path = public as $$
  with asked as (select public.social_plain(p_query) as q),
  found as (
    select s.user_id, s.username, s.username = q as exact, s.verified_at is not null as verified,
      exists (select 1 from public.social_follows where follower = p_user and followee = s.user_id) as known
    from asked, public.social_profiles s left join public.profiles p on p.id = s.user_id
    where s.user_id <> p_user and not public.social_blocked(p_user, s.user_id) and (s.username = q
      or ((s.searchable or public.social_are_friends(p_user, s.user_id)) and char_length(q) >= 2
        and (starts_with(s.username, q) or starts_with(public.social_plain(p.preferred_name), q) or strpos(public.social_plain(p.preferred_name), ' ' || q) > 0)))
    order by exact desc, known desc, verified desc, s.username limit 25)
  select coalesce(jsonb_agg(public.social_result(p_user, user_id) order by exact desc, known desc, verified desc, username), '[]'::jsonb) from found;
$$;

-- Perfiles que ya se habían visto, con sus datos de hoy y en el orden pedido.
create or replace function public.social_people(p_user uuid, p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.social_result(p_user, s.user_id) order by place), '[]'::jsonb)
  from unnest(p_ids) with ordinality as asked(id, place) join public.social_profiles s on s.user_id = asked.id
  where not public.social_blocked(p_user, s.user_id);
$$;

-- Primero gente en común; después cuentas verificadas y abiertas que aún no sigues.
create or replace function public.social_suggestions(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (select case when requester = p_user then addressee else requester end as friend from public.social_friendships where status = 'accepted' and p_user in (requester, addressee)),
  candidates as (
    select case when f.requester = m.friend then f.addressee else f.requester end as person, count(*) as mutual
    from mine m join public.social_friendships f on f.status = 'accepted' and m.friend in (f.requester, f.addressee) group by 1
    union all
    select user_id, 0 from public.social_profiles where verified_at is not null and is_open and searchable),
  best as (
    select person, max(mutual) as mutual from candidates
    where person <> p_user and public.social_relation(p_user, person) = 'none' and not public.social_blocked(p_user, person)
      and not exists (select 1 from public.social_follows where follower = p_user and followee = person)
    group by person order by 2 desc limit 12)
  select coalesce(jsonb_agg(public.social_result(p_user, person) order by mutual desc), '[]'::jsonb) from best;
$$;

create or replace function public.social_update_profile(p_user uuid, p_changes jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare v_old text;
begin
  perform public.social_require_profile(p_user);
  select avatar_path into v_old from public.social_profiles where user_id = p_user for update;
  update public.social_profiles set
    bio = case when p_changes ? 'bio' then coalesce(p_changes->>'bio', '') else bio end,
    avatar_path = case when p_changes ? 'avatar' then p_changes->>'avatar' else avatar_path end,
    is_open = case when p_changes ? 'isOpen' then (p_changes->>'isOpen')::boolean else is_open end,
    searchable = case when p_changes ? 'searchable' then (p_changes->>'searchable')::boolean else searchable end,
    quiet = case when p_changes ? 'quiet' then array(select jsonb_array_elements_text(p_changes->'quiet')) else quiet end,
    updated_at = now()
  where user_id = p_user;
  -- Devuelve la foto que dejó de usarse, para borrarla del almacén.
  return case when p_changes ? 'avatar' and v_old is distinct from p_changes->>'avatar' then v_old end;
end $$;

-- ---------- Verificación ----------

-- Pocas cuentas la cumplen y la app no la anuncia: perfil abierto y completo, 90 días de
-- antigüedad, 100 seguidores, 12 publicaciones, 12 días activos de los últimos 30 y sin
-- reportes de tres personas o más en 90 días.
create or replace function public.social_can_verify(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.social_profiles s join auth.users u on u.id = s.user_id
    where s.user_id = p_user and s.verified_at is null and s.is_open and s.avatar_path is not null and char_length(s.bio) >= 20
      and u.created_at < now() - interval '90 days')
    and (select count(*) from public.social_follows where followee = p_user) >= 100
    and (select count(*) from public.social_posts where author = p_user and hidden_at is null) >= 12
    and (select count(*) from public.social_days where user_id = p_user and active and day > current_date - 30) >= 12
    and (select count(distinct reporter) from public.social_reports where reported = p_user and created_at > now() - interval '90 days') < 3
    -- Tras un rechazo se espera medio año.
    and not exists (select 1 from public.social_verification_requests where user_id = p_user and (status = 'pending' or decided_at > now() - interval '180 days'));
$$;

create or replace function public.social_request_verification(p_user uuid, p_reason text, p_link text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.social_can_verify(p_user) then raise exception 'VERIFICATION_CLOSED'; end if;
  insert into public.social_verification_requests (user_id, reason, link) values (p_user, p_reason, p_link)
  on conflict (user_id) do update set reason = excluded.reason, link = excluded.link, status = 'pending', created_at = now(), decided_at = null;
end $$;

-- Lo decide el equipo desde la base: select social_verify('username', true).
create or replace function public.social_verify(p_username text, p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  update public.social_profiles set verified_at = case when p_on then coalesce(verified_at, now()) end, updated_at = now() where username = p_username returning user_id into v_user;
  update public.social_verification_requests set status = case when p_on then 'approved' else 'rejected' end, decided_at = now() where user_id = v_user;
  return v_user is not null;
end $$;

create or replace function public.social_profile(p_user uuid, p_other uuid, p_today date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_row public.social_profiles; v_visible boolean; v_friend boolean;
begin
  select * into v_row from public.social_profiles where user_id = p_other;
  if v_row.user_id is null or public.social_blocked(p_user, p_other) then raise exception 'FRIEND_NOT_FOUND'; end if;
  v_visible := public.social_can_see(p_user, p_other, 'followers');
  v_friend := p_user = p_other or public.social_are_friends(p_user, p_other);
  return public.social_person(p_other)
    || jsonb_build_object('bio', v_row.bio, 'isOpen', v_row.is_open, 'visible', v_visible,
      'relation', public.social_relation(p_user, p_other),
      'following', exists (select 1 from public.social_follows where follower = p_user and followee = p_other),
      'followsYou', exists (select 1 from public.social_follows where follower = p_other and followee = p_user),
      'followers', (select count(*) from public.social_follows where followee = p_other),
      'followed', (select count(*) from public.social_follows where follower = p_other),
      'posts', (select count(*) from public.social_posts p where author = p_other and hidden_at is null and (p_user = p_other or public.social_can_see(p_user, p_other, p.audience))),
      'memberSince', (select created_at from auth.users where id = p_other))
    || case when p_user = p_other then jsonb_build_object('quiet', v_row.quiet, 'searchable', v_row.searchable)
        || case when public.social_can_verify(p_user) then '{"canVerify": true}'::jsonb else '{}'::jsonb end
      else public.social_common(p_user, p_other) end
    || case when v_friend and v_row.sharing then public.social_activity(p_other, p_today) else '{}'::jsonb end;
end $$;

-- ---------- Publicaciones con video ----------

create or replace function public.social_post_json(p_user uuid, p_post uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'author', public.social_person(p.author), 'body', p.body, 'photos', to_jsonb(p.photos), 'card', p.card, 'audience', p.audience, 'createdAt', p.created_at,
    'ratio', p.ratio, 'edited', p.edited_at is not null,
    'likes', (select count(*) from public.social_post_likes l where l.post_id = p.id),
    'liked', exists (select 1 from public.social_post_likes l where l.post_id = p.id and l.user_id = p_user),
    'saved', exists (select 1 from public.social_saves s where s.post_id = p.id and s.user_id = p_user),
    'comments', (select count(*) from public.social_visible_comments(p_user, p.id)))
    || case when p.video is not null then jsonb_build_object('video', p.video, 'videoSeconds', p.video_seconds) else '{}'::jsonb end
  from public.social_posts p where p.id = p_post;
$$;

create or replace function public.social_create_post(p_user uuid, p_post jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_person uuid;
begin
  perform public.social_require_profile(p_user);
  if (select count(*) from public.social_posts where author = p_user and created_at > now() - interval '1 day') >= 30 then raise exception 'POST_LIMIT'; end if;
  insert into public.social_posts (author, body, photos, card, audience, ratio, video, video_seconds)
  values (p_user, coalesce(p_post->>'body', ''), array(select jsonb_array_elements_text(coalesce(p_post->'photos', '[]'::jsonb))), nullif(p_post->'card', 'null'::jsonb), p_post->>'audience', (p_post->>'ratio')::real, p_post->>'video', (p_post->>'videoSeconds')::real)
  returning id into v_id;
  for v_person in select public.social_mentioned(p_user, p_post->>'body', p_user, p_post->>'audience') loop
    perform public.social_notify(v_person, p_user, 'mention', v_id, p_post->>'body');
  end loop;
  return public.social_post_json(p_user, v_id);
end $$;

create or replace function public.social_delete_post(p_user uuid, p_post uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_files text[];
begin
  delete from public.social_posts where id = p_post and author = p_user returning array_remove(photos || video, null) into v_files;
  if v_files is null then raise exception 'POST_NOT_FOUND'; end if;
  delete from public.social_notices where entity = p_post and kind in ('like', 'comment', 'reply', 'comment_like', 'mention');
  return v_files;
end $$;

create or replace function public.social_unused_files(p_user uuid, p_files text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(file), '{}') from unnest(p_files) file
  where file like p_user::text || '/%'
    and not exists (select 1 from public.social_profiles where user_id = p_user and avatar_path = file)
    and not exists (select 1 from public.social_posts where author = p_user and (file = any(photos) or file = video))
    and not exists (select 1 from public.social_messages where sender = p_user and photo = file)
    and not exists (select 1 from public.social_stories where author = p_user and file = any(public.social_story_files(photo, media)));
$$;

-- ---------- Encuestas ----------

-- Quien publica también vota en su encuesta; sus propias preguntas no se contestan.
create or replace function public.social_answer_story(p_user uuid, p_story uuid, p_sticker integer, p_choice integer, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_sticker jsonb; v_known boolean;
begin
  perform public.social_require_profile(p_user);
  select author, media->'stickers'->p_sticker into v_author, v_sticker from public.social_stories
  where id = p_story and expires_at > now() and hidden_at is null and public.social_can_see(p_user, author, audience);
  if v_author is null or v_sticker is null or (v_author = p_user and v_sticker->>'type' <> 'poll') then raise exception 'STORY_NOT_FOUND'; end if;
  if v_sticker->>'type' = 'poll' then
    if p_choice is null or p_choice < 0 or p_choice >= jsonb_array_length(v_sticker->'options') then raise exception 'STORY_NOT_FOUND'; end if;
  elsif v_sticker->>'type' <> 'question' or coalesce(p_body, '') = '' then raise exception 'STORY_NOT_FOUND';
  end if;
  v_known := exists (select 1 from public.social_story_answers where story_id = p_story and viewer = p_user and sticker = p_sticker);
  insert into public.social_story_answers (story_id, viewer, sticker, choice, body)
  values (p_story, p_user, p_sticker, case when v_sticker->>'type' = 'poll' then p_choice end, case when v_sticker->>'type' = 'question' then p_body end)
  on conflict (story_id, viewer, sticker) do update set choice = excluded.choice, body = excluded.body, created_at = now();
  if v_author <> p_user then
    insert into public.social_story_views (story_id, viewer) values (p_story, p_user) on conflict do nothing;
    if not v_known then
      perform public.social_notify(v_author, p_user, 'story_answer', p_story, case when v_sticker->>'type' = 'poll' then v_sticker->'options'->>p_choice else p_body end);
    end if;
  end if;
  return public.social_story_results(p_user, p_story, v_author);
end $$;

-- ---------- Cuenta oficial ----------

-- Se le sigue; no manda ni recibe solicitudes de amistad.
create or replace function public.social_guard_official() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.social_profiles where official and user_id in (new.requester, new.addressee)) then raise exception 'FOLLOW_ONLY'; end if;
  return new;
end $$;
drop trigger if exists social_official_guard on public.social_friendships;
create trigger social_official_guard before insert on public.social_friendships for each row execute function public.social_guard_official();

-- Cada cuenta nueva empieza siguiéndola, para que su inicio no esté vacío. Se puede dejar de seguir.
create or replace function public.social_follow_official() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.social_follows (follower, followee) select new.user_id, user_id from public.social_profiles where official and user_id <> new.user_id on conflict do nothing;
  return new;
end $$;
drop trigger if exists social_official_follow on public.social_profiles;
create trigger social_official_follow after insert on public.social_profiles for each row execute function public.social_follow_official();

-- Convierte en oficial una cuenta que ya existe en auth.
create or replace function public.social_make_official(p_user uuid, p_username text, p_bio text, p_avatar text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.social_profiles (user_id, username, bio, avatar_path, is_open, official, verified_at, sharing, email_notices, quiet)
  values (p_user, p_username, p_bio, p_avatar, true, true, now(), false, false, array['messages', 'posts', 'challenges', 'people'])
  on conflict (user_id) do update set username = excluded.username, bio = excluded.bio, avatar_path = excluded.avatar_path, is_open = true, official = true, verified_at = coalesce(social_profiles.verified_at, now());
  insert into public.social_follows (follower, followee) select user_id, p_user from public.social_profiles where user_id <> p_user on conflict do nothing;
end $$;

-- Una historia al día y una publicación lunes, miércoles y viernes, con la fecha del centro
-- de México. Repetir la llamada el mismo día no publica dos veces.
create or replace function public.social_official_daily(p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_today date := (p_now at time zone 'America/Mexico_City')::date; v_weekday integer; v_item public.social_official_content; v_done jsonb := '[]'::jsonb;
begin
  select user_id into v_author from public.social_profiles where official for update;
  if v_author is null then return v_done; end if;
  v_weekday := extract(dow from v_today);
  delete from public.social_stories where author = v_author and expires_at < p_now - interval '2 days';
  if not exists (select 1 from public.social_official_content where kind = 'story' and used_on = v_today) then
    select * into v_item from public.social_official_content where kind = 'story' and (weekday is null or weekday = v_weekday)
    order by used_on nulls first, weekday is null, id limit 1;
    if v_item.id is not null then
      insert into public.social_stories (author, photo, body, tone, audience, media, created_at, expires_at)
      values (v_author, null, v_item.body, 0, 'followers', v_item.payload, p_now, p_now + interval '24 hours');
      update public.social_official_content set used_on = v_today where id = v_item.id;
      v_done := v_done || to_jsonb(v_item.id);
    end if;
  end if;
  -- Las publicaciones se quedan en el perfil: cada una sale una sola vez.
  if v_weekday in (1, 3, 5) and not exists (select 1 from public.social_official_content where kind = 'post' and used_on = v_today) then
    v_item := null;
    select * into v_item from public.social_official_content where kind = 'post' and used_on is null order by id limit 1;
    if v_item.id is not null then
      insert into public.social_posts (author, body, card, audience, created_at) values (v_author, v_item.body, v_item.payload, 'followers', p_now);
      update public.social_official_content set used_on = v_today where id = v_item.id;
      v_done := v_done || to_jsonb(v_item.id);
    end if;
  end if;
  return v_done;
end $$;

-- 7:00 en el centro de México.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('vitamate-oficial', '0 13 * * *', 'select public.social_official_daily()');
  end if;
end $$;

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'social\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;

-- Contenido de la cuenta oficial: una historia al día y una publicación los lunes, miércoles y viernes.
insert into public.social_official_content (id, kind, weekday, body, payload) values
  (1, 'story', 1, 'Tu semana empieza con una sola sesión', '{"colors":["#35490e","#101214"],"stickers":[],"guide":{"kind":"guide","tone":0,"art":"flame","eyebrow":"Lunes","title":"Tu semana empieza con una sola sesión","note":"No tienes que ganarla hoy. Elige el día y la hora de la primera y ya va la mitad.","en":{"eyebrow":"Monday","title":"Your week starts with a single workout","note":"You don''t have to win it today. Pick the day and time for the first one and you''re halfway there."}}}'),
  (2, 'story', 2, '¿Tienes 10 minutos?', '{"colors":["#2f5b80","#0f1e2c"],"stickers":[],"guide":{"kind":"guide","tone":2,"art":"timer","eyebrow":"Martes sin pretextos","title":"¿Tienes 10 minutos?","points":["Sentadillas: 1 minuto","Lagartijas en la pared o el piso: 1 minuto","Marcha en tu lugar: 1 minuto"],"note":"Descansa lo que necesites y repite tres veces.","en":{"eyebrow":"No-excuses Tuesday","title":"Got 10 minutes?","points":["Squats: 1 minute","Push-ups on a wall or the floor: 1 minute","Marching in place: 1 minute"],"note":"Rest as needed and repeat three times."}}}'),
  (3, 'story', 3, '¿Cómo vas de agua?', '{"colors":["#246260","#0b2322"],"stickers":[{"type":"poll","question":"¿Ya tomaste agua hoy?","options":["Sí","Ahora voy"],"x":0.5,"y":0.74,"scale":1,"rotation":0}],"guide":{"kind":"guide","tone":3,"art":"water","eyebrow":"Mitad de semana","title":"¿Cómo vas de agua?","note":"Deja el vaso donde lo veas. Lo que se ve, se toma.","en":{"eyebrow":"Midweek","title":"How is your water going?","note":"Leave the glass where you can see it. What you see, you drink.","question":"Had any water today?","options":["Yes","On my way"]}}}'),
  (4, 'story', 4, 'Invita a alguien a moverse contigo', '{"colors":["#64406a","#21132a"],"stickers":[],"guide":{"kind":"guide","tone":4,"art":"people","eyebrow":"Jueves en compañía","title":"Invita a alguien a moverse contigo","note":"Quedar con alguien vuelve difícil cancelar. Manda ese mensaje hoy.","en":{"eyebrow":"Thursday together","title":"Invite someone to move with you","note":"Having company makes it harder to cancel. Send that message today."}}}'),
  (5, 'story', 5, '¿De qué te sientes bien esta semana?', '{"colors":["#8f4a26","#2c150b"],"stickers":[{"type":"poll","question":"¿Cómo estuvo tu semana?","options":["Cumplí","Voy de regreso"],"x":0.5,"y":0.74,"scale":1,"rotation":0}],"guide":{"kind":"guide","tone":1,"art":"trophy","eyebrow":"Viernes","title":"¿De qué te sientes bien esta semana?","note":"Cuenta lo pequeño: una caminata, una noche bien dormida, un no gracias.","en":{"eyebrow":"Friday","title":"What are you proud of this week?","note":"Count the small things: a walk, a good night of sleep, a no thanks.","question":"How was your week?","options":["On track","Getting back"]}}}'),
  (6, 'story', 6, 'Camina a algún lado que te guste', '{"colors":["#35490e","#101214"],"stickers":[],"guide":{"kind":"guide","tone":0,"art":"footsteps","eyebrow":"Sábado","title":"Camina a algún lado que te guste","note":"Un parque, el mercado, casa de alguien. También cuenta si no parece ejercicio.","en":{"eyebrow":"Saturday","title":"Walk somewhere you like","note":"A park, the market, a friend''s place. It counts even if it doesn''t look like exercise."}}}'),
  (7, 'story', 0, 'Descansar también es parte del plan', '{"colors":["#64406a","#21132a"],"stickers":[],"guide":{"kind":"guide","tone":4,"art":"moon","eyebrow":"Domingo","title":"Descansar también es parte del plan","note":"Tus músculos se recuperan cuando paras. Hoy, sin culpa.","en":{"eyebrow":"Sunday","title":"Rest is part of the plan too","note":"Your muscles recover when you stop. No guilt today."}}}'),
  (8, 'story', null, 'Hazlo tan pequeño que no puedas decir que no', '{"colors":["#35490e","#101214"],"stickers":[],"guide":{"kind":"guide","tone":0,"art":"check","eyebrow":"Hábitos","title":"Hazlo tan pequeño que no puedas decir que no","points":["Una página","Una lagartija","Un vaso de agua"],"note":"Primero que exista. Después crece.","en":{"eyebrow":"Habits","title":"Make it so small you can’t say no","points":["One page","One push-up","One glass of water"],"note":"First make it exist. Then let it grow."}}}'),
  (9, 'story', null, 'Tu mañana se decide anoche', '{"colors":["#2f5b80","#0f1e2c"],"stickers":[],"guide":{"kind":"guide","tone":2,"art":"bed","eyebrow":"Sueño","title":"Tu mañana se decide anoche","note":"Acuéstate y levántate a horas parecidas, también en fin de semana.","en":{"eyebrow":"Sleep","title":"Your morning is decided the night before","note":"Go to bed and get up at similar times, weekends too."}}}'),
  (10, 'story', null, 'Mitad verduras, sin contar nada', '{"colors":["#8f4a26","#2c150b"],"stickers":[],"guide":{"kind":"guide","tone":1,"art":"nutrition","eyebrow":"En tu plato","title":"Mitad verduras, sin contar nada","note":"Medio plato de verduras y fruta, un cuarto de proteína y un cuarto de cereal integral o leguminosas.","en":{"eyebrow":"On your plate","title":"Half vegetables, no counting","note":"Half vegetables and fruit, a quarter protein and a quarter whole grains or legumes."}}}'),
  (11, 'story', null, 'Suelta el aire más lento de lo que lo tomas', '{"colors":["#246260","#0b2322"],"stickers":[],"guide":{"kind":"guide","tone":3,"art":"leaf","eyebrow":"Respira","title":"Suelta el aire más lento de lo que lo tomas","points":["Inhala 4 segundos","Exhala 6 segundos","Repite 6 veces"],"note":"Un minuto. Aquí mismo.","en":{"eyebrow":"Breathe","title":"Breathe out slower than you breathe in","points":["Inhale for 4 seconds","Exhale for 6 seconds","Repeat 6 times"],"note":"One minute. Right here."}}}'),
  (12, 'story', null, 'La última repetición se cuida igual que la primera', '{"colors":["#35490e","#101214"],"stickers":[],"guide":{"kind":"guide","tone":0,"art":"barbell","eyebrow":"Fuerza","title":"La última repetición se cuida igual que la primera","note":"Si pierdes la postura, la serie ya terminó.","en":{"eyebrow":"Strength","title":"Treat the last rep like the first","note":"If your form is gone, the set is over."}}}'),
  (13, 'story', null, 'Comer no se paga con ejercicio', '{"colors":["#64406a","#21132a"],"stickers":[],"guide":{"kind":"guide","tone":4,"art":"heart","eyebrow":"Sin castigos","title":"Comer no se paga con ejercicio","note":"Muévete por cómo te hace sentir, no por lo que comiste ayer.","en":{"eyebrow":"No punishment","title":"You don’t pay for food with exercise","note":"Move for how it makes you feel, not for what you ate yesterday."}}}'),
  (14, 'story', null, '¿Mucho rato en la silla?', '{"colors":["#2f5b80","#0f1e2c"],"stickers":[{"type":"poll","question":"¿Te levantas ahora?","options":["Ya estoy de pie","En 5 minutos"],"x":0.5,"y":0.74,"scale":1,"rotation":0}],"guide":{"kind":"guide","tone":2,"art":"footsteps","eyebrow":"Movimiento","title":"¿Mucho rato en la silla?","note":"Levántate, camina a la ventana y regresa. Tu espalda lo nota.","en":{"eyebrow":"Movement","title":"Been sitting for a while?","note":"Stand up, walk to the window and come back. Your back will notice.","question":"Standing up now?","options":["Already up","In 5 minutes"]}}}'),
  (15, 'story', null, 'Fallar un día no borra los demás', '{"colors":["#8f4a26","#2c150b"],"stickers":[],"guide":{"kind":"guide","tone":1,"art":"flame","eyebrow":"Constancia","title":"Fallar un día no borra los demás","note":"Lo que importa es el siguiente. Procura no faltar dos veces seguidas.","en":{"eyebrow":"Consistency","title":"Missing a day doesn’t erase the rest","note":"What matters is the next one. Try not to miss twice in a row."}}}'),
  (16, 'story', null, '¿A qué hora es tu último café?', '{"colors":["#246260","#0b2322"],"stickers":[{"type":"poll","question":"Tu último café es…","options":["Antes de las 2","Después"],"x":0.5,"y":0.74,"scale":1,"rotation":0}],"guide":{"kind":"guide","tone":3,"art":"cafe","eyebrow":"Café","title":"¿A qué hora es tu último café?","note":"La cafeína tarda horas en irse. Si duermes mal, prueba dejarla después de mediodía.","en":{"eyebrow":"Coffee","title":"What time is your last coffee?","note":"Caffeine takes hours to wear off. If you sleep badly, try skipping it after noon.","question":"Your last coffee is…","options":["Before 2 pm","Later"]}}}'),
  (17, 'story', null, 'Luz natural al despertar', '{"colors":["#35490e","#101214"],"stickers":[],"guide":{"kind":"guide","tone":0,"art":"sunny","eyebrow":"Mañana","title":"Luz natural al despertar","note":"Abre la cortina o sal unos minutos. Le ayuda a tu cuerpo a saber qué hora es.","en":{"eyebrow":"Morning","title":"Daylight when you wake up","note":"Open the curtains or step outside for a few minutes. It helps your body know what time it is."}}}'),
  (18, 'story', null, 'No necesitas motivación, necesitas una hora fija', '{"colors":["#2f5b80","#0f1e2c"],"stickers":[],"guide":{"kind":"guide","tone":2,"art":"book","eyebrow":"Para pensar","title":"No necesitas motivación, necesitas una hora fija","note":"Lo que tiene lugar en tu día no depende de las ganas.","en":{"eyebrow":"Food for thought","title":"You don’t need motivation, you need a set time","note":"What has a place in your day doesn’t depend on feeling like it."}}}'),
  (19, 'story', null, 'Frijoles con arroz', '{"colors":["#8f4a26","#2c150b"],"stickers":[],"guide":{"kind":"guide","tone":1,"art":"nutrition","eyebrow":"Económico y completo","title":"Frijoles con arroz","note":"Juntos se complementan en proteína, llenan y cuestan poco. Agrega verdura y listo.","en":{"eyebrow":"Cheap and complete","title":"Beans and rice","note":"Together their proteins complement each other. Filling and affordable. Add vegetables and you’re set."}}}'),
  (20, 'story', null, 'Deja el teléfono fuera de la cama', '{"colors":["#64406a","#21132a"],"stickers":[{"type":"poll","question":"¿Lo intentas hoy?","options":["Va","Mañana"],"x":0.5,"y":0.74,"scale":1,"rotation":0}],"guide":{"kind":"guide","tone":4,"art":"moon","eyebrow":"Esta noche","title":"Deja el teléfono fuera de la cama","note":"Cárgalo al otro lado del cuarto. Es más fácil que tener fuerza de voluntad.","en":{"eyebrow":"Tonight","title":"Keep your phone out of bed","note":"Charge it across the room. It’s easier than willpower.","question":"Trying it tonight?","options":["I’m in","Tomorrow"]}}}'),
  (21, 'story', null, '¿Cuándo subir de peso?', '{"colors":["#35490e","#101214"],"stickers":[],"guide":{"kind":"guide","tone":0,"art":"barbell","eyebrow":"Fuerza","title":"¿Cuándo subir de peso?","note":"Cuando completas todas tus repeticiones con buena técnica y sientes que podrías hacer un par más.","en":{"eyebrow":"Strength","title":"When should you add weight?","note":"When you finish every rep with good form and feel you could do a couple more."}}}'),
  (22, 'story', null, 'Agua antes de salir', '{"colors":["#246260","#0b2322"],"stickers":[],"guide":{"kind":"guide","tone":3,"art":"water","eyebrow":"Truco simple","title":"Agua antes de salir","note":"Llena tu botella en la noche. En la mañana sólo la tomas y te vas.","en":{"eyebrow":"Simple trick","title":"Water before you leave","note":"Fill your bottle at night. In the morning just grab it and go."}}}'),
  (23, 'story', null, 'Háblate como le hablarías a alguien que quieres', '{"colors":["#2f5b80","#0f1e2c"],"stickers":[],"guide":{"kind":"guide","tone":2,"art":"heart","eyebrow":"Contigo","title":"Háblate como le hablarías a alguien que quieres","note":"Sobre todo el día que no salió.","en":{"eyebrow":"With yourself","title":"Talk to yourself like someone you love","note":"Especially on the day it didn’t work out."}}}'),
  (24, 'story', null, 'Cinco minutos antes de cargar', '{"colors":["#8f4a26","#2c150b"],"stickers":[],"guide":{"kind":"guide","tone":1,"art":"timer","eyebrow":"Calentamiento","title":"Cinco minutos antes de cargar","points":["Camina o pedalea suave","Mueve hombros, cadera y tobillos","Haz una serie ligera del primer ejercicio"],"en":{"eyebrow":"Warm-up","title":"Five minutes before you lift","points":["Walk or pedal easily","Move shoulders, hips and ankles","Do one light set of your first exercise"]}}}'),
  (25, 'story', null, 'Un mensaje también cuida la salud', '{"colors":["#35490e","#101214"],"stickers":[],"guide":{"kind":"guide","tone":0,"art":"people","eyebrow":"Cerca","title":"Un mensaje también cuida la salud","note":"Escríbele a esa persona con la que no hablas hace meses.","en":{"eyebrow":"Close to you","title":"A message is self-care too","note":"Text that person you haven’t talked to in months."}}}'),
  (26, 'story', null, 'Mira algo lejos durante 20 segundos', '{"colors":["#64406a","#21132a"],"stickers":[],"guide":{"kind":"guide","tone":4,"art":"leaf","eyebrow":"Pausa","title":"Mira algo lejos durante 20 segundos","note":"Tus ojos llevan rato enfocando de cerca. Dales un respiro.","en":{"eyebrow":"Pause","title":"Look at something far away for 20 seconds","note":"Your eyes have been focusing up close for a while. Give them a break."}}}'),
  (27, 'story', null, 'Diez minutos caminando', '{"colors":["#246260","#0b2322"],"stickers":[],"guide":{"kind":"guide","tone":3,"art":"footsteps","eyebrow":"Después de comer","title":"Diez minutos caminando","note":"Un paseo corto después de comer ayuda a tu azúcar en sangre y a tu digestión.","en":{"eyebrow":"After eating","title":"Ten minutes of walking","note":"A short walk after a meal helps your blood sugar and your digestion."}}}'),
  (28, 'story', null, 'Pégalo a algo que ya haces', '{"colors":["#2f5b80","#0f1e2c"],"stickers":[],"guide":{"kind":"guide","tone":2,"art":"check","eyebrow":"Hábitos","title":"Pégalo a algo que ya haces","points":["Después de lavarme los dientes, estiro","Después del café, salgo a caminar"],"note":"¿Cuál sería el tuyo?","en":{"eyebrow":"Habits","title":"Attach it to something you already do","points":["After I brush my teeth, I stretch","After my coffee, I go for a walk"],"note":"What would yours be?"}}}'),
  (29, 'story', null, '¿Cuándo entrenas mejor?', '{"colors":["#8f4a26","#2c150b"],"stickers":[{"type":"poll","question":"Yo entreno…","options":["En la mañana","En la tarde o noche"],"x":0.5,"y":0.74,"scale":1,"rotation":0}],"guide":{"kind":"guide","tone":1,"art":"barbell","eyebrow":"Tu ritmo","title":"¿Cuándo entrenas mejor?","note":"La mejor hora es la que puedes repetir.","en":{"eyebrow":"Your rhythm","title":"When do you train best?","note":"The best time is the one you can repeat.","question":"I train…","options":["In the morning","In the afternoon or evening"]}}}'),
  (30, 'story', null, 'Fruta a la vista, lo demás guardado', '{"colors":["#35490e","#101214"],"stickers":[],"guide":{"kind":"guide","tone":0,"art":"nutrition","eyebrow":"Antojo","title":"Fruta a la vista, lo demás guardado","note":"Comemos lo que tenemos enfrente. Acomoda tu cocina a tu favor.","en":{"eyebrow":"Cravings","title":"Fruit in sight, the rest put away","note":"We eat what’s in front of us. Set up your kitchen in your favor."}}}'),
  (31, 'story', null, 'Las ganas suben, y también bajan', '{"colors":["#64406a","#21132a"],"stickers":[],"guide":{"kind":"guide","tone":4,"art":"heart","eyebrow":"Dejar un vicio","title":"Las ganas suben, y también bajan","note":"Muchas pasan en pocos minutos. Muévete, toma agua, llama a alguien. No tienes que ganarles para siempre, sólo a ésta.","en":{"eyebrow":"Quitting something","title":"Cravings rise, and they also fall","note":"Many pass within minutes. Move, drink water, call someone. You don’t have to beat them forever, just this one."}}}'),
  (32, 'story', null, 'Dos días de fuerza a la semana', '{"colors":["#246260","#0b2322"],"stickers":[],"guide":{"kind":"guide","tone":3,"art":"book","eyebrow":"Dato","title":"Dos días de fuerza a la semana","note":"Es lo que recomienda la OMS a las personas adultas, además del movimiento de todos los días.","en":{"eyebrow":"Did you know","title":"Two strength days a week","note":"That’s what the WHO recommends for adults, on top of everyday movement."}}}'),
  (33, 'story', null, 'Haz una cosa por la persona que serás en la noche', '{"colors":["#2f5b80","#0f1e2c"],"stickers":[],"guide":{"kind":"guide","tone":2,"art":"sunny","eyebrow":"Hoy","title":"Haz una cosa por la persona que serás en la noche","note":"Deja lista la ropa, la cena o la cama.","en":{"eyebrow":"Today","title":"Do one thing for tonight’s you","note":"Get your clothes, dinner or bed ready."}}}'),
  (34, 'story', null, 'Compárate con tu primer día', '{"colors":["#8f4a26","#2c150b"],"stickers":[],"guide":{"kind":"guide","tone":1,"art":"trophy","eyebrow":"Progreso","title":"Compárate con tu primer día","note":"No con la persona de junto. No sabes cuántos años lleva.","en":{"eyebrow":"Progress","title":"Compare yourself with your first day","note":"Not with the person next to you. You don’t know how many years they’ve been at it."}}}'),
  (35, 'story', null, '¿Qué salió bien hoy?', '{"colors":["#35490e","#101214"],"stickers":[],"guide":{"kind":"guide","tone":0,"art":"moon","eyebrow":"Antes de dormir","title":"¿Qué salió bien hoy?","note":"Piensa en una cosa. Con una basta.","en":{"eyebrow":"Before bed","title":"What went well today?","note":"Think of one thing. One is enough."}}}'),
  (36, 'story', null, 'No corras entre series', '{"colors":["#64406a","#21132a"],"stickers":[],"guide":{"kind":"guide","tone":4,"art":"timer","eyebrow":"Descanso","title":"No corras entre series","note":"En ejercicios pesados, descansar de 2 a 3 minutos te ayuda a mantener la fuerza.","en":{"eyebrow":"Rest","title":"Don’t rush between sets","note":"On heavy lifts, resting 2 to 3 minutes helps you keep your strength."}}}'),
  (101, 'post', null, 'Ésta es la cuenta oficial. Tres veces por semana dejamos algo útil para comer, moverte, dormir y sostener el cambio.', '{"kind":"guide","tone":0,"art":"check","eyebrow":"Empieza aquí","title":"Te damos la bienvenida a VITAMATE","points":["Registra lo de hoy, aunque sea poco","Pon una meta semanal que sí puedas cumplir","Agrega a alguien que te acompañe"],"note":"Aquí nadie pide perfección.","en":{"eyebrow":"Start here","title":"Welcome to VITAMATE","points":["Log today, even if it’s little","Set a weekly goal you can meet","Add someone to keep you company"],"note":"Nobody here expects perfection.","body":"This is the official account. Three times a week we share something useful for eating, moving, sleeping and keeping it up."}}'),
  (102, 'post', null, 'Comer suficiente proteína no tiene que ser caro. ¿Cuál no falta en tu casa?', '{"kind":"guide","tone":1,"art":"nutrition","eyebrow":"Despensa","title":"Proteína que rinde tu dinero","points":["Huevo","Frijoles, lentejas y garbanzos","Atún o sardina en lata","Pollo entero, en vez de pechuga sola"],"note":"Compara siempre el precio por kilo.","en":{"eyebrow":"Pantry","title":"Protein that stretches your money","points":["Eggs","Beans, lentils and chickpeas","Canned tuna or sardines","Whole chicken instead of just breast"],"note":"Always compare the price by weight.","body":"Getting enough protein doesn’t have to be expensive. Which one is always in your kitchen?"}}'),
  (103, 'post', null, 'Guárdala para el día que no puedas salir.', '{"kind":"guide","tone":2,"art":"barbell","eyebrow":"Rutina en casa","title":"Cuatro movimientos, cuerpo completo","points":["Sentadilla: 3 series de 10","Lagartija a tu nivel: 3 de 8","Puente de glúteo: 3 de 12","Plancha: 3 de 20 segundos"],"note":"Descansa un minuto entre series. Si algo duele, detente.","en":{"eyebrow":"Home workout","title":"Four moves, full body","points":["Squat: 3 sets of 10","Push-up at your level: 3 of 8","Glute bridge: 3 of 12","Plank: 3 of 20 seconds"],"note":"Rest a minute between sets. If something hurts, stop.","body":"Save it for the day you can’t go out."}}'),
  (104, 'post', null, 'No es una lista para cumplir completa. Escoge una y pruébala esta semana.', '{"kind":"guide","tone":4,"art":"moon","eyebrow":"Sueño","title":"Una hora antes de dormir","points":["Baja las luces","Deja listo lo de mañana","Aleja el teléfono","Repite lo mismo cada noche"],"note":"La mayoría de las personas adultas necesita 7 horas o más.","en":{"eyebrow":"Sleep","title":"One hour before bed","points":["Dim the lights","Get tomorrow ready","Put your phone away","Do the same every night"],"note":"Most adults need 7 hours or more.","body":"You don’t have to do the whole list. Pick one and try it this week."}}'),
  (105, 'post', null, 'En la sección Hábitos puedes armar el tuyo con estos tres pasos.', '{"kind":"guide","tone":3,"art":"check","eyebrow":"Hábitos","title":"La fórmula de un hábito que dura","points":["Una señal: después de qué lo haces","Una versión mínima para los días malos","Una marca al terminar"],"note":"Si fallas un día, vuelve al siguiente.","en":{"eyebrow":"Habits","title":"The formula for a habit that lasts","points":["A cue: what you do it after","A tiny version for bad days","A check mark when you finish"],"note":"If you miss a day, come back the next one.","body":"You can build yours with these three steps in the Habits section."}}'),
  (106, 'post', null, 'En Hábitos, dentro de Dejar, hay un botón para acompañarte justo en ese momento. Es privado: nadie en Social lo ve.', '{"kind":"guide","tone":4,"art":"heart","eyebrow":"Dejar un vicio","title":"Cuando lleguen las ganas","points":["Ponles nombre: son ganas, no una orden","Espera diez minutos","Cambia de lugar","Habla con alguien"],"note":"Pedir ayuda profesional también es avanzar.","en":{"eyebrow":"Quitting something","title":"When the craving hits","points":["Name it: it’s a craving, not an order","Wait ten minutes","Change places","Talk to someone"],"note":"Asking for professional help is progress too.","body":"In Habits, under Quit, there’s a button to be with you at that very moment. It’s private: nobody in Social sees it."}}'),
  (107, 'post', null, 'Moderado es cuando puedes platicar, pero no cantar.', '{"kind":"guide","tone":0,"art":"footsteps","eyebrow":"Movimiento","title":"Cuánto movimiento recomienda la OMS","points":["150 a 300 minutos moderados por semana","O 75 a 150 minutos intensos","Fuerza 2 días o más"],"note":"Todo suma, también en ratos cortos.","en":{"eyebrow":"Movement","title":"How much the WHO recommends","points":["150 to 300 moderate minutes a week","Or 75 to 150 vigorous minutes","Strength on 2 or more days"],"note":"It all adds up, even in short bouts.","body":"Moderate means you can talk but not sing."}}'),
  (108, 'post', null, '¿Cuál se te antoja mañana?', '{"kind":"guide","tone":1,"art":"nutrition","eyebrow":"Desayuno","title":"Tres desayunos de diez minutos","points":["Huevo con nopales y tortilla","Avena con fruta y yogur","Pan integral con frijoles y queso fresco"],"note":"Proteína y fibra ayudan a llegar con menos hambre a la comida.","en":{"eyebrow":"Breakfast","title":"Three ten-minute breakfasts","points":["Eggs with nopales and tortilla","Oats with fruit and yogurt","Whole-grain toast with beans and fresh cheese"],"note":"Protein and fiber help you reach lunch less hungry.","body":"Which one sounds good tomorrow?"}}'),
  (109, 'post', null, 'La profundidad llega con la práctica. Primero el control.', '{"kind":"guide","tone":2,"art":"barbell","eyebrow":"Técnica","title":"Sentadilla: revisa esto","points":["Pies firmes, talones en el piso","Rodillas en la dirección de los pies","Espalda larga, pecho al frente","Baja hasta donde controles"],"note":"Grábate de lado y compárate.","en":{"eyebrow":"Technique","title":"Squat: check this","points":["Feet planted, heels down","Knees in line with your toes","Long back, chest forward","Go as low as you can control"],"note":"Film yourself from the side and compare.","body":"Depth comes with practice. Control first."}}'),
  (110, 'post', null, 'No quita el problema, pero te deja pensarlo mejor.', '{"kind":"guide","tone":3,"art":"leaf","eyebrow":"Estrés","title":"Una pausa de tres minutos","points":["Siéntate y apoya los pies","Inhala 4 segundos y exhala 6","Nota tres sonidos a tu alrededor"],"en":{"eyebrow":"Stress","title":"A three-minute pause","points":["Sit down with your feet on the floor","Inhale for 4 seconds and exhale for 6","Notice three sounds around you"],"body":"It won’t remove the problem, but it lets you think it through better."}}'),
  (111, 'post', null, 'No hay un número igual para todas las personas. La sed y el color son buena guía.', '{"kind":"guide","tone":0,"art":"water","eyebrow":"Agua","title":"Señales de que te falta agua","points":["Orina oscura","Boca seca","Dolor de cabeza o cansancio"],"note":"Con calor o ejercicio necesitas más.","en":{"eyebrow":"Water","title":"Signs you need more water","points":["Dark urine","Dry mouth","Headache or tiredness"],"note":"You need more in the heat or when you exercise.","body":"There’s no single number for everyone. Thirst and color are a good guide."}}'),
  (112, 'post', null, '¿Llevas semanas sin entrenar? No empiezas de cero.', '{"kind":"guide","tone":1,"art":"flame","eyebrow":"Constancia","title":"Volver después de una pausa","points":["Empieza con la mitad del peso o del tiempo","Dos sesiones la primera semana","Sube poco a poco"],"note":"La fuerza regresa más rápido de lo que costó ganarla.","en":{"eyebrow":"Consistency","title":"Coming back after a break","points":["Start with half the weight or time","Two workouts the first week","Build up gradually"],"note":"Strength comes back faster than it took to gain.","body":"Haven’t trained in weeks? You’re not starting from zero."}}'),
  (113, 'post', null, 'Más no siempre es mejor. Mejor es mejor.', '{"kind":"guide","tone":4,"art":"bed","eyebrow":"Recuperación","title":"Lo que te hace mejorar entre sesiones","points":["Dormir","Comer suficiente","Un día suave entre días pesados"],"note":"El dolor muscular no mide si entrenaste bien.","en":{"eyebrow":"Recovery","title":"What makes you improve between workouts","points":["Sleep","Eating enough","An easy day between hard ones"],"note":"Soreness doesn’t measure a good workout.","body":"More isn’t always better. Better is better."}}'),
  (114, 'post', null, 'Compara dos productos iguales la próxima vez que vayas.', '{"kind":"guide","tone":1,"art":"nutrition","eyebrow":"Súper","title":"Cómo leer una etiqueta en diez segundos","points":["Mira el tamaño de la porción","Busca los sellos de exceso","Revisa los primeros tres ingredientes"],"note":"El primero de la lista es el que más tiene.","en":{"eyebrow":"Groceries","title":"Read a label in ten seconds","points":["Check the serving size","Look for sugar, sodium and saturated fat","Read the first three ingredients"],"note":"The first one on the list is what it has the most of.","body":"Compare two similar products next time you go."}}'),
  (115, 'post', null, 'En Retos pueden llevar la cuenta sin compartir su peso ni sus calorías.', '{"kind":"guide","tone":2,"art":"people","eyebrow":"En compañía","title":"Tres retos para hacer con alguien","points":["Caminar 30 minutos, tres días","Cocinar en casa entre semana","Dormir a la misma hora cinco noches"],"note":"Elijan uno y revísenlo el domingo.","en":{"eyebrow":"Together","title":"Three challenges to do with someone","points":["Walk 30 minutes, three days","Cook at home on weekdays","Go to bed at the same time five nights"],"note":"Pick one and check in on Sunday.","body":"In Challenges you can keep score without sharing weight or calories."}}'),
  (116, 'post', null, '¿Cuántas tazas llevas hoy?', '{"kind":"guide","tone":3,"art":"cafe","eyebrow":"Cafeína","title":"Úsala a tu favor","points":["Hasta 400 mg al día suele ser seguro en personas adultas sanas","Una taza tiene unos 95 mg","Evítala unas 6 horas antes de dormir"],"note":"En embarazo el límite es menor: consúltalo.","en":{"eyebrow":"Caffeine","title":"Make it work for you","points":["Up to 400 mg a day is usually safe for healthy adults","A cup has about 95 mg","Avoid it about 6 hours before bed"],"note":"The limit is lower in pregnancy: ask your doctor.","body":"How many cups today?"}}'),
  (117, 'post', null, 'Si terminas y podrías hacer diez más, está muy ligero.', '{"kind":"guide","tone":0,"art":"timer","eyebrow":"Fuerza","title":"¿Cuántas repeticiones?","points":["Fuerza: pocas y pesadas, de 3 a 6","Músculo: casi cualquier rango de 6 a 30, si te cuesta","Empezando: de 8 a 12 con buena técnica"],"note":"El esfuerzo importa más que el número exacto.","en":{"eyebrow":"Strength","title":"How many reps?","points":["Strength: few and heavy, 3 to 6","Muscle: almost any range from 6 to 30, if it’s challenging","Starting out: 8 to 12 with good form"],"note":"Effort matters more than the exact number.","body":"If you finish and could do ten more, it’s too light."}}'),
  (118, 'post', null, 'Cambiar el plan no es fallar. Es conocerte mejor.', '{"kind":"guide","tone":4,"art":"trophy","eyebrow":"Cierre de mes","title":"Tres preguntas para seguir","points":["¿Qué funcionó?","¿Qué se atoró?","¿Qué haré más fácil?"],"note":"Escríbelas. Cinco minutos bastan.","en":{"eyebrow":"Month in review","title":"Three questions to keep going","points":["What worked?","What got stuck?","What will I make easier?"],"note":"Write them down. Five minutes is enough.","body":"Changing the plan isn’t failing. It’s knowing yourself better."}}')
on conflict (id) do update set kind = excluded.kind, weekday = excluded.weekday, body = excluded.body, payload = excluded.payload;
