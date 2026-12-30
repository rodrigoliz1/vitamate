-- Música en historias y publicaciones.
-- Las pistas viven aquí: se agregan, cambian o retiran sin actualizar la app.
-- Sólo entra música propia o con licencia por escrito para usarse con fotos y videos.

create table if not exists public.social_tracks (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  title text not null check (char_length(title) between 1 and 80),
  artist text not null default 'VITAMATE' check (char_length(artist) between 1 and 80),
  mood text not null check (mood in ('energia', 'fiesta', 'enfoque', 'calma')),
  bpm smallint,
  seconds real not null check (seconds between 5 and 900),
  hook real not null default 0,
  file text not null check (file ~ '^[a-z0-9-]{2,80}\.m4a$'),
  peaks smallint[] not null default '{}',
  -- De dónde sale el derecho a usarla.
  rights text not null default 'Obra original de VITAMATE',
  -- Al apagarla deja de sonar en todo lo ya publicado.
  active boolean not null default true,
  place smallint not null default 0,
  created_at timestamptz not null default now()
);
alter table public.social_tracks enable row level security;
revoke all on public.social_tracks from anon, authenticated;
grant all on public.social_tracks to service_role;

do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('music', 'music', true, 12000000, array['audio/mp4'])
    on conflict (id) do update set public = true, file_size_limit = 12000000, allowed_mime_types = array['audio/mp4'];
  end if;
end $$;

alter table public.social_posts add column if not exists music jsonb;

create or replace function public.social_tracks_list() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'artist', artist, 'mood', mood, 'seconds', seconds, 'hook', hook, 'peaks', to_jsonb(peaks), 'audio', file) order by place, title), '[]'::jsonb)
  from public.social_tracks where active;
$$;

-- Lo que se guarda: de una pista, sólo cuál y qué tramo.
create or replace function public.social_save_music(p_music jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_total real; v_seconds numeric;
begin
  if p_music is null or p_music = 'null'::jsonb then return null; end if;
  if p_music->>'kind' = 'song' then return jsonb_build_object('kind', 'song', 'title', p_music->>'title', 'artist', p_music->>'artist', 'link', p_music->>'link'); end if;
  select seconds into v_total from public.social_tracks where id = p_music->>'id' and active;
  if v_total is null then raise exception 'TRACK_NOT_FOUND'; end if;
  v_seconds := least((p_music->>'seconds')::numeric, v_total::numeric);
  return jsonb_build_object('kind', 'track', 'id', p_music->>'id', 'seconds', v_seconds, 'start', greatest(0, least((p_music->>'start')::numeric, v_total::numeric - v_seconds)));
end $$;

-- Lo que se muestra: una pista retirada no aparece.
create or replace function public.social_music_json(p_music jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p_music->>'kind' = 'song' then p_music
    else (select p_music || jsonb_build_object('title', title, 'artist', artist, 'audio', file) from public.social_tracks where id = p_music->>'id' and active) end;
$$;

create or replace function public.social_post_json(p_user uuid, p_post uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'author', public.social_person(p.author), 'body', p.body, 'photos', to_jsonb(p.photos), 'card', p.card, 'audience', p.audience, 'createdAt', p.created_at,
    'ratio', p.ratio, 'edited', p.edited_at is not null,
    'likes', (select count(*) from public.social_post_likes l where l.post_id = p.id),
    'liked', exists (select 1 from public.social_post_likes l where l.post_id = p.id and l.user_id = p_user),
    'saved', exists (select 1 from public.social_saves s where s.post_id = p.id and s.user_id = p_user),
    'comments', (select count(*) from public.social_visible_comments(p_user, p.id)))
    || case when p.music is not null then jsonb_strip_nulls(jsonb_build_object('music', public.social_music_json(p.music))) else '{}'::jsonb end
    || case when p.video is not null then jsonb_build_object('video', p.video, 'videoSeconds', p.video_seconds) else '{}'::jsonb end
  from public.social_posts p where p.id = p_post;
$$;

create or replace function public.social_create_post(p_user uuid, p_post jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_person uuid;
begin
  perform public.social_require_profile(p_user);
  if (select count(*) from public.social_posts where author = p_user and created_at > now() - interval '1 day') >= 30 then raise exception 'POST_LIMIT'; end if;
  insert into public.social_posts (author, body, photos, card, audience, ratio, video, video_seconds, music)
  values (p_user, coalesce(p_post->>'body', ''), array(select jsonb_array_elements_text(coalesce(p_post->'photos', '[]'::jsonb))), nullif(p_post->'card', 'null'::jsonb), p_post->>'audience', (p_post->>'ratio')::real, p_post->>'video', (p_post->>'videoSeconds')::real, public.social_save_music(p_post->'music'))
  returning id into v_id;
  for v_person in select public.social_mentioned(p_user, p_post->>'body', p_user, p_post->>'audience') loop
    perform public.social_notify(v_person, p_user, 'mention', v_id, p_post->>'body');
  end loop;
  return public.social_post_json(p_user, v_id);
end $$;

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
  if v_media ? 'music' then v_media := v_media || jsonb_build_object('music', public.social_save_music(v_media->'music')); end if;
  insert into public.social_stories (author, photo, body, tone, audience, media)
  values (p_user, p_story->>'photo', coalesce(p_story->>'body', ''), coalesce((p_story->>'tone')::smallint, 0), p_story->>'audience', v_media) returning id into v_id;
  for v_person in select distinct (s->>'userId')::uuid from jsonb_array_elements(coalesce(v_stickers, '[]'::jsonb)) s where s->>'type' = 'mention' loop
    perform public.social_notify(v_person, p_user, 'story_mention', v_id);
  end loop;
  return v_id;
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
      jsonb_agg(jsonb_build_object('id', id, 'photo', photo, 'body', body, 'tone', tone, 'audience', audience, 'createdAt', created_at, 'seen', seen, 'liked', liked, 'media', case when media ? 'music' then media || jsonb_build_object('music', public.social_music_json(media->'music')) else media end)
        || case when jsonb_array_length(coalesce(media->'stickers', '[]'::jsonb)) > 0 then jsonb_build_object('results', public.social_story_results(p_user, id, author)) else '{}'::jsonb end
        || case when author = p_user then jsonb_build_object('views', (select count(*) from public.social_story_views w where w.story_id = visible.id)) else '{}'::jsonb end order by created_at) as stories
    from visible group by author) people;
$$;

insert into public.social_tracks (id, title, mood, bpm, seconds, hook, file, peaks, place) values
  ('primer-paso', 'Primer paso', 'energia', 122, 59.8, 15.738, 'primer-paso-1.m4a', '{79,72,84,68,68,66,78,82,73,78,76,64,79,80,84,87,76,76,87,87,80,97,82,78,90,82,97,88,81,83,87,84,91,94,89,85,78,89,84,82,95,82,78,87,85,100,87,81,85,80,79,83,77,82,75,74,86,90,88,95,82,75,85,83,91,88,78,90,83,81,91,86,85,89,79,86,83,84,91,83,81,89,87,82,89,78,91,81,83,54,30,52,50,28,14,4}', 0),
  ('sin-excusas', 'Sin excusas', 'energia', 142, 61.6, 13.521, 'sin-excusas-1.m4a', '{44,49,54,53,31,33,57,54,42,49,39,54,58,50,45,27,50,58,45,51,59,82,95,76,81,88,72,100,70,74,89,89,87,82,77,87,84,76,95,74,78,96,77,95,79,82,86,74,99,69,73,92,76,50,58,48,51,27,51,54,45,45,57,79,95,76,83,85,77,97,74,74,90,91,83,88,75,83,85,79,94,71,77,96,77,94,78,83,82,66,60,52,42,44,30,4}', 1),
  ('kilometro-cinco', 'Kilómetro cinco', 'energia', 112, 60.8, 17.143, 'kilometro-cinco-1.m4a', '{34,43,43,44,43,45,42,40,43,44,37,37,41,57,78,60,84,66,74,76,58,76,65,78,71,68,82,85,95,85,82,93,70,96,84,92,93,77,95,76,89,90,79,92,86,91,85,81,92,83,98,87,80,83,71,84,69,71,76,61,83,65,74,74,60,79,74,88,91,80,87,80,93,84,81,94,81,98,88,83,83,81,100,79,89,92,74,93,52,43,37,34,33,35,22,4}', 2),
  ('vuelta-olimpica', 'Vuelta olímpica', 'energia', 172, 62.2, 22.326, 'vuelta-olimpica-1.m4a', '{43,47,56,50,51,52,43,51,53,67,74,64,65,80,78,74,71,70,54,62,52,58,50,53,49,51,49,54,62,60,61,64,71,71,83,79,79,70,79,68,75,64,72,81,84,80,76,78,79,88,80,84,87,94,71,84,89,84,82,80,89,100,87,79,94,95,96,88,92,91,91,79,79,86,84,84,79,85,94,93,74,93,95,92,90,85,58,41,50,39,39,35,36,33,20,5}', 3),
  ('calor-de-barrio', 'Calor de barrio', 'fiesta', 94, 62.1, 10.213, 'calor-de-barrio-1.m4a', '{31,34,44,33,36,27,38,29,30,35,35,37,34,35,51,82,89,96,88,96,82,85,87,98,87,95,89,96,92,91,87,95,88,98,85,96,79,87,88,98,82,97,90,100,88,91,86,55,34,39,37,39,38,47,54,87,92,90,98,91,88,89,89,91,94,90,98,85,84,87,94,92,88,96,92,96,84,95,88,97,93,93,96,84,82,88,97,93,90,96,81,61,39,55,22,4}', 4),
  ('cumbia-del-super', 'Cumbia del súper', 'fiesta', 98, 62, 9.796, 'cumbia-del-super-1.m4a', '{30,32,31,31,31,31,31,72,59,84,76,90,56,86,79,90,74,83,95,83,84,81,97,71,88,80,97,68,95,82,87,74,88,92,87,69,85,94,82,83,81,99,70,93,79,90,68,86,87,87,66,86,87,85,64,84,94,77,84,78,92,76,86,85,92,68,85,85,91,64,87,87,91,72,90,94,79,86,84,95,68,84,87,95,65,90,85,93,62,93,85,100,63,4,4,4}', 5),
  ('azotea', 'Azotea', 'fiesta', 106, 59.7, 9.057, 'azotea-1.m4a', '{47,50,50,60,65,59,60,57,51,53,49,67,60,56,78,77,80,73,87,93,84,85,79,74,78,91,91,88,82,86,89,75,90,85,89,85,92,83,81,76,93,100,88,94,77,80,84,89,89,86,81,86,83,75,76,53,53,56,85,89,78,82,89,90,92,92,75,79,83,91,100,97,92,80,82,79,91,90,93,83,90,87,80,90,86,87,93,75,36,18,9,56,36,17,6,4}', 6),
  ('avena-con-lluvia', 'Avena con lluvia', 'enfoque', 78, 62.3, 12.308, 'avena-con-lluvia-1.m4a', '{82,64,43,48,43,72,52,42,40,76,86,63,62,48,87,68,58,66,45,100,75,67,70,69,88,66,65,59,75,85,64,64,50,86,76,53,69,52,100,74,68,71,72,87,67,67,56,81,81,66,66,47,87,70,58,67,56,97,73,68,65,74,85,63,67,54,82,84,59,68,42,95,66,55,69,60,100,72,69,63,77,84,64,69,54,83,80,60,68,42,85,72,37,60,19,4}', 7),
  ('domingo-lento', 'Domingo lento', 'enfoque', 86, 62.2, 11.163, 'domingo-lento-1.m4a', '{53,39,41,25,51,37,50,43,61,61,65,68,44,74,64,65,46,90,77,64,84,87,73,68,84,88,92,84,70,60,86,73,68,71,78,83,71,80,84,81,70,78,81,89,94,68,68,80,67,70,78,69,59,64,63,36,79,70,64,53,86,88,62,81,74,72,70,74,64,100,82,64,77,83,71,68,88,92,87,80,76,65,83,70,72,60,89,80,65,82,76,55,56,59,18,4}', 8),
  ('luces-bajas', 'Luces bajas', 'enfoque', 118, 61.8, 16.271, 'luces-bajas-1.m4a', '{61,69,31,34,61,66,60,61,44,23,67,68,61,68,76,68,72,66,78,66,74,58,64,67,70,69,84,79,59,86,97,74,72,83,68,93,77,91,79,90,71,73,82,89,68,80,75,60,100,83,76,67,73,48,74,64,75,67,86,67,90,78,97,73,84,77,61,83,93,73,71,86,63,98,76,84,70,80,68,71,78,94,82,78,74,68,97,93,76,68,55,52,79,66,40,4}', 9),
  ('amanecer-contigo', 'Amanecer contigo', 'calma', 84, 60.8, 11.429, 'amanecer-contigo-1.m4a', '{19,33,28,35,33,29,24,30,25,38,41,33,25,35,54,41,39,27,74,73,77,71,80,85,58,85,77,66,67,85,52,62,79,71,82,59,92,74,81,73,74,87,56,87,87,72,64,82,56,64,80,69,79,68,93,74,85,67,77,88,61,89,72,68,58,89,55,70,79,78,87,65,86,71,84,70,74,100,54,90,86,69,56,83,58,66,81,72,81,70,64,30,13,6,4,4}', 10),
  ('respira', 'Respira', 'calma', 60, 60.8, 8, 'respira-1.m4a', '{15,39,73,83,70,78,75,85,76,77,80,86,77,91,73,84,81,78,83,71,84,100,81,97,84,80,97,74,92,86,94,89,82,77,71,74,78,79,76,68,74,75,72,66,63,63,89,89,86,82,80,79,87,84,80,86,82,84,82,79,74,85,72,85,74,69,81,80,75,72,77,89,87,99,93,91,100,82,84,96,88,80,73,82,73,64,96,67,70,75,70,68,77,65,40,15}', 11)
on conflict (id) do update set title = excluded.title, mood = excluded.mood, bpm = excluded.bpm, seconds = excluded.seconds, hook = excluded.hook, file = excluded.file, peaks = excluded.peaks, place = excluded.place;

-- ---------- Permisos ----------

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'social\_%' and proname <> 'social_can_join' loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
