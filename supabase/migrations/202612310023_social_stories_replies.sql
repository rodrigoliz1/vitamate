-- Historias con video, encuestas, preguntas y menciones; respuestas y me gusta
-- en comentarios; guardar y editar publicaciones.
-- Sólo agrega: no quita columnas ni cambia lo que ya está guardado.

-- ---------- Tablas ----------

alter table public.social_comments add column if not exists parent_id uuid references public.social_comments(id) on delete cascade;
create index if not exists social_comments_parent_idx on public.social_comments (parent_id) where parent_id is not null;

create table if not exists public.social_comment_likes (
  comment_id uuid not null references public.social_comments(id) on delete cascade,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index if not exists social_comment_likes_user_idx on public.social_comment_likes (user_id);

-- Proporción ancho / alto que eligió quien publica: la tarjeta aparta el espacio antes de cargar.
alter table public.social_posts add column if not exists ratio real check (ratio between 0.5 and 2);
alter table public.social_posts add column if not exists edited_at timestamptz;

create table if not exists public.social_saves (
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  post_id uuid not null references public.social_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists social_saves_user_idx on public.social_saves (user_id, created_at desc);
create index if not exists social_saves_post_idx on public.social_saves (post_id);

-- {video, overlay, duration, start, frame, filter, flip, muted, stickers: [...]}. `photo` sigue
-- siendo la imagen fija: así una versión anterior de la app también la muestra.
alter table public.social_stories add column if not exists media jsonb;

create table if not exists public.social_story_answers (
  story_id uuid not null references public.social_stories(id) on delete cascade,
  viewer uuid not null references public.social_profiles(user_id) on delete cascade,
  sticker smallint not null check (sticker between 0 and 9),
  choice smallint check (choice between 0 and 3),
  body text check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (story_id, viewer, sticker),
  check (choice is not null or body is not null)
);
create index if not exists social_story_answers_viewer_idx on public.social_story_answers (viewer);

alter table public.social_notices drop constraint if exists social_notices_kind_check;
alter table public.social_notices add constraint social_notices_kind_check check (kind in ('request', 'accepted', 'follow', 'like', 'comment', 'reply', 'comment_like', 'mention', 'story_like', 'story_mention', 'story_answer', 'message', 'cheer', 'challenge', 'challenge_joined'));

do $$
declare v_table text;
begin
  foreach v_table in array array['social_comment_likes', 'social_saves', 'social_story_answers'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from anon, authenticated', v_table);
    execute format('grant select, insert, update, delete on public.%I to service_role', v_table);
  end loop;
end $$;

-- El video se sube directo al almacén con un permiso de un solo archivo que firma la API.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    update storage.buckets set file_size_limit = 50000000, allowed_mime_types = array['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime'] where id = 'social-media';
  end if;
end $$;

-- ---------- Avisos ----------

create or replace function public.social_quiet_group(p_kind text) returns text
language sql immutable set search_path = public as $$
  select case when p_kind = 'message' then 'messages'
    when p_kind in ('like', 'comment', 'reply', 'comment_like', 'mention', 'story_like', 'story_mention', 'story_answer') then 'posts'
    when p_kind in ('cheer', 'challenge', 'challenge_joined') then 'challenges' else 'people' end;
$$;

-- p_comment: el aviso se va si se borra ese comentario.
create or replace function public.social_notify_comment(p_user uuid, p_actor uuid, p_kind text, p_post uuid, p_comment uuid, p_extra text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_kind = 'comment_like' and exists (select 1 from public.social_notices where user_id = p_user and actor = p_actor and kind = p_kind and comment_id = p_comment) then return; end if;
  perform public.social_notify(p_user, p_actor, p_kind, p_post, p_extra);
  update public.social_notices set comment_id = p_comment where user_id = p_user and actor = p_actor and kind = p_kind and entity = p_post and comment_id is null and created_at = now();
end $$;

-- Personas nombradas con @username que sí pueden ver la publicación.
create or replace function public.social_mentioned(p_actor uuid, p_text text, p_author uuid, p_audience text) returns setof uuid
language sql stable security definer set search_path = public as $$
  select s.user_id from public.social_profiles s
  where s.username in (select distinct lower(found[1]) from regexp_matches(coalesce(p_text, ''), '(?:^|[^A-Za-z0-9_@])@([A-Za-z][A-Za-z0-9_]{2,19})', 'g') found limit 5)
    and s.user_id <> p_actor and not public.social_blocked(p_actor, s.user_id) and public.social_can_see(s.user_id, p_author, p_audience);
$$;

-- ---------- Publicaciones ----------

-- Lo que esa persona puede leer: sin bloqueos, sin reportados y sin respuestas a algo que no ve.
create or replace function public.social_visible_comments(p_user uuid, p_post uuid) returns setof public.social_comments
language sql stable security definer set search_path = public as $$
  with seen as (
    select c.* from public.social_comments c where c.post_id = p_post and c.hidden_at is null and not public.social_blocked(p_user, c.author)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = c.id))
  select s.* from seen s where s.parent_id is null or exists (select 1 from seen p where p.id = s.parent_id);
$$;

create or replace function public.social_comment_json(p_user uuid, p_comment public.social_comments) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_comment.id, 'author', public.social_person(p_comment.author), 'body', p_comment.body, 'createdAt', p_comment.created_at, 'parentId', p_comment.parent_id,
    'likes', (select count(*) from public.social_comment_likes l where l.comment_id = p_comment.id),
    'liked', exists (select 1 from public.social_comment_likes l where l.comment_id = p_comment.id and l.user_id = p_user));
$$;

create or replace function public.social_post_json(p_user uuid, p_post uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'author', public.social_person(p.author), 'body', p.body, 'photos', to_jsonb(p.photos), 'card', p.card, 'audience', p.audience, 'createdAt', p.created_at,
    'ratio', p.ratio, 'edited', p.edited_at is not null,
    'likes', (select count(*) from public.social_post_likes l where l.post_id = p.id),
    'liked', exists (select 1 from public.social_post_likes l where l.post_id = p.id and l.user_id = p_user),
    'saved', exists (select 1 from public.social_saves s where s.post_id = p.id and s.user_id = p_user),
    'comments', (select count(*) from public.social_visible_comments(p_user, p.id)))
  from public.social_posts p where p.id = p_post;
$$;

create or replace function public.social_open_post(p_user uuid, p_post uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.social_visible_post(p_user, p_post);
  return public.social_post_json(p_user, p_post) || jsonb_build_object('thread', coalesce((
    select jsonb_agg(public.social_comment_json(p_user, row(latest.*)::public.social_comments) order by latest.created_at)
    from (select c.* from public.social_visible_comments(p_user, p_post) c order by c.created_at desc limit 400) latest), '[]'::jsonb));
end $$;

create or replace function public.social_create_post(p_user uuid, p_post jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_person uuid;
begin
  perform public.social_require_profile(p_user);
  if (select count(*) from public.social_posts where author = p_user and created_at > now() - interval '1 day') >= 30 then raise exception 'POST_LIMIT'; end if;
  insert into public.social_posts (author, body, photos, card, audience, ratio)
  values (p_user, coalesce(p_post->>'body', ''), array(select jsonb_array_elements_text(coalesce(p_post->'photos', '[]'::jsonb))), nullif(p_post->'card', 'null'::jsonb), p_post->>'audience', (p_post->>'ratio')::real)
  returning id into v_id;
  for v_person in select public.social_mentioned(p_user, p_post->>'body', p_user, p_post->>'audience') loop
    perform public.social_notify(v_person, p_user, 'mention', v_id, p_post->>'body');
  end loop;
  return public.social_post_json(p_user, v_id);
end $$;

create or replace function public.social_edit_post(p_user uuid, p_post uuid, p_body text, p_audience text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update public.social_posts set body = p_body, audience = p_audience, edited_at = case when body is distinct from p_body then now() else edited_at end
  where id = p_post and author = p_user and (p_body <> '' or cardinality(photos) > 0 or card is not null);
  if not found then raise exception 'POST_NOT_FOUND'; end if;
  return public.social_post_json(p_user, p_post);
end $$;

create or replace function public.social_delete_post(p_user uuid, p_post uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_photos text[];
begin
  delete from public.social_posts where id = p_post and author = p_user returning photos into v_photos;
  if v_photos is null then raise exception 'POST_NOT_FOUND'; end if;
  delete from public.social_notices where entity = p_post and kind in ('like', 'comment', 'reply', 'comment_like', 'mention');
  return v_photos;
end $$;

create or replace function public.social_save_post(p_user uuid, p_post uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  if not p_on then delete from public.social_saves where user_id = p_user and post_id = p_post; return; end if;
  perform public.social_visible_post(p_user, p_post);
  insert into public.social_saves (user_id, post_id) values (p_user, p_post) on conflict do nothing;
end $$;

create or replace function public.social_saved_posts(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.social_post_json(p_user, id) order by saved_at desc), '[]'::jsonb)
  from (select p.id, s.created_at as saved_at from public.social_saves s join public.social_posts p on p.id = s.post_id
    where s.user_id = p_user and (p.hidden_at is null or p.author = p_user) and public.social_can_see(p_user, p.author, p.audience)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = p.id)
    order by s.created_at desc limit 100) page;
$$;

-- ---------- Comentarios ----------

-- La versión nueva acepta a quién se responde; con tres datos funciona igual que antes.
drop function if exists public.social_comment(uuid, uuid, text);
create or replace function public.social_comment(p_user uuid, p_post uuid, p_body text, p_parent uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_audience text; v_row public.social_comments; v_parent public.social_comments; v_person uuid; v_told uuid[];
begin
  perform public.social_require_profile(p_user);
  v_author := public.social_visible_post(p_user, p_post);
  if p_parent is not null then
    select * into v_parent from public.social_visible_comments(p_user, p_post) where id = p_parent;
    if v_parent.id is null then raise exception 'COMMENT_NOT_FOUND'; end if;
  end if;
  -- Un solo nivel: responder a una respuesta queda bajo el mismo comentario.
  insert into public.social_comments (post_id, author, body, parent_id) values (p_post, p_user, p_body, coalesce(v_parent.parent_id, v_parent.id)) returning * into v_row;
  v_told := array[p_user];
  if v_parent.id is not null then
    perform public.social_notify_comment(v_parent.author, p_user, 'reply', p_post, v_row.id, p_body);
    v_told := v_told || v_parent.author;
  end if;
  if v_author <> all (v_told) then
    perform public.social_notify_comment(v_author, p_user, 'comment', p_post, v_row.id, p_body);
    v_told := v_told || v_author;
  end if;
  select audience into v_audience from public.social_posts where id = p_post;
  for v_person in select public.social_mentioned(p_user, p_body, v_author, v_audience) loop
    if v_person <> all (v_told) then perform public.social_notify_comment(v_person, p_user, 'mention', p_post, v_row.id, p_body); end if;
  end loop;
  return public.social_comment_json(p_user, v_row);
end $$;

-- Devuelve de quién es, para mandarle el aviso.
create or replace function public.social_like_comment(p_user uuid, p_comment uuid, p_on boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_row public.social_comments;
begin
  perform public.social_require_profile(p_user);
  if not p_on then delete from public.social_comment_likes where comment_id = p_comment and user_id = p_user; return null; end if;
  select * into v_row from public.social_comments where id = p_comment;
  if v_row.id is null then raise exception 'COMMENT_NOT_FOUND'; end if;
  perform public.social_visible_post(p_user, v_row.post_id);
  if not exists (select 1 from public.social_visible_comments(p_user, v_row.post_id) where id = p_comment) then raise exception 'COMMENT_NOT_FOUND'; end if;
  insert into public.social_comment_likes (comment_id, user_id) values (p_comment, p_user) on conflict do nothing;
  if found then perform public.social_notify_comment(v_row.author, p_user, 'comment_like', v_row.post_id, p_comment, v_row.body); end if;
  return v_row.author;
end $$;

-- ---------- Historias ----------

create or replace function public.social_create_story(p_user uuid, p_story jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_media jsonb := nullif(p_story->'media', 'null'::jsonb); v_stickers jsonb; v_person uuid;
begin
  perform public.social_require_profile(p_user);
  if (select count(*) from public.social_stories where author = p_user and created_at > now() - interval '1 day') >= 30 then raise exception 'POST_LIMIT'; end if;
  if v_media ? 'stickers' then
    -- El nombre de una mención sale de la base, no de lo que diga el teléfono; sólo se menciona a amigos.
    select coalesce(jsonb_agg(case when s->>'type' = 'mention' then s || jsonb_build_object('username', (select username from public.social_profiles where user_id = (s->>'userId')::uuid)) else s end order by place), '[]'::jsonb)
    into v_stickers from jsonb_array_elements(v_media->'stickers') with ordinality as list(s, place)
    where s->>'type' <> 'mention' or public.social_are_friends(p_user, (s->>'userId')::uuid);
    v_media := v_media || jsonb_build_object('stickers', v_stickers);
  end if;
  insert into public.social_stories (author, photo, body, tone, audience, media)
  values (p_user, p_story->>'photo', coalesce(p_story->>'body', ''), coalesce((p_story->>'tone')::smallint, 0), p_story->>'audience', v_media) returning id into v_id;
  for v_person in select distinct (s->>'userId')::uuid from jsonb_array_elements(coalesce(v_stickers, '[]'::jsonb)) s where s->>'type' = 'mention' loop
    perform public.social_notify(v_person, p_user, 'story_mention', v_id);
  end loop;
  return v_id;
end $$;

-- Todos los archivos de una historia, para quitarlos del almacén.
create or replace function public.social_story_files(p_photo text, p_media jsonb) returns text[]
language sql immutable set search_path = public as $$
  select array_remove(array[p_photo, p_media->>'video', p_media->>'overlay'], null);
$$;

-- Limpia lo vencido de cualquier persona: un video de alguien que ya no publica no se queda ocupando lugar.
create or replace function public.social_purge_stories(p_user uuid) returns text[]
language sql security definer set search_path = public as $$
  with gone as (
    delete from public.social_stories where id in (
      select id from public.social_stories where expires_at < now() - interval '1 hour' order by author = p_user desc, expires_at limit 100 for update skip locked)
    returning photo, media)
  select coalesce(array_agg(file), '{}') from gone, unnest(public.social_story_files(photo, media)) file;
$$;

create or replace function public.social_delete_story(p_user uuid, p_story uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_files text[];
begin
  delete from public.social_stories where id = p_story and author = p_user returning public.social_story_files(photo, media) into v_files;
  if not found then raise exception 'STORY_NOT_FOUND'; end if;
  delete from public.social_notices where kind in ('story_like', 'story_mention', 'story_answer') and entity = p_story;
  return v_files;
end $$;

-- Lo que contestó quien pregunta y, si ya votó o es su historia, cómo va cada encuesta.
create or replace function public.social_story_results(p_user uuid, p_story uuid, p_author uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(sticker, jsonb_build_object('choice', mine_choice, 'answered', answered, 'counts', case when answered or p_user = p_author then jsonb_build_array(c0, c1, c2, c3) end)), '{}'::jsonb)
  from (select sticker, max(choice) filter (where viewer = p_user) as mine_choice, bool_or(viewer = p_user) as answered,
      count(*) filter (where choice = 0) as c0, count(*) filter (where choice = 1) as c1, count(*) filter (where choice = 2) as c2, count(*) filter (where choice = 3) as c3
    from public.social_story_answers where story_id = p_story group by sticker) totals
  where answered or p_user = p_author;
$$;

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
      jsonb_agg(jsonb_build_object('id', id, 'photo', photo, 'body', body, 'tone', tone, 'audience', audience, 'createdAt', created_at, 'seen', seen, 'liked', liked, 'media', media)
        || case when jsonb_array_length(coalesce(media->'stickers', '[]'::jsonb)) > 0 then jsonb_build_object('results', public.social_story_results(p_user, id, author)) else '{}'::jsonb end
        || case when author = p_user then jsonb_build_object('views', (select count(*) from public.social_story_views w where w.story_id = visible.id)) else '{}'::jsonb end order by created_at) as stories
    from visible group by author) people;
$$;

create or replace function public.social_answer_story(p_user uuid, p_story uuid, p_sticker integer, p_choice integer, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_sticker jsonb; v_known boolean;
begin
  perform public.social_require_profile(p_user);
  select author, media->'stickers'->p_sticker into v_author, v_sticker from public.social_stories
  where id = p_story and expires_at > now() and hidden_at is null and public.social_can_see(p_user, author, audience);
  if v_author is null or v_author = p_user or v_sticker is null then raise exception 'STORY_NOT_FOUND'; end if;
  if v_sticker->>'type' = 'poll' then
    if p_choice is null or p_choice < 0 or p_choice >= jsonb_array_length(v_sticker->'options') then raise exception 'STORY_NOT_FOUND'; end if;
  elsif v_sticker->>'type' <> 'question' or coalesce(p_body, '') = '' then raise exception 'STORY_NOT_FOUND';
  end if;
  v_known := exists (select 1 from public.social_story_answers where story_id = p_story and viewer = p_user and sticker = p_sticker);
  insert into public.social_story_answers (story_id, viewer, sticker, choice, body)
  values (p_story, p_user, p_sticker, case when v_sticker->>'type' = 'poll' then p_choice end, case when v_sticker->>'type' = 'question' then p_body end)
  on conflict (story_id, viewer, sticker) do update set choice = excluded.choice, body = excluded.body, created_at = now();
  insert into public.social_story_views (story_id, viewer) values (p_story, p_user) on conflict do nothing;
  if not v_known then
    perform public.social_notify(v_author, p_user, 'story_answer', p_story, case when v_sticker->>'type' = 'poll' then v_sticker->'options'->>p_choice else p_body end);
  end if;
  return public.social_story_results(p_user, p_story, v_author);
end $$;

create or replace function public.social_story_viewers(p_user uuid, p_story uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_media jsonb;
begin
  select coalesce(media, '{}'::jsonb) into v_media from public.social_stories where id = p_story and author = p_user;
  if v_media is null then raise exception 'STORY_NOT_FOUND'; end if;
  return coalesce((select jsonb_agg(public.social_person(viewer) || jsonb_build_object('liked', liked, 'answers', (
      select coalesce(jsonb_agg(coalesce(a.body, v_media->'stickers'->a.sticker->'options'->>a.choice) order by a.sticker), '[]'::jsonb) from public.social_story_answers a where a.story_id = p_story and a.viewer = w.viewer)) order by liked desc, seen_at desc)
    from public.social_story_views w where story_id = p_story and not public.social_blocked(p_user, viewer)), '[]'::jsonb);
end $$;

-- Archivos de una persona que ninguna publicación, historia, mensaje ni perfil usa.
create or replace function public.social_unused_files(p_user uuid, p_files text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(file), '{}') from unnest(p_files) file
  where file like p_user::text || '/%'
    and not exists (select 1 from public.social_profiles where user_id = p_user and avatar_path = file)
    and not exists (select 1 from public.social_posts where author = p_user and file = any(photos))
    and not exists (select 1 from public.social_messages where sender = p_user and photo = file)
    and not exists (select 1 from public.social_stories where author = p_user and file = any(public.social_story_files(photo, media)));
$$;

-- ---------- Permisos ----------

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'social\_%' and proname <> 'social_can_join' loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
