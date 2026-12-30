-- VITAMATE 0030: archivo de historias y publicaciones, momentos del día y rachas entre amistades.
-- Se puede ejecutar más de una vez.

-- ---------- Archivo ----------

-- Lo archivado tiene su propia audiencia: nadie más que quien lo hizo. Todas las lecturas pasan por
-- social_can_see, así que ninguna pantalla puede enseñarlo por descuido.
alter table public.social_posts add column if not exists archived_from text;
alter table public.social_posts add column if not exists archived_at timestamptz;
alter table public.social_stories add column if not exists archived_from text;
alter table public.social_stories add column if not exists archived_at timestamptz;
alter table public.social_posts drop constraint if exists social_posts_audience_check;
alter table public.social_posts add constraint social_posts_audience_check check (audience in ('everyone', 'followers', 'friends', 'close', 'archived'));
alter table public.social_stories drop constraint if exists social_stories_audience_check;
alter table public.social_stories add constraint social_stories_audience_check check (audience in ('followers', 'friends', 'close', 'archived'));
create index if not exists social_posts_archived_idx on public.social_posts (author, archived_at desc) where audience = 'archived';
create index if not exists social_stories_kept_idx on public.social_stories (author, created_at desc);
-- Guardar las historias al vencer se puede apagar.
alter table public.social_profiles add column if not exists keep_stories boolean not null default true;

create or replace function public.social_can_see(p_viewer uuid, p_author uuid, p_audience text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_viewer = p_author or (not public.social_blocked(p_viewer, p_author) and case
    when p_audience = 'archived' then false
    when p_audience = 'everyone' then true
    when p_audience = 'close' then public.social_are_friends(p_viewer, p_author) and exists (select 1 from public.social_close_friends where owner = p_author and person = p_viewer)
    else public.social_are_friends(p_viewer, p_author)
      or (p_audience = 'followers' and (
        exists (select 1 from public.social_profiles where user_id = p_author and is_open)
        or exists (select 1 from public.social_follows where follower = p_viewer and followee = p_author))) end);
$$;

create or replace function public.social_post_json(p_user uuid, p_post uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'author', public.social_person(p.author), 'body', p.body, 'photos', to_jsonb(p.photos), 'card', p.card, 'audience', coalesce(p.archived_from, p.audience), 'createdAt', p.created_at,
    'ratio', p.ratio, 'edited', p.edited_at is not null,
    'likes', (select count(*) from public.social_post_likes l where l.post_id = p.id),
    'liked', exists (select 1 from public.social_post_likes l where l.post_id = p.id and l.user_id = p_user),
    'saved', exists (select 1 from public.social_saves s where s.post_id = p.id and s.user_id = p_user),
    'comments', (select count(*) from public.social_visible_comments(p_user, p.id)))
    || case when p.music is not null then jsonb_strip_nulls(jsonb_build_object('music', public.social_music_json(p.music))) else '{}'::jsonb end
    || case when p.video is not null then jsonb_build_object('video', p.video, 'videoSeconds', p.video_seconds, 'views', (select count(*) from public.social_reel_views v where v.post_id = p.id)) else '{}'::jsonb end
    || case when p.audience = 'archived' then '{"archived": true}'::jsonb else '{}'::jsonb end
  from public.social_posts p where p.id = p_post;
$$;

create or replace function public.social_feed(p_user uuid, p_author uuid, p_before timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.social_post_json(p_user, id) order by created_at desc, id desc), '[]'::jsonb)
  from (select p.id, p.created_at from public.social_posts p
    where p.audience <> 'archived' and (p.hidden_at is null or p.author = p_user) and (p_before is null or p.created_at < p_before)
      and case when p_author is not null then p.author = p_author
        else p.author = p_user or p.author in (select followee from public.social_follows where follower = p_user) end
      and public.social_can_see(p_user, p.author, p.audience)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = p.id)
    order by p.created_at desc, p.id desc limit 20) page;
$$;

create or replace function public.social_saved_posts(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.social_post_json(p_user, id) order by saved_at desc), '[]'::jsonb)
  from (select p.id, s.created_at as saved_at from public.social_saves s join public.social_posts p on p.id = s.post_id
    where s.user_id = p_user and p.audience <> 'archived' and (p.hidden_at is null or p.author = p_user) and public.social_can_see(p_user, p.author, p.audience)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = p.id)
    order by s.created_at desc limit 100) page;
$$;

create or replace function public.social_reels(p_user uuid, p_skip uuid[], p_first uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with followed as (select followee from public.social_follows where follower = p_user),
  recent as (
    select p.id, p.author, p.created_at, p.author in (select followee from followed) as known from public.social_posts p
    where p.video is not null and p.audience <> 'archived' and p.hidden_at is null and not p.id = any(coalesce(p_skip, '{}')) and p.id is distinct from p_first
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id in (p.id, p.author))
      and not exists (select 1 from public.social_reel_views w where w.post_id = p.id and w.viewer = p_user and w.skipped)
      and public.social_can_see(p_user, p.author, p.audience)
    order by p.created_at desc limit 300),
  scored as (
    select r.*, case when r.known then 2.5 else 0 end + ln(1 + (select count(*) from public.social_post_likes where post_id = r.id) * 2 + (select count(*) from public.social_visible_comments(p_user, r.id)) * 3)
      - extract(epoch from now() - r.created_at) / 86400 * .12 - case when exists (select 1 from public.social_reel_views where post_id = r.id and viewer = p_user) then 8 else 0 end
      - case when r.author = p_user then 4 else 0 end + random() * .8 as score from recent r),
  -- La misma persona no ocupa toda la pantalla.
  mixed as (select *, score - (row_number() over (partition by author order by score desc) - 1) * .9 as final from scored),
  page as (
    select p_first as id, 1e9::double precision as final where p_first is not null and exists (select 1 from public.social_posts p where p.id = p_first and p.video is not null and (p.hidden_at is null or p.author = p_user) and public.social_can_see(p_user, p.author, p.audience))
    union all (select id, final from mixed order by final desc limit 8))
  select coalesce(jsonb_agg(public.social_post_json(p_user, id) || jsonb_build_object('following', (select author = p_user or author in (select followee from followed) from public.social_posts where social_posts.id = page.id)) order by final desc), '[]'::jsonb) from page;
$$;

create or replace function public.social_edit_post(p_user uuid, p_post uuid, p_body text, p_audience text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update public.social_posts set body = p_body, audience = p_audience, edited_at = case when body is distinct from p_body then now() else edited_at end
  where id = p_post and author = p_user and audience <> 'archived' and (p_body <> '' or cardinality(photos) > 0 or card is not null);
  if not found then raise exception 'POST_NOT_FOUND'; end if;
  return public.social_post_json(p_user, p_post);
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
      'posts', (select count(*) from public.social_posts p where author = p_other and audience <> 'archived' and hidden_at is null and (p_user = p_other or public.social_can_see(p_user, p_other, p.audience))),
      'memberSince', (select created_at from auth.users where id = p_other))
    || case when p_user = p_other then jsonb_build_object('quiet', v_row.quiet, 'searchable', v_row.searchable, 'keepStories', v_row.keep_stories)
        || case when public.social_can_verify(p_user) then '{"canVerify": true}'::jsonb else '{}'::jsonb end
      else public.social_common(p_user, p_other) || case when v_friend then jsonb_strip_nulls(jsonb_build_object('together', public.social_streak(p_user, p_other))) else '{}'::jsonb end end
    || case when v_friend and v_row.sharing then public.social_activity(p_other, p_today) else '{}'::jsonb end;
end $$;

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
    keep_stories = case when p_changes ? 'keepStories' then (p_changes->>'keepStories')::boolean else keep_stories end,
    quiet = case when p_changes ? 'quiet' then array(select jsonb_array_elements_text(p_changes->'quiet')) else quiet end,
    updated_at = now()
  where user_id = p_user;
  -- Devuelve la foto que dejó de usarse, para borrarla del almacén.
  return case when p_changes ? 'avatar' and v_old is distinct from p_changes->>'avatar' then v_old end;
end $$;

create or replace function public.social_story_rail(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with visible as (
    select s.*, v.viewer is not null as seen, coalesce(v.liked, false) as liked
    from public.social_stories s left join public.social_story_views v on v.story_id = s.id and v.viewer = p_user
    where s.expires_at > now() and s.audience <> 'archived' and (s.hidden_at is null or s.author = p_user)
      and (s.author = p_user or s.author in (select followee from public.social_follows where follower = p_user))
      and public.social_can_see(p_user, s.author, s.audience)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = s.id)
      -- Una publicación compartida sólo la ve quien podría ver la original, y deja de verse si su autor la quitó.
      and (not exists (select 1 from jsonb_array_elements(coalesce(s.media->'stickers', '[]'::jsonb)) k left join public.social_posts p on p.id = (k->>'postId')::uuid
        where k->>'type' = 'post' and (p.id is null or p.hidden_at is not null or not public.social_can_see(p_user, p.author, p.audience)))))
  select coalesce(jsonb_agg(jsonb_build_object('person', public.social_person(author), 'seen', all_seen, 'stories', stories) order by author = p_user desc, all_seen, latest desc), '[]'::jsonb)
  from (select author, bool_and(seen or author = p_user) as all_seen, max(created_at) as latest,
      jsonb_agg(jsonb_build_object('id', id, 'photo', photo, 'body', body, 'tone', tone, 'audience', audience, 'createdAt', created_at, 'seen', seen, 'liked', liked, 'media', case when media ? 'music' then media || jsonb_build_object('music', public.social_music_json(media->'music')) else media end)
        || case when jsonb_array_length(coalesce(media->'stickers', '[]'::jsonb)) > 0 then jsonb_build_object('results', public.social_story_results(p_user, id, author)) else '{}'::jsonb end
        || case when author = p_user then jsonb_build_object('views', (select count(*) from public.social_story_views w where w.story_id = visible.id)) else '{}'::jsonb end order by created_at) as stories
    from visible group by author) people;
$$;

create or replace function public.social_see_story(p_user uuid, p_story uuid, p_liked boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_author uuid;
begin
  perform public.social_require_profile(p_user);
  select author into v_author from public.social_stories where id = p_story and expires_at > now() and audience <> 'archived' and hidden_at is null and public.social_can_see(p_user, author, audience);
  if v_author is null then raise exception 'STORY_NOT_FOUND'; end if;
  if v_author = p_user then return; end if;
  insert into public.social_story_views (story_id, viewer, liked) values (p_story, p_user, coalesce(p_liked, false))
  on conflict (story_id, viewer) do update set liked = coalesce(p_liked, social_story_views.liked);
  if p_liked then perform public.social_notify(v_author, p_user, 'story_like', p_story); end if;
end $$;

-- Al vencer, la historia deja de verse y se queda en el archivo de quien la hizo, salvo que haya apagado guardarlas.
create or replace function public.social_purge_stories(p_user uuid) returns text[]
language sql security definer set search_path = public as $$
  with gone as (
    delete from public.social_stories where id in (
      select s.id from public.social_stories s join public.social_profiles a on a.user_id = s.author where s.expires_at < now() - interval '1 hour' and not a.keep_stories and s.audience <> 'archived'
        order by s.author = p_user desc, s.expires_at limit 100 for update of s skip locked)
    returning photo, media)
  select coalesce(array_agg(file), '{}') from gone, unnest(public.social_story_files(photo, media)) file;
$$;

create or replace function public.social_archive_post(p_user uuid, p_post uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_on then update public.social_posts set archived_from = audience, archived_at = now(), audience = 'archived' where id = p_post and author = p_user and audience <> 'archived';
  else update public.social_posts set audience = coalesce(archived_from, 'friends'), archived_from = null, archived_at = null where id = p_post and author = p_user and audience = 'archived'; end if;
  if not found and not exists (select 1 from public.social_posts where id = p_post and author = p_user) then raise exception 'POST_NOT_FOUND'; end if;
  -- Un aviso no debe llevar a algo que ya no se ve.
  if p_on then delete from public.social_notices where entity = p_post and user_id <> p_user and kind in ('like', 'comment', 'reply', 'comment_like', 'mention'); end if;
end $$;

create or replace function public.social_archive_story(p_user uuid, p_story uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_on then update public.social_stories set archived_from = audience, archived_at = now(), audience = 'archived' where id = p_story and author = p_user and audience <> 'archived';
  -- Sólo vuelve a verse si aún no pasan sus 24 horas.
  else update public.social_stories set audience = coalesce(archived_from, 'friends'), archived_from = null, archived_at = null where id = p_story and author = p_user and audience = 'archived' and expires_at > now(); end if;
  if not found and (not p_on or not exists (select 1 from public.social_stories where id = p_story and author = p_user)) then raise exception 'STORY_NOT_FOUND'; end if;
  if p_on then delete from public.social_notices where entity = p_story and user_id <> p_user and kind in ('story_mention', 'story_answer'); end if;
end $$;

create or replace function public.social_story_kept(p_user uuid, p_story public.social_stories) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_story.id, 'photo', p_story.photo, 'body', p_story.body, 'tone', p_story.tone, 'audience', coalesce(p_story.archived_from, p_story.audience), 'createdAt', p_story.created_at, 'seen', true, 'liked', false,
    'media', case when p_story.media ? 'music' then p_story.media || jsonb_build_object('music', public.social_music_json(p_story.media->'music')) else p_story.media end,
    'views', (select count(*) from public.social_story_views where story_id = p_story.id), 'restorable', p_story.audience = 'archived' and p_story.expires_at > now())
    || case when jsonb_array_length(coalesce(p_story.media->'stickers', '[]'::jsonb)) > 0 then jsonb_build_object('results', public.social_story_results(p_user, p_story.id, p_user)) else '{}'::jsonb end;
$$;

-- Cada página trae hasta 60; `p_before` es la fecha del último elemento recibido.
create or replace function public.social_archive(p_user uuid, p_kind text, p_before timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if p_kind = 'stories' then
    return coalesce((select jsonb_agg(public.social_story_kept(p_user, s) order by s.created_at desc) from (
      select * from public.social_stories where author = p_user and (audience = 'archived' or expires_at <= now()) and (p_before is null or created_at < p_before) order by created_at desc limit 60) s), '[]'::jsonb);
  elsif p_kind = 'posts' then
    return coalesce((select jsonb_agg(public.social_post_json(p_user, p.id) || jsonb_build_object('archivedAt', p.archived_at) order by p.archived_at desc) from (
      select id, archived_from, archived_at from public.social_posts where author = p_user and audience = 'archived' and (p_before is null or archived_at < p_before) order by archived_at desc limit 60) p), '[]'::jsonb);
  end if;
  return coalesce((select jsonb_agg(public.social_moment_json(p_user, m) order by m.created_at desc) from (
    select * from public.social_moments where author = p_user and (p_before is null or created_at < p_before) order by created_at desc limit 60) m), '[]'::jsonb);
end $$;

-- Borra para siempre, por tandas; se repite mientras devuelva `more`.
-- Con `p_ids` sólo esos.
create or replace function public.social_archive_clear(p_user uuid, p_kind text, p_ids uuid[] default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ids uuid[]; v_files text[] := '{}';
begin
  if p_kind = 'stories' then
    select array_agg(id) into v_ids from (select id from public.social_stories where author = p_user and (audience = 'archived' or expires_at <= now()) and (p_ids is null or id = any(p_ids)) limit 200) x;
    select coalesce(array_agg(file), '{}') into v_files from public.social_stories, unnest(public.social_story_files(photo, media)) file where id = any(v_ids);
    delete from public.social_stories where id = any(v_ids);
  elsif p_kind = 'posts' then
    select array_agg(id) into v_ids from (select id from public.social_posts where author = p_user and audience = 'archived' and (p_ids is null or id = any(p_ids)) limit 200) x;
    select coalesce(array_agg(file), '{}') into v_files from public.social_posts, unnest(array_remove(photos || video, null)) file where id = any(v_ids);
    delete from public.social_posts where id = any(v_ids);
  elsif p_kind = 'moments' then
    select array_agg(id) into v_ids from (select id from public.social_moments where author = p_user and (p_ids is null or id = any(p_ids)) limit 200) x;
    select coalesce(array_agg(file), '{}') into v_files from public.social_moments, unnest(array[photo, front]) file where id = any(v_ids) and file is not null;
    delete from public.social_moments where id = any(v_ids);
  end if;
  delete from public.social_notices where entity = any(v_ids);
  return jsonb_build_object('files', to_jsonb(v_files), 'more', coalesce(cardinality(v_ids), 0) = 200);
end $$;

-- ---------- Momentos ----------

-- Uno por día: la cámara de atrás y la de enfrente, sin elegir del álbum.
create table if not exists public.social_moments (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references public.social_profiles(user_id) on delete cascade,
  day date not null,
  photo text not null,
  front text,
  body text not null default '' check (char_length(body) <= 140),
  audience text not null default 'friends' check (audience in ('friends', 'close')),
  late integer check (late between 0 and 1440),
  created_at timestamptz not null default now(),
  hidden_at timestamptz,
  unique (author, day)
);
create index if not exists social_moments_recent_idx on public.social_moments (author, created_at desc);
create table if not exists public.social_moment_reactions (
  moment_id uuid not null references public.social_moments(id) on delete cascade,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  kind text not null check (kind in ('heart', 'strong', 'fire', 'like', 'happy')),
  created_at timestamptz not null default now(),
  primary key (moment_id, user_id)
);
create index if not exists social_moment_reactions_user_idx on public.social_moment_reactions (user_id);

create or replace function public.social_moment_json(p_user uuid, p_moment public.social_moments) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_moment.id, 'person', public.social_person(p_moment.author), 'mine', p_moment.author = p_user, 'day', p_moment.day, 'photo', p_moment.photo, 'front', p_moment.front, 'body', p_moment.body, 'audience', p_moment.audience, 'late', p_moment.late, 'createdAt', p_moment.created_at,
    'reactions', coalesce((select jsonb_agg(jsonb_build_object('person', public.social_person(r.user_id), 'kind', r.kind, 'mine', r.user_id = p_user) order by r.created_at) from public.social_moment_reactions r where r.moment_id = p_moment.id and not public.social_blocked(p_user, r.user_id)), '[]'::jsonb));
$$;

-- Días seguidos con momento. Un día perdido por semana no la rompe.
create or replace function public.social_moment_streak(p_user uuid, p_today date) returns integer
language plpgsql stable security definer set search_path = public as $$
declare v_day date; v_expected date := p_today; v_count integer := 0; v_rest date;
begin
  -- Hoy todavía no termina: no tenerlo no es perderlo.
  if not exists (select 1 from public.social_moments where author = p_user and day = p_today) then v_expected := p_today - 1; end if;
  for v_day in select day from public.social_moments where author = p_user and day <= p_today order by day desc limit 1000 loop
    if v_day = v_expected - 1 and (v_rest is null or v_rest - v_expected >= 7) then v_rest := v_expected; v_expected := v_day; end if;
    exit when v_day <> v_expected;
    v_count := v_count + 1;
    v_expected := v_day - 1;
  end loop;
  return v_count;
end $$;

create or replace function public.social_moments_today(p_user uuid, p_today date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_mine public.social_moments; v_shared boolean;
begin
  select * into v_mine from public.social_moments where author = p_user and day = p_today;
  v_shared := exists (select 1 from public.social_moments where author = p_user and created_at > now() - interval '24 hours');
  return jsonb_build_object('mine', case when v_mine.id is not null then public.social_moment_json(p_user, v_mine) end, 'streak', public.social_moment_streak(p_user, p_today),
    -- Quien todavía no comparte el suyo sabe quién ya lo hizo, pero no recibe las fotos.
    'moments', coalesce((select jsonb_agg(case when v_shared then public.social_moment_json(p_user, m) else jsonb_build_object('id', m.id, 'person', public.social_person(m.author), 'mine', false, 'locked', true, 'createdAt', m.created_at) end order by m.created_at desc) from (
      select x.* from public.social_friendships f join public.social_moments x on x.author = case when f.requester = p_user then f.addressee else f.requester end
      where f.status = 'accepted' and p_user in (f.requester, f.addressee) and x.created_at > now() - interval '24 hours' and x.hidden_at is null and public.social_can_see(p_user, x.author, x.audience)
        and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = x.id)
      order by x.created_at desc limit 100) m), '[]'::jsonb),
    'memories', public.social_memories(p_user, p_today));
end $$;

create or replace function public.social_create_moment(p_user uuid, p_moment jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.social_moments; v_day date := (p_moment->>'day')::date;
begin
  perform public.social_require_profile(p_user);
  -- El día es el del teléfono, y no puede alejarse más de uno del real.
  if v_day is null or abs(v_day - current_date) > 1 then raise exception 'MOMENT_DAY'; end if;
  insert into public.social_moments (author, day, photo, front, body, audience, late)
  values (p_user, v_day, p_moment->>'photo', p_moment->>'front', coalesce(p_moment->>'body', ''), coalesce(p_moment->>'audience', 'friends'), (p_moment->>'late')::integer)
  on conflict (author, day) do nothing returning * into v_row;
  if v_row.id is null then raise exception 'MOMENT_DONE'; end if;
  return public.social_moment_json(p_user, v_row);
end $$;

create or replace function public.social_delete_moment(p_user uuid, p_moment uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_files text[];
begin
  delete from public.social_moments where id = p_moment and author = p_user returning array_remove(array[photo, front], null) into v_files;
  if v_files is null then raise exception 'MOMENT_NOT_FOUND'; end if;
  delete from public.social_notices where entity = p_moment and kind = 'moment_reaction';
  return v_files;
end $$;

create or replace function public.social_react_moment(p_user uuid, p_moment uuid, p_kind text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_author uuid;
begin
  select author into v_author from public.social_moments where id = p_moment and hidden_at is null and author <> p_user and created_at > now() - interval '48 hours' and public.social_can_see(p_user, author, audience)
    and exists (select 1 from public.social_moments o where o.author = p_user and o.created_at > now() - interval '48 hours');
  if v_author is null then raise exception 'MOMENT_NOT_FOUND'; end if;
  if p_kind is null then delete from public.social_moment_reactions where moment_id = p_moment and user_id = p_user; return null; end if;
  insert into public.social_moment_reactions (moment_id, user_id, kind) values (p_moment, p_user, p_kind) on conflict (moment_id, user_id) do update set kind = excluded.kind;
  -- Cambiar de reacción no vuelve a avisar.
  if not exists (select 1 from public.social_notices where user_id = v_author and actor = p_user and kind = 'moment_reaction' and entity = p_moment) then perform public.social_notify(v_author, p_user, 'moment_reaction', p_moment, p_kind); end if;
  return v_author;
end $$;

-- Lo que se publicó un día como hoy: hace un mes, seis meses o cualquier año.
create or replace function public.social_memories(p_user uuid, p_today date) returns jsonb
language sql stable security definer set search_path = public as $$
  with days as (select (p_today - make_interval(months => n))::date as day, n from unnest(array[1, 6, 12, 24, 36, 48, 60]) n),
  found as (
    select d.n, d.day, m.id, 'moment' as kind, m.photo, m.front, m.body, m.created_at from days d join public.social_moments m on m.author = p_user and m.day = d.day
    union all
    select d.n, d.day, s.id, 'story', s.photo, null, s.body, s.created_at from days d join public.social_stories s on s.author = p_user and s.photo is not null and s.created_at >= d.day and s.created_at < d.day + 1 and (s.expires_at <= now()))
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'months', n, 'day', day, 'photo', photo, 'front', front, 'body', body) order by n, created_at), '[]'::jsonb) from (select * from found order by n, created_at limit 12) x;
$$;

-- ---------- Rachas entre dos ----------

-- Un día cuenta cuando las dos personas se mandaron algo. Una fila por pareja, sin historial.
create table if not exists public.social_pairs (
  a uuid not null references public.social_profiles(user_id) on delete cascade,
  b uuid not null references public.social_profiles(user_id) on delete cascade,
  a_day date, b_day date, last_day date, rested_on date,
  days integer not null default 0, best integer not null default 0,
  primary key (a, b), check (a < b)
);
create index if not exists social_pairs_b_idx on public.social_pairs (b);

create or replace function public.social_pair_day(p_user uuid, p_other uuid, p_day date) returns void
language plpgsql security definer set search_path = public as $$
declare v_row public.social_pairs; v_other date; v_days integer; v_rest date;
begin
  insert into public.social_pairs (a, b) values (least(p_user, p_other), greatest(p_user, p_other)) on conflict do nothing;
  select * into v_row from public.social_pairs where a = least(p_user, p_other) and b = greatest(p_user, p_other) for update;
  if (case when p_user = v_row.a then v_row.a_day else v_row.b_day end) = p_day then return; end if;
  v_other := case when p_user = v_row.a then v_row.b_day else v_row.a_day end;
  v_days := v_row.days; v_rest := v_row.rested_on;
  if v_other = p_day and v_row.last_day is distinct from p_day then
    if v_row.last_day = p_day - 1 then v_days := v_days + 1;
    -- Un día de descanso por semana no rompe la racha.
    elsif v_row.last_day = p_day - 2 and (v_rest is null or v_rest <= p_day - 8) then v_days := v_days + 1; v_rest := p_day - 1;
    else v_days := 1; v_rest := null; end if;
    v_row.last_day := p_day;
  end if;
  update public.social_pairs set a_day = case when p_user = a then p_day else a_day end, b_day = case when p_user = b then p_day else b_day end,
    last_day = v_row.last_day, rested_on = v_rest, days = v_days, best = greatest(best, v_days) where a = v_row.a and b = v_row.b;
end $$;

create or replace function public.social_on_pair_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- El registro de una llamada lo escribe el servidor: no cuenta como que alguien escribió.
  if new.recipient is not null and new.event is null and new.ref->>'type' is distinct from 'call' then
    perform public.social_pair_day(new.sender, new.recipient, (new.created_at at time zone 'America/Mexico_City')::date);
  end if;
  return new;
exception when others then return new; -- Una racha nunca impide mandar un mensaje.
end $$;
drop trigger if exists social_on_pair_message on public.social_messages;
create trigger social_on_pair_message after insert on public.social_messages for each row execute function public.social_on_pair_message();

-- Nada que mostrar hasta el segundo día.
create or replace function public.social_streak(p_user uuid, p_other uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p.days >= 2 and (p.last_day >= t.day - 1 or (p.last_day = t.day - 2 and (p.rested_on is null or p.rested_on <= t.day - 8)))
    then jsonb_build_object('days', p.days, 'best', p.best, 'today', p.last_day = t.day, 'mine', coalesce(case when p_user = p.a then p.a_day else p.b_day end = t.day, false), 'theirs', coalesce(case when p_user = p.a then p.b_day else p.a_day end = t.day, false), 'resting', p.last_day = t.day - 2) end
  from public.social_pairs p, (select (now() at time zone 'America/Mexico_City')::date as day) t where p.a = least(p_user, p_other) and p.b = greatest(p_user, p_other);
$$;

create or replace function public.social_chat(p_user uuid, p_other uuid, p_before timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_cleared timestamptz; v_me public.social_group_members; v_group public.social_groups;
begin
  select * into v_me from public.social_group_members where group_id = p_other and user_id = p_user;
  if v_me.user_id is not null then
    select * into v_group from public.social_groups where id = p_other;
    return jsonb_build_object('person', jsonb_build_object('id', v_group.id, 'username', '', 'name', v_group.name, 'avatar', v_group.photo), 'open', true, 'muted', v_me.muted,
      'group', jsonb_build_object('admin', v_me.admin, 'members', (select jsonb_agg(public.social_person(user_id) || jsonb_build_object('admin', admin) order by admin desc, joined_at) from public.social_group_members where group_id = p_other)),
      -- Leído por todo el grupo.
      'readAt', (select min(read_at) from public.social_group_members where group_id = p_other and user_id <> p_user),
      'messages', coalesce((select jsonb_agg(public.social_message_json(p_user, m) order by m.created_at) from (
        select * from public.social_messages where group_id = p_other and created_at >= v_me.cleared_at and (p_before is null or created_at < p_before) and not public.social_blocked(p_user, sender)
        order by created_at desc limit 40) m), '[]'::jsonb));
  end if;
  if public.social_blocked(p_user, p_other) or not exists (select 1 from public.social_profiles where user_id = p_other) then raise exception 'FRIEND_NOT_FOUND'; end if;
  v_cleared := coalesce((select cleared_at from public.social_chat_state where user_id = p_user and other = p_other), 'epoch');
  return jsonb_build_object('person', public.social_person(p_other), 'open', public.social_are_friends(p_user, p_other),
    'muted', coalesce((select muted from public.social_chat_state where user_id = p_user and other = p_other), false),
    'readAt', (select read_at from public.social_chat_state where user_id = p_other and other = p_user),
    -- Las versiones anteriores leen «temporary» como interruptor: aquí siempre está apagado.
    'temporary', false, 'streak', public.social_streak(p_user, p_other), 'fleeting', public.social_fleeting(p_user, p_other),
    'private', public.social_private_state(p_user, p_other),
    'messages', coalesce((select jsonb_agg(public.social_message_json(p_user, m) order by m.created_at) from (
      select * from public.social_messages x where least(sender, recipient) = least(p_user, p_other) and greatest(sender, recipient) = greatest(p_user, p_other) and group_id is null
        and created_at > v_cleared and (p_before is null or created_at < p_before) and not temporary order by created_at desc limit 40) m), '[]'::jsonb));
end $$;

create or replace function public.social_chats(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with pairs as (
    select case when x.sender = p_user then x.recipient else x.sender end as other, max(x.created_at) filter (where not x.temporary) as normal
    from public.social_messages x where p_user in (x.sender, x.recipient) and x.group_id is null group by 1),
  known as (
    select p.other, p.normal, s, public.social_fleeting(p_user, p.other) as fleeting,
      (select m.id from public.social_messages m where least(m.sender, m.recipient) = least(p_user, p.other) and greatest(m.sender, m.recipient) = greatest(p_user, p.other) and m.group_id is null
        and not m.temporary and m.created_at > coalesce(s.cleared_at, 'epoch') order by m.created_at desc limit 1) as last
    from pairs p left join public.social_chat_state s on s.user_id = p_user and s.other = p.other where not public.social_blocked(p_user, p.other)),
  people as (
    -- Lo temporal no se cuela en la lista: sólo se dice cuántos esperan.
    select greatest(m.created_at, (k.fleeting->>'at')::timestamptz) as at, jsonb_build_object('person', public.social_person(k.other), 'muted', coalesce((k.s).muted, false), 'fleeting', k.fleeting, 'streak', public.social_streak(p_user, k.other),
      'last', case when m.id is not null then public.social_message_json(p_user, m) else jsonb_build_object('id', k.other, 'mine', false, 'createdAt', k.fleeting->>'at', 'deleted', false, 'body', '', 'photo', null, 'ref', null, 'replyTo', null, 'reactions', '[]'::jsonb, 'empty', true) end,
      'readAt', (select read_at from public.social_chat_state t where t.user_id = k.other and t.other = p_user),
      'unread', (select count(*) from public.social_messages u where u.sender = k.other and u.recipient = p_user and not u.temporary and public.social_message_new(u, k.s))) as chat
    from known k left join public.social_messages m on m.id = k.last where m.id is not null or (k.fleeting->>'total')::int > 0),
  groups as (
    select coalesce(m.created_at, g.joined_at) as at, jsonb_build_object('person', jsonb_build_object('id', h.id, 'username', '', 'name', h.name, 'avatar', h.photo), 'group', true, 'muted', g.muted,
      -- Las versiones anteriores de la app esperan siempre un último mensaje.
      'last', case when m.id is not null then public.social_message_json(p_user, m) else jsonb_build_object('id', h.id, 'mine', false, 'createdAt', g.joined_at, 'deleted', false, 'body', '', 'photo', null, 'ref', null, 'replyTo', null, 'reactions', '[]'::jsonb, 'empty', true) end,
      'readAt', (select min(read_at) from public.social_group_members where group_id = g.group_id and user_id <> p_user),
      'unread', (select count(*) from public.social_messages u where u.group_id = g.group_id and u.sender <> p_user and u.deleted_at is null and u.event is null and u.created_at > greatest(g.read_at, g.cleared_at) and not public.social_blocked(p_user, u.sender))) as chat
    from public.social_group_members g join public.social_groups h on h.id = g.group_id
      left join lateral (select * from public.social_messages x where x.group_id = g.group_id and x.created_at >= g.cleared_at and not public.social_blocked(p_user, x.sender) order by x.created_at desc limit 1) m on true
    where g.user_id = p_user)
  select coalesce(jsonb_agg(chat order by at desc), '[]'::jsonb) from (select * from people union all select * from groups) every_chat;
$$;

-- ---------- Reportes, avisos y archivos ----------

create or replace function public.social_report(p_user uuid, p_type text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_text text;
begin
  perform public.social_require_profile(p_user);
  if p_type = 'post' then select author, body into v_author, v_text from public.social_posts where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'comment' then select c.author, c.body into v_author, v_text from public.social_comments c join public.social_posts p on p.id = c.post_id where c.id = p_id and public.social_can_see(p_user, p.author, p.audience);
  elsif p_type = 'story' then select author, body into v_author, v_text from public.social_stories where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'moment' then select author, body into v_author, v_text from public.social_moments where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'message' then select sender, body into v_author, v_text from public.social_messages where id = p_id and event is null and (recipient = p_user or public.social_in_group(p_user, group_id));
  elsif p_type = 'person' then select user_id, about into v_author, v_text from public.social_meet where user_id = p_id and active and hidden_at is null;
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
    update public.social_moments set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.social_stories set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    if p_type = 'person' then update public.social_meet set hidden_at = coalesce(hidden_at, now()) where user_id = p_id; end if;
  end if;
end $$;

create or replace function public.social_quiet_group(p_kind text) returns text
language sql immutable set search_path = public as $$
  select case when p_kind like 'shop\_%' then 'shop' when p_kind in ('message', 'missed_call') then 'messages'
    when p_kind in ('like', 'comment', 'reply', 'comment_like', 'mention', 'story_like', 'story_mention', 'story_answer', 'moment_reaction') then 'posts'
    when p_kind in ('cheer', 'challenge', 'challenge_joined', 'workout_accepted') then 'challenges' else 'people' end;
$$;

create or replace function public.social_unused_files(p_user uuid, p_files text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(file), '{}') from unnest(p_files) file
  where file like p_user::text || '/%'
    and not exists (select 1 from public.social_profiles where user_id = p_user and avatar_path = file)
    and not exists (select 1 from public.social_posts where author = p_user and (file = any(photos) or file = video))
    and not exists (select 1 from public.social_moments where author = p_user and file in (photo, front))
    and not exists (select 1 from public.social_messages m where sender = p_user and public.social_message_live(m) and file = any(public.social_message_files(m)))
    and not exists (select 1 from public.shop_stores where user_id = p_user and photo = file)
    and not exists (select 1 from public.shop_products where seller = p_user and deleted_at is null and file = any(photos))
    and not public.shop_file_used(file)
    and not exists (select 1 from public.social_groups where photo = file)
    and not exists (select 1 from public.coach_messages where user_id = p_user and metadata->'voice'->>'clip' = file)
    and not exists (select 1 from public.social_stories where author = p_user and file = any(public.social_story_files(photo, media)));
$$;

alter table public.social_notices drop constraint if exists social_notices_kind_check;
alter table public.social_notices add constraint social_notices_kind_check check (kind in ('request', 'accepted', 'follow', 'like', 'comment', 'reply', 'comment_like', 'mention', 'story_like', 'story_mention', 'story_answer', 'message', 'cheer', 'challenge', 'challenge_joined', 'workout_accepted', 'missed_call', 'moment_reaction', 'shop_order', 'shop_message', 'shop_question', 'shop_answer', 'shop_review'));

-- ---------- Permisos ----------

do $$
declare v_table text; v_function regprocedure;
begin
  foreach v_table in array array['social_moments', 'social_moment_reactions', 'social_pairs'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on table public.%I from anon, authenticated', v_table);
    execute format('grant all on table public.%I to service_role', v_table);
  end loop;
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'social\_%' and proname <> 'social_can_join' loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
