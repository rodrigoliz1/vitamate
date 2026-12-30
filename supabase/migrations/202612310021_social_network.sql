-- Amigos como red social: perfiles, seguidores, publicaciones, historias,
-- mensajes y una sola bandeja de avisos.
-- Igual que en 0019, los clientes no leen ni escriben estas tablas: sólo la API.
-- Tampoco aquí se guarda peso, calorías ni datos de salud por cuenta de la app.

alter table public.social_profiles add column if not exists bio text not null default '' check (char_length(bio) <= 160);
alter table public.social_profiles add column if not exists avatar_path text;
-- Privado de inicio: sólo tus amigos ven lo que publicas.
alter table public.social_profiles add column if not exists is_open boolean not null default false;
-- Tipos de aviso que la persona apagó.
alter table public.social_profiles add column if not exists quiet text[] not null default '{}';

create table if not exists public.social_follows (
  follower uuid not null references public.social_profiles(user_id) on delete cascade,
  followee uuid not null references public.social_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
create index if not exists social_follows_followee_idx on public.social_follows (followee, created_at desc);

create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references public.social_profiles(user_id) on delete cascade,
  body text not null default '' check (char_length(body) <= 1000),
  photos text[] not null default '{}' check (cardinality(photos) <= 4),
  card jsonb,
  audience text not null default 'followers' check (audience in ('followers', 'friends')),
  created_at timestamptz not null default now(),
  hidden_at timestamptz,
  check (body <> '' or cardinality(photos) > 0 or card is not null)
);
create index if not exists social_posts_author_idx on public.social_posts (author, created_at desc);
create index if not exists social_posts_recent_idx on public.social_posts (created_at desc, id desc);

create table if not exists public.social_post_likes (
  post_id uuid not null references public.social_posts(id) on delete cascade,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists social_post_likes_user_idx on public.social_post_likes (user_id);

create table if not exists public.social_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts(id) on delete cascade,
  author uuid not null references public.social_profiles(user_id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  hidden_at timestamptz
);
create index if not exists social_comments_post_idx on public.social_comments (post_id, created_at);
create index if not exists social_comments_author_idx on public.social_comments (author);

create table if not exists public.social_stories (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references public.social_profiles(user_id) on delete cascade,
  photo text,
  body text not null default '' check (char_length(body) <= 200),
  tone smallint not null default 0 check (tone between 0 and 5),
  audience text not null default 'followers' check (audience in ('followers', 'friends')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  hidden_at timestamptz,
  check (photo is not null or body <> '')
);
create index if not exists social_stories_author_idx on public.social_stories (author, expires_at desc);

create table if not exists public.social_story_views (
  story_id uuid not null references public.social_stories(id) on delete cascade,
  viewer uuid not null references public.social_profiles(user_id) on delete cascade,
  liked boolean not null default false,
  seen_at timestamptz not null default now(),
  primary key (story_id, viewer)
);
create index if not exists social_story_views_viewer_idx on public.social_story_views (viewer);

create table if not exists public.social_messages (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references public.social_profiles(user_id) on delete cascade,
  recipient uuid not null references public.social_profiles(user_id) on delete cascade,
  body text not null default '' check (char_length(body) <= 2000),
  photo text,
  -- Lo que acompaña al mensaje: una publicación o la historia que respondió.
  ref jsonb,
  reply_to uuid references public.social_messages(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  check (sender <> recipient),
  check (deleted_at is not null or body <> '' or photo is not null or ref is not null)
);
create index if not exists social_messages_pair_idx on public.social_messages (least(sender, recipient), greatest(sender, recipient), created_at desc);
create index if not exists social_messages_recipient_idx on public.social_messages (recipient, created_at desc);
create index if not exists social_messages_reply_idx on public.social_messages (reply_to);

create table if not exists public.social_message_reactions (
  message_id uuid not null references public.social_messages(id) on delete cascade,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  kind text not null check (kind in ('heart', 'strong', 'fire', 'like', 'happy')),
  primary key (message_id, user_id)
);
create index if not exists social_message_reactions_user_idx on public.social_message_reactions (user_id);

create table if not exists public.social_chat_state (
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  other uuid not null references public.social_profiles(user_id) on delete cascade,
  read_at timestamptz not null default 'epoch',
  cleared_at timestamptz not null default 'epoch',
  muted boolean not null default false,
  primary key (user_id, other)
);
create index if not exists social_chat_state_other_idx on public.social_chat_state (other);

create table if not exists public.social_hidden (
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  content_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, content_id)
);

-- Una bandeja para todo. De aquí salen la lista de avisos, las notificaciones
-- del teléfono y, cuando exista la llave de Apple, el push.
create table if not exists public.social_notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  actor uuid not null references public.social_profiles(user_id) on delete cascade,
  kind text not null check (kind in ('request', 'accepted', 'follow', 'like', 'comment', 'story_like', 'message', 'cheer', 'challenge', 'challenge_joined')),
  entity uuid,
  extra text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  -- Ya se mostró o se mandó: así no se repite entre push, app abierta y segundo plano.
  delivered_at timestamptz
);
create index if not exists social_notices_user_idx on public.social_notices (user_id, created_at desc);
create index if not exists social_notices_pending_idx on public.social_notices (user_id, created_at) where delivered_at is null;
create index if not exists social_notices_actor_idx on public.social_notices (actor);

-- Llave que el teléfono usa en segundo plano. Sólo sirve para pedir avisos.
create table if not exists public.social_inbox_tokens (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  english boolean not null default false,
  created_at timestamptz not null default now(),
  used_at timestamptz not null default now()
);
create index if not exists social_inbox_tokens_user_idx on public.social_inbox_tokens (user_id);

alter table public.social_reports add column if not exists content_type text;
alter table public.social_reports add column if not exists content_id uuid;
alter table public.social_reports add column if not exists excerpt text;
alter table public.social_reports drop constraint if exists social_reports_reason_check;
alter table public.social_reports add constraint social_reports_reason_check check (reason in ('username', 'harassment', 'other', 'spam', 'sexual', 'violence', 'self_harm'));

do $$
declare v_table text;
begin
  foreach v_table in array array['social_follows', 'social_posts', 'social_post_likes', 'social_comments', 'social_stories', 'social_story_views', 'social_messages', 'social_message_reactions', 'social_chat_state', 'social_hidden', 'social_notices', 'social_inbox_tokens'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from anon, authenticated', v_table);
    execute format('grant select, insert, update, delete on public.%I to service_role', v_table);
  end loop;
end $$;

-- Fotos privadas: sólo se abren con enlaces temporales que firma la API.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('social-media', 'social-media', false, 4000000, array['image/jpeg'])
    on conflict (id) do update set public = false, file_size_limit = 4000000, allowed_mime_types = array['image/jpeg'];
  end if;
end $$;

-- Quienes ya eran amigos se siguen entre sí.
insert into public.social_follows (follower, followee)
select requester, addressee from public.social_friendships where status = 'accepted'
union select addressee, requester from public.social_friendships where status = 'accepted'
on conflict do nothing;

-- ---------- Tiempo real y avisos ----------

-- Señal sin contenido: dice que hay algo nuevo y la app lo pide a la API.
create or replace function public.social_signal(p_user uuid, p_event text, p_payload jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then return; end if;
  execute 'select realtime.send($1, $2, $3, true)' using p_payload, p_event, 'user:' || p_user;
exception when others then null; -- Un aviso nunca impide guardar.
end $$;

create or replace function public.social_quiet_group(p_kind text) returns text
language sql immutable set search_path = public as $$
  select case p_kind when 'message' then 'messages' when 'like' then 'posts' when 'comment' then 'posts' when 'story_like' then 'posts'
    when 'cheer' then 'challenges' when 'challenge' then 'challenges' when 'challenge_joined' then 'challenges' else 'people' end;
$$;

create or replace function public.social_notify(p_user uuid, p_actor uuid, p_kind text, p_entity uuid, p_extra text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_silent boolean;
begin
  if p_user is null or p_user = p_actor then return; end if;
  if exists (select 1 from public.social_blocks where (blocker = p_user and blocked = p_actor) or (blocker = p_actor and blocked = p_user)) then return; end if;
  -- Quitar y volver a poner un me gusta no avisa dos veces.
  if p_kind in ('like', 'story_like', 'follow') and exists (select 1 from public.social_notices where user_id = p_user and actor = p_actor and kind = p_kind and entity is not distinct from p_entity) then return; end if;
  select public.social_quiet_group(p_kind) = any(quiet) into v_silent from public.social_profiles where user_id = p_user;
  if v_silent is null then return; end if;
  if p_kind = 'message' then
    v_silent := v_silent or exists (select 1 from public.social_chat_state where user_id = p_user and other = p_actor and muted);
  end if;
  insert into public.social_notices (user_id, actor, kind, entity, extra, delivered_at)
  values (p_user, p_actor, p_kind, p_entity, left(p_extra, 180), case when v_silent then now() end);
  perform public.social_signal(p_user, 'notice', jsonb_build_object('kind', p_kind, 'actor', p_actor));
end $$;

create or replace function public.social_on_friendship() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.social_follows where (follower = old.requester and followee = old.addressee) or (follower = old.addressee and followee = old.requester);
    delete from public.social_notices where kind in ('request', 'accepted') and ((user_id = old.addressee and actor = old.requester) or (user_id = old.requester and actor = old.addressee));
    return old;
  end if;
  if new.status = 'accepted' and (tg_op = 'INSERT' or old.status <> 'accepted') then
    insert into public.social_follows (follower, followee) values (new.requester, new.addressee), (new.addressee, new.requester) on conflict do nothing;
    delete from public.social_notices where kind = 'request' and user_id = new.addressee and actor = new.requester;
    perform public.social_notify(new.requester, new.addressee, 'accepted', null);
  elsif tg_op = 'INSERT' then
    perform public.social_notify(new.addressee, new.requester, 'request', null);
  end if;
  return new;
end $$;
drop trigger if exists social_friendship_notice on public.social_friendships;
create trigger social_friendship_notice after insert or update or delete on public.social_friendships for each row execute function public.social_on_friendship();

create or replace function public.social_on_cheer() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.social_notify(new.recipient, new.sender, 'cheer', new.id, new.kind); return new; end $$;
drop trigger if exists social_cheer_notice on public.social_cheers;
create trigger social_cheer_notice after insert on public.social_cheers for each row execute function public.social_on_cheer();

create or replace function public.social_on_challenge_member() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_creator uuid;
begin
  if tg_op = 'DELETE' then
    delete from public.social_notices where kind = 'challenge' and user_id = old.user_id and entity = old.challenge_id;
    return old;
  end if;
  select creator into v_creator from public.social_challenges where id = new.challenge_id;
  if v_creator is null then return new; end if;
  if tg_op = 'INSERT' and new.status = 'invited' then perform public.social_notify(new.user_id, v_creator, 'challenge', new.challenge_id);
  elsif tg_op = 'UPDATE' and new.status = 'joined' and old.status = 'invited' then perform public.social_notify(v_creator, new.user_id, 'challenge_joined', new.challenge_id);
  end if;
  return new;
end $$;
drop trigger if exists social_challenge_notice on public.social_challenge_members;
create trigger social_challenge_notice after insert or update or delete on public.social_challenge_members for each row execute function public.social_on_challenge_member();

-- ---------- Quién ve qué ----------

create or replace function public.social_blocked(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.social_blocks where (blocker = p_a and blocked = p_b) or (blocker = p_b and blocked = p_a));
$$;

create or replace function public.social_can_see(p_viewer uuid, p_author uuid, p_audience text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_viewer = p_author or (not public.social_blocked(p_viewer, p_author) and (
    public.social_are_friends(p_viewer, p_author)
    or (p_audience = 'followers' and (
      exists (select 1 from public.social_profiles where user_id = p_author and is_open)
      or exists (select 1 from public.social_follows where follower = p_viewer and followee = p_author)))));
$$;

-- Ahora incluye la foto; la API la cambia por un enlace temporal.
create or replace function public.social_person(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', s.user_id, 'username', s.username, 'name', coalesce(nullif(trim(p.preferred_name), ''), s.username), 'avatar', s.avatar_path)
  from public.social_profiles s left join public.profiles p on p.id = s.user_id where s.user_id = p_user;
$$;

-- ---------- Perfil y seguidores ----------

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
    quiet = case when p_changes ? 'quiet' then array(select jsonb_array_elements_text(p_changes->'quiet')) else quiet end,
    updated_at = now()
  where user_id = p_user;
  -- Devuelve la foto que dejó de usarse, para borrarla del almacén.
  return case when p_changes ? 'avatar' and v_old is distinct from p_changes->>'avatar' then v_old end;
end $$;

create or replace function public.social_follow(p_user uuid, p_other uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  if not p_on then delete from public.social_follows where follower = p_user and followee = p_other; return; end if;
  if p_user = p_other or public.social_blocked(p_user, p_other) or not exists (select 1 from public.social_profiles where user_id = p_other) then raise exception 'FRIEND_NOT_FOUND'; end if;
  if not exists (select 1 from public.social_profiles where user_id = p_other and is_open) and not public.social_are_friends(p_user, p_other) then raise exception 'PROFILE_PRIVATE'; end if;
  if (select count(*) from public.social_follows where follower = p_user) >= 2000 then raise exception 'FOLLOW_LIMIT'; end if;
  insert into public.social_follows (follower, followee) values (p_user, p_other) on conflict do nothing;
  if found then perform public.social_notify(p_other, p_user, 'follow', null); end if;
end $$;

create or replace function public.social_remove_follower(p_user uuid, p_other uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.social_follows where follower = p_other and followee = p_user;
$$;

create or replace function public.social_relation(p_user uuid, p_other uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when p_user = p_other then 'self' else coalesce((
    select case when status = 'accepted' then 'friend' when requester = p_user then 'requested' else 'incoming' end
    from public.social_friendships where least(requester, addressee) = least(p_user, p_other) and greatest(requester, addressee) = greatest(p_user, p_other)), 'none') end;
$$;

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
    || case when p_user = p_other then jsonb_build_object('quiet', v_row.quiet) else '{}'::jsonb end
    || case when v_friend and v_row.sharing then public.social_activity(p_other, p_today) else '{}'::jsonb end;
end $$;

create or replace function public.social_connections(p_user uuid, p_other uuid, p_kind text, p_offset integer) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.social_can_see(p_user, p_other, 'followers') then raise exception 'PROFILE_PRIVATE'; end if;
  return coalesce((select jsonb_agg(public.social_person(person) || jsonb_build_object('relation', public.social_relation(p_user, person), 'following', exists (select 1 from public.social_follows where follower = p_user and followee = person)))
    from (select case when p_kind = 'followers' then follower else followee end as person from public.social_follows
      where case when p_kind = 'followers' then followee else follower end = p_other order by created_at desc offset p_offset limit 50) rows
    where not public.social_blocked(p_user, person)), '[]'::jsonb);
end $$;

-- Un perfil privado sólo aparece si se escribe su username completo.
create or replace function public.social_search(p_user uuid, p_query text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.social_person(user_id) || jsonb_build_object('relation', public.social_relation(p_user, user_id), 'isOpen', is_open)), '[]'::jsonb)
  from (select s.user_id, s.is_open from public.social_profiles s
    where s.user_id <> p_user and not public.social_blocked(p_user, s.user_id)
      and (s.username = p_query or (starts_with(s.username, p_query) and (s.is_open or public.social_are_friends(p_user, s.user_id))))
    order by s.username = p_query desc, s.username limit 15) found;
$$;

create or replace function public.social_suggestions(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (select case when requester = p_user then addressee else requester end as friend from public.social_friendships where status = 'accepted' and p_user in (requester, addressee)),
  candidates as (
    select case when f.requester = m.friend then f.addressee else f.requester end as person, count(*) as mutual
    from mine m join public.social_friendships f on f.status = 'accepted' and m.friend in (f.requester, f.addressee) group by 1)
  select coalesce(jsonb_agg(public.social_person(person) || jsonb_build_object('mutual', mutual) order by mutual desc), '[]'::jsonb)
  from (select person, mutual from candidates where person <> p_user and public.social_relation(p_user, person) = 'none' and not public.social_blocked(p_user, person) order by mutual desc limit 10) best;
$$;

-- ---------- Publicaciones ----------

create or replace function public.social_post_json(p_user uuid, p_post uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'author', public.social_person(p.author), 'body', p.body, 'photos', to_jsonb(p.photos), 'card', p.card, 'audience', p.audience, 'createdAt', p.created_at,
    'likes', (select count(*) from public.social_post_likes l where l.post_id = p.id),
    'liked', exists (select 1 from public.social_post_likes l where l.post_id = p.id and l.user_id = p_user),
    'comments', (select count(*) from public.social_comments c where c.post_id = p.id and c.hidden_at is null and not public.social_blocked(p_user, c.author)))
  from public.social_posts p where p.id = p_post;
$$;

create or replace function public.social_visible_post(p_user uuid, p_post uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_author uuid;
begin
  select author into v_author from public.social_posts p where id = p_post and (hidden_at is null or author = p_user) and public.social_can_see(p_user, author, audience)
    and not exists (select 1 from public.social_hidden where user_id = p_user and content_id = p.id);
  if v_author is null then raise exception 'POST_NOT_FOUND'; end if;
  return v_author;
end $$;

create or replace function public.social_create_post(p_user uuid, p_post jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.social_require_profile(p_user);
  if (select count(*) from public.social_posts where author = p_user and created_at > now() - interval '1 day') >= 30 then raise exception 'POST_LIMIT'; end if;
  insert into public.social_posts (author, body, photos, card, audience)
  values (p_user, coalesce(p_post->>'body', ''), array(select jsonb_array_elements_text(coalesce(p_post->'photos', '[]'::jsonb))), nullif(p_post->'card', 'null'::jsonb), p_post->>'audience')
  returning id into v_id;
  return public.social_post_json(p_user, v_id);
end $$;

create or replace function public.social_delete_post(p_user uuid, p_post uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_photos text[];
begin
  delete from public.social_posts where id = p_post and author = p_user returning photos into v_photos;
  if v_photos is null then raise exception 'POST_NOT_FOUND'; end if;
  delete from public.social_notices where entity = p_post and kind in ('like', 'comment');
  return v_photos;
end $$;

-- p_author: sólo su perfil; sin él, el inicio de quien pregunta.
create or replace function public.social_feed(p_user uuid, p_author uuid, p_before timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.social_post_json(p_user, id) order by created_at desc, id desc), '[]'::jsonb)
  from (select p.id, p.created_at from public.social_posts p
    where (p.hidden_at is null or p.author = p_user) and (p_before is null or p.created_at < p_before)
      and case when p_author is not null then p.author = p_author
        else p.author = p_user or p.author in (select followee from public.social_follows where follower = p_user) end
      and public.social_can_see(p_user, p.author, p.audience)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = p.id)
    order by p.created_at desc, p.id desc limit 20) page;
$$;

create or replace function public.social_open_post(p_user uuid, p_post uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.social_visible_post(p_user, p_post);
  return public.social_post_json(p_user, p_post) || jsonb_build_object('thread', coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'author', public.social_person(author), 'body', body, 'createdAt', created_at) order by created_at)
    from (select * from public.social_comments c where c.post_id = p_post and c.hidden_at is null and not public.social_blocked(p_user, c.author)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = c.id) order by created_at desc limit 200) latest), '[]'::jsonb));
end $$;

create or replace function public.social_like(p_user uuid, p_post uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_author uuid;
begin
  perform public.social_require_profile(p_user);
  if not p_on then delete from public.social_post_likes where post_id = p_post and user_id = p_user; return; end if;
  v_author := public.social_visible_post(p_user, p_post);
  insert into public.social_post_likes (post_id, user_id) values (p_post, p_user) on conflict do nothing;
  if found then perform public.social_notify(v_author, p_user, 'like', p_post); end if;
end $$;

create or replace function public.social_likers(p_user uuid, p_post uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.social_visible_post(p_user, p_post);
  return coalesce((select jsonb_agg(public.social_person(user_id)) from (select user_id from public.social_post_likes where post_id = p_post and not public.social_blocked(p_user, user_id) order by created_at desc limit 100) people), '[]'::jsonb);
end $$;

create or replace function public.social_comment(p_user uuid, p_post uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_row public.social_comments;
begin
  perform public.social_require_profile(p_user);
  v_author := public.social_visible_post(p_user, p_post);
  insert into public.social_comments (post_id, author, body) values (p_post, p_user, p_body) returning * into v_row;
  perform public.social_notify(v_author, p_user, 'comment', p_post, p_body);
  return jsonb_build_object('id', v_row.id, 'author', public.social_person(p_user), 'body', v_row.body, 'createdAt', v_row.created_at);
end $$;

-- Puede borrarlo quien lo escribió o quien hizo la publicación.
create or replace function public.social_delete_comment(p_user uuid, p_comment uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.social_comments c where id = p_comment and (author = p_user or exists (select 1 from public.social_posts where id = c.post_id and author = p_user));
  if not found then raise exception 'POST_NOT_FOUND'; end if;
end $$;

-- ---------- Historias ----------

create or replace function public.social_create_story(p_user uuid, p_story jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.social_require_profile(p_user);
  if (select count(*) from public.social_stories where author = p_user and created_at > now() - interval '1 day') >= 30 then raise exception 'POST_LIMIT'; end if;
  insert into public.social_stories (author, photo, body, tone, audience)
  values (p_user, p_story->>'photo', coalesce(p_story->>'body', ''), coalesce((p_story->>'tone')::smallint, 0), p_story->>'audience') returning id into v_id;
  return v_id;
end $$;

-- Borra las historias vencidas de la persona y devuelve sus fotos para quitarlas del almacén.
create or replace function public.social_purge_stories(p_user uuid) returns text[]
language sql security definer set search_path = public as $$
  with gone as (delete from public.social_stories where author = p_user and expires_at < now() - interval '1 hour' returning photo)
  select coalesce(array_agg(photo) filter (where photo is not null), '{}') from gone;
$$;

create or replace function public.social_delete_story(p_user uuid, p_story uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_photo text;
begin
  delete from public.social_stories where id = p_story and author = p_user returning photo into v_photo;
  if not found then raise exception 'STORY_NOT_FOUND'; end if;
  delete from public.social_notices where kind = 'story_like' and entity = p_story;
  return array_remove(array[v_photo], null);
end $$;

create or replace function public.social_story_rail(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with visible as (
    select s.*, v.viewer is not null as seen, coalesce(v.liked, false) as liked
    from public.social_stories s left join public.social_story_views v on v.story_id = s.id and v.viewer = p_user
    where s.expires_at > now() and (s.hidden_at is null or s.author = p_user)
      and (s.author = p_user or s.author in (select followee from public.social_follows where follower = p_user))
      and public.social_can_see(p_user, s.author, s.audience)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = s.id))
  select coalesce(jsonb_agg(jsonb_build_object('person', public.social_person(author), 'seen', all_seen, 'stories', stories) order by author = p_user desc, all_seen, latest desc), '[]'::jsonb)
  from (select author, bool_and(seen or author = p_user) as all_seen, max(created_at) as latest,
      jsonb_agg(jsonb_build_object('id', id, 'photo', photo, 'body', body, 'tone', tone, 'audience', audience, 'createdAt', created_at, 'seen', seen, 'liked', liked)
        || case when author = p_user then jsonb_build_object('views', (select count(*) from public.social_story_views w where w.story_id = visible.id)) else '{}'::jsonb end order by created_at) as stories
    from visible group by author) people;
$$;

create or replace function public.social_see_story(p_user uuid, p_story uuid, p_liked boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_author uuid;
begin
  perform public.social_require_profile(p_user);
  select author into v_author from public.social_stories where id = p_story and expires_at > now() and hidden_at is null and public.social_can_see(p_user, author, audience);
  if v_author is null then raise exception 'STORY_NOT_FOUND'; end if;
  if v_author = p_user then return; end if;
  insert into public.social_story_views (story_id, viewer, liked) values (p_story, p_user, coalesce(p_liked, false))
  on conflict (story_id, viewer) do update set liked = coalesce(p_liked, social_story_views.liked);
  if p_liked then perform public.social_notify(v_author, p_user, 'story_like', p_story); end if;
end $$;

create or replace function public.social_story_viewers(p_user uuid, p_story uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.social_stories where id = p_story and author = p_user) then raise exception 'STORY_NOT_FOUND'; end if;
  return coalesce((select jsonb_agg(public.social_person(viewer) || jsonb_build_object('liked', liked) order by liked desc, seen_at desc) from public.social_story_views where story_id = p_story and not public.social_blocked(p_user, viewer)), '[]'::jsonb);
end $$;

-- ---------- Mensajes ----------

create or replace function public.social_message_json(p_user uuid, p_message public.social_messages) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_message.id, 'mine', p_message.sender = p_user, 'createdAt', p_message.created_at, 'deleted', p_message.deleted_at is not null)
    || case when p_message.deleted_at is not null then '{}'::jsonb else jsonb_build_object(
      'body', p_message.body, 'photo', p_message.photo,
      'ref', case
        when p_message.ref->>'type' = 'post' then jsonb_build_object('type', 'post', 'id', p_message.ref->>'id', 'post', (
          select jsonb_build_object('author', public.social_person(p.author), 'body', left(p.body, 140), 'photo', p.photos[1], 'card', p.card) from public.social_posts p
          where p.id = (p_message.ref->>'id')::uuid and p.hidden_at is null and public.social_can_see(p_user, p.author, p.audience)))
        when p_message.ref is not null then jsonb_build_object('type', p_message.ref->>'type') end,
      'replyTo', (select jsonb_build_object('id', r.id, 'mine', r.sender = p_user, 'body', case when r.deleted_at is null then left(r.body, 140) else '' end, 'hasPhoto', r.photo is not null and r.deleted_at is null, 'deleted', r.deleted_at is not null) from public.social_messages r where r.id = p_message.reply_to),
      'reactions', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'mine', x.user_id = p_user)) from public.social_message_reactions x where x.message_id = p_message.id), '[]'::jsonb)) end;
$$;

create or replace function public.social_send_message(p_user uuid, p_other uuid, p_message jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages; v_id uuid := (p_message->>'id')::uuid; v_reply uuid := (p_message->>'replyTo')::uuid; v_ref jsonb := nullif(p_message->'ref', 'null'::jsonb);
begin
  perform public.social_require_profile(p_user);
  if not public.social_are_friends(p_user, p_other) then raise exception 'CHAT_CLOSED'; end if;
  -- El teléfono pone el id: reintentar sin conexión no duplica el mensaje.
  select * into v_row from public.social_messages where id = v_id;
  if v_row.id is not null then
    if v_row.sender <> p_user or v_row.recipient <> p_other then raise exception 'MESSAGE_NOT_FOUND'; end if;
    return public.social_message_json(p_user, v_row);
  end if;
  if v_reply is not null and not exists (select 1 from public.social_messages where id = v_reply and p_user in (sender, recipient) and p_other in (sender, recipient)) then v_reply := null; end if;
  if v_ref->>'type' = 'post' then perform public.social_visible_post(p_user, (v_ref->>'id')::uuid); end if;
  insert into public.social_messages (id, sender, recipient, body, photo, ref, reply_to)
  values (v_id, p_user, p_other, coalesce(p_message->>'body', ''), p_message->>'photo', v_ref, v_reply) returning * into v_row;
  insert into public.social_chat_state (user_id, other, read_at) values (p_user, p_other, v_row.created_at)
  on conflict (user_id, other) do update set read_at = greatest(social_chat_state.read_at, excluded.read_at);
  perform public.social_notify(p_other, p_user, 'message', v_row.id, coalesce(nullif(v_row.body, ''), case when v_row.photo is not null then '#photo' else '#post' end));
  return public.social_message_json(p_user, v_row);
end $$;

create or replace function public.social_chat(p_user uuid, p_other uuid, p_before timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_cleared timestamptz;
begin
  if public.social_blocked(p_user, p_other) or not exists (select 1 from public.social_profiles where user_id = p_other) then raise exception 'FRIEND_NOT_FOUND'; end if;
  v_cleared := coalesce((select cleared_at from public.social_chat_state where user_id = p_user and other = p_other), 'epoch');
  return jsonb_build_object('person', public.social_person(p_other), 'open', public.social_are_friends(p_user, p_other),
    'muted', coalesce((select muted from public.social_chat_state where user_id = p_user and other = p_other), false),
    'readAt', (select read_at from public.social_chat_state where user_id = p_other and other = p_user),
    'messages', coalesce((select jsonb_agg(public.social_message_json(p_user, m) order by m.created_at) from (
      select * from public.social_messages where least(sender, recipient) = least(p_user, p_other) and greatest(sender, recipient) = greatest(p_user, p_other)
        and created_at > v_cleared and (p_before is null or created_at < p_before) order by created_at desc limit 40) m), '[]'::jsonb));
end $$;

create or replace function public.social_read_chat(p_user uuid, p_other uuid, p_at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare v_until timestamptz := least(p_at, clock_timestamp()); v_before timestamptz;
begin
  if not exists (select 1 from public.social_profiles where user_id = p_other) then return; end if;
  select read_at into v_before from public.social_chat_state where user_id = p_user and other = p_other;
  insert into public.social_chat_state (user_id, other, read_at) values (p_user, p_other, v_until)
  on conflict (user_id, other) do update set read_at = greatest(social_chat_state.read_at, excluded.read_at);
  delete from public.social_notices where user_id = p_user and actor = p_other and kind = 'message' and created_at <= v_until + interval '1 second';
  if exists (select 1 from public.social_messages where sender = p_other and recipient = p_user and created_at > coalesce(v_before, 'epoch') and created_at <= v_until) then
    perform public.social_signal(p_other, 'chat', jsonb_build_object('actor', p_user));
  end if;
end $$;

create or replace function public.social_chats(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with last as (
    select distinct on (other) other, m.id, m.created_at from (
      select case when sender = p_user then recipient else sender end as other, * from public.social_messages where p_user in (sender, recipient)) m
    where m.created_at > coalesce((select cleared_at from public.social_chat_state s where s.user_id = p_user and s.other = m.other), 'epoch')
      and not public.social_blocked(p_user, m.other)
    order by other, m.created_at desc)
  select coalesce(jsonb_agg(jsonb_build_object('person', public.social_person(l.other), 'last', public.social_message_json(p_user, m), 'muted', coalesce(s.muted, false),
      'readAt', (select read_at from public.social_chat_state t where t.user_id = l.other and t.other = p_user),
      'unread', (select count(*) from public.social_messages u where u.sender = l.other and u.recipient = p_user and u.deleted_at is null and u.created_at > greatest(coalesce(s.read_at, 'epoch'), coalesce(s.cleared_at, 'epoch')))) order by l.created_at desc), '[]'::jsonb)
  from last l join public.social_messages m on m.id = l.id left join public.social_chat_state s on s.user_id = p_user and s.other = l.other;
$$;

create or replace function public.social_react(p_user uuid, p_message uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages;
begin
  select * into v_row from public.social_messages where id = p_message and p_user in (sender, recipient) and deleted_at is null;
  if v_row.id is null or public.social_blocked(v_row.sender, v_row.recipient) then raise exception 'MESSAGE_NOT_FOUND'; end if;
  if p_kind is null then delete from public.social_message_reactions where message_id = p_message and user_id = p_user;
  else insert into public.social_message_reactions (message_id, user_id, kind) values (p_message, p_user, p_kind) on conflict (message_id, user_id) do update set kind = excluded.kind; end if;
  perform public.social_signal(case when v_row.sender = p_user then v_row.recipient else v_row.sender end, 'chat', jsonb_build_object('actor', p_user));
end $$;

create or replace function public.social_delete_message(p_user uuid, p_message uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages;
begin
  select * into v_row from public.social_messages where id = p_message and sender = p_user and deleted_at is null for update;
  if v_row.id is null then raise exception 'MESSAGE_NOT_FOUND'; end if;
  update public.social_messages set deleted_at = now(), body = '', photo = null, ref = null where id = p_message;
  delete from public.social_message_reactions where message_id = p_message;
  delete from public.social_notices where kind = 'message' and entity = p_message;
  perform public.social_signal(v_row.recipient, 'chat', jsonb_build_object('actor', p_user));
  return array_remove(array[v_row.photo], null);
end $$;

create or replace function public.social_chat_options(p_user uuid, p_other uuid, p_muted boolean, p_clear boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.social_profiles where user_id = p_other) then raise exception 'FRIEND_NOT_FOUND'; end if;
  insert into public.social_chat_state (user_id, other, muted, cleared_at) values (p_user, p_other, coalesce(p_muted, false), case when p_clear then clock_timestamp() else 'epoch' end)
  on conflict (user_id, other) do update set muted = coalesce(p_muted, social_chat_state.muted), cleared_at = case when p_clear then clock_timestamp() else social_chat_state.cleared_at end;
  if p_clear then delete from public.social_notices where user_id = p_user and actor = p_other and kind = 'message'; end if;
end $$;

-- ---------- Avisos ----------

create or replace function public.social_notice_json(p_notice public.social_notices) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_notice.id, 'kind', p_notice.kind, 'actor', public.social_person(p_notice.actor), 'entity', p_notice.entity, 'extra', p_notice.extra, 'createdAt', p_notice.created_at, 'read', p_notice.read_at is not null);
$$;

create or replace function public.social_activity_list(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.social_notice_json(n) order by n.created_at desc), '[]'::jsonb)
  from (select * from public.social_notices where user_id = p_user and kind <> 'message' and not public.social_blocked(p_user, actor) order by created_at desc limit 80) n;
$$;

create or replace function public.social_read_notices(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.social_notices set read_at = now(), delivered_at = coalesce(delivered_at, now()) where user_id = p_user and kind <> 'message' and read_at is null;
  delete from public.social_notices where user_id = p_user and created_at < now() - interval '90 days';
end $$;

create or replace function public.social_counts(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'notices', (select count(*) from public.social_notices where user_id = p_user and kind <> 'message' and read_at is null),
    'chats', (select count(distinct m.sender) from public.social_messages m left join public.social_chat_state s on s.user_id = p_user and s.other = m.sender
      where m.recipient = p_user and m.deleted_at is null and m.created_at > greatest(coalesce(s.read_at, 'epoch'), coalesce(s.cleared_at, 'epoch')) and not public.social_blocked(p_user, m.sender)));
$$;

-- Toma lo pendiente una sola vez, sin importar por dónde se muestre. Lo que
-- lleva más de un día esperando ya no interrumpe: queda en la bandeja.
create or replace function public.social_claim_notices(p_user uuid) returns jsonb
language sql security definer set search_path = public as $$
  with taken as (
    update public.social_notices set delivered_at = now() where id in (
      select id from public.social_notices where user_id = p_user and delivered_at is null for update skip locked)
    returning *)
  select coalesce(jsonb_agg(public.social_notice_json(row(t.*)::public.social_notices) order by t.created_at), '[]'::jsonb) from taken t where t.created_at > now() - interval '1 day' and t.read_at is null;
$$;

create or replace function public.social_inbox_register(p_user uuid, p_hash text, p_english boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.social_inbox_tokens (token_hash, user_id, english) values (p_hash, p_user, p_english);
  delete from public.social_inbox_tokens where user_id = p_user and token_hash not in (select token_hash from public.social_inbox_tokens where user_id = p_user order by used_at desc limit 6);
end $$;

create or replace function public.social_inbox_user(p_hash text) returns jsonb
language sql security definer set search_path = public as $$
  update public.social_inbox_tokens set used_at = now() where token_hash = p_hash and used_at > now() - interval '60 days'
  returning jsonb_build_object('userId', user_id, 'english', english);
$$;

create or replace function public.social_inbox_revoke(p_hash text) returns void
language sql security definer set search_path = public as $$ delete from public.social_inbox_tokens where token_hash = p_hash; $$;

-- ---------- Reportar y bloquear ----------

create or replace function public.social_report(p_user uuid, p_type text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_text text;
begin
  perform public.social_require_profile(p_user);
  if p_type = 'post' then select author, body into v_author, v_text from public.social_posts where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'comment' then select c.author, c.body into v_author, v_text from public.social_comments c join public.social_posts p on p.id = c.post_id where c.id = p_id and public.social_can_see(p_user, p.author, p.audience);
  elsif p_type = 'story' then select author, body into v_author, v_text from public.social_stories where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'message' then select sender, body into v_author, v_text from public.social_messages where id = p_id and recipient = p_user;
  end if;
  if v_author is null or v_author = p_user then raise exception 'POST_NOT_FOUND'; end if;
  if not exists (select 1 from public.social_reports where reporter = p_user and content_id = p_id) then
    insert into public.social_reports (reporter, reported, reported_username, reason, content_type, content_id, excerpt)
    values (p_user, v_author, (select username from public.social_profiles where user_id = v_author), p_reason, p_type, p_id, left(v_text, 300));
  end if;
  insert into public.social_hidden (user_id, content_id) values (p_user, p_id) on conflict do nothing;
  -- Tres personas distintas lo sacan de la vista mientras se revisa.
  if (select count(distinct reporter) from public.social_reports where content_id = p_id) >= 3 then
    update public.social_posts set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.social_comments set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.social_stories set hidden_at = coalesce(hidden_at, now()) where id = p_id;
  end if;
end $$;

-- Ahora también se puede bloquear a quien sólo se vio por un perfil o comentario.
create or replace function public.social_block(p_user uuid, p_other uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_username text;
begin
  perform public.social_require_profile(p_user);
  select username into v_username from public.social_profiles where user_id = p_other;
  if v_username is null or p_user = p_other then raise exception 'FRIEND_NOT_FOUND'; end if;
  insert into public.social_blocks (blocker, blocked) values (p_user, p_other) on conflict do nothing;
  if p_reason is not null then
    insert into public.social_reports (reporter, reported, reported_username, reason) values (p_user, p_other, v_username, p_reason);
  end if;
  perform public.social_remove_friend(p_user, p_other);
  delete from public.social_follows where (follower = p_user and followee = p_other) or (follower = p_other and followee = p_user);
  delete from public.social_notices where (user_id = p_user and actor = p_other) or (user_id = p_other and actor = p_user);
  delete from public.social_cheers where sender = p_other and recipient = p_user;
  delete from public.social_challenge_members mine
  where mine.user_id = p_user and exists (select 1 from public.social_challenge_members theirs where theirs.challenge_id = mine.challenge_id and theirs.user_id = p_other);
end $$;

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'social\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;

-- ---------- Canales en vivo ----------

-- user:<id> sólo lo escucha su dueño. chat:<a>:<b> es para «escribiendo» y sólo
-- entran esas dos personas mientras sean amigas.
create or replace function public.social_can_join(p_topic text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_parts text[] := string_to_array(p_topic, ':');
begin
  if v_me is null then return false; end if;
  if v_parts[1] <> 'chat' or cardinality(v_parts) <> 3 then return false; end if;
  return v_me::text in (v_parts[2], v_parts[3]) and public.social_are_friends(v_parts[2]::uuid, v_parts[3]::uuid);
exception when others then return false;
end $$;
revoke all on function public.social_can_join(text) from public, anon;
grant execute on function public.social_can_join(text) to authenticated;

do $$ begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists vitamate_social_listen on realtime.messages';
    execute 'create policy vitamate_social_listen on realtime.messages for select to authenticated using (realtime.topic() = ''user:'' || (select auth.uid())::text or public.social_can_join(realtime.topic()))';
    execute 'drop policy if exists vitamate_social_typing on realtime.messages';
    execute 'create policy vitamate_social_typing on realtime.messages for insert to authenticated with check (extension = ''broadcast'' and public.social_can_join(realtime.topic()))';
  end if;
end $$;

-- ---------- VITACOACH ----------

-- Cuándo se limpió la conversación y cuándo se pidió olvidar, para que otro
-- teléfono no lo devuelva al sincronizar.
alter table public.coach_threads
  add column if not exists cleared_at timestamptz,
  add column if not exists forgotten_at timestamptz;
