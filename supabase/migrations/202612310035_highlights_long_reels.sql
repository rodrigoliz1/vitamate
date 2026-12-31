-- VITAMATE 0035: historias destacadas en el perfil y reels de hasta tres minutos.
-- Se puede ejecutar más de una vez.

alter table public.social_posts drop constraint if exists social_posts_video_seconds_check;
alter table public.social_posts add constraint social_posts_video_seconds_check check (video_seconds between 0.3 and 181);

create table if not exists public.social_highlights (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references public.social_profiles(user_id) on delete cascade,
  title text not null check (char_length(title) between 1 and 24),
  cover uuid references public.social_stories(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists social_highlights_author_idx on public.social_highlights (author, updated_at desc);
create table if not exists public.social_highlight_stories (
  highlight_id uuid not null references public.social_highlights(id) on delete cascade,
  story_id uuid not null references public.social_stories(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (highlight_id, story_id)
);
create index if not exists social_highlight_stories_story_idx on public.social_highlight_stories (story_id);

-- Destacar una historia la vuelve a enseñar a quienes la podían ver cuando se publicó, y a nadie más.
create or replace function public.social_highlight_visible(p_viewer uuid, p_story public.social_stories) returns boolean
language sql stable security definer set search_path = public as $$
  select (p_story.author = p_viewer or (p_story.hidden_at is null
      and not exists (select 1 from public.social_hidden h where h.user_id = p_viewer and h.content_id = p_story.id)
      and not exists (select 1 from jsonb_array_elements(coalesce(p_story.media->'stickers', '[]'::jsonb)) k left join public.social_posts p on p.id = (k->>'postId')::uuid
        where k->>'type' = 'post' and (p.id is null or p.hidden_at is not null or not public.social_can_see(p_viewer, p.author, p.audience)))))
    and public.social_can_see(p_viewer, p_story.author, coalesce(p_story.archived_from, p_story.audience));
$$;

create or replace function public.social_highlight_list(p_user uuid, p_other uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if p_user <> p_other and public.social_blocked(p_user, p_other) then raise exception 'FRIEND_NOT_FOUND'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'title', h.title, 'count', c.total, 'cover', jsonb_build_object('id', c.id, 'photo', c.photo, 'body', c.body, 'tone', c.tone)) order by h.updated_at desc)
    from public.social_highlights h cross join lateral (
      select s.id, s.photo, s.body, s.tone, count(*) over () as total from public.social_highlight_stories i join public.social_stories s on s.id = i.story_id
      where i.highlight_id = h.id and public.social_highlight_visible(p_user, s) order by s.id = h.cover desc nulls last, s.created_at limit 1) c
    where h.author = p_other), '[]'::jsonb);
end $$;

create or replace function public.social_highlight(p_user uuid, p_highlight uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_row public.social_highlights; v_stories jsonb;
begin
  select * into v_row from public.social_highlights where id = p_highlight;
  if v_row.id is null or (v_row.author <> p_user and public.social_blocked(p_user, v_row.author)) then raise exception 'STORY_NOT_FOUND'; end if;
  select jsonb_agg(case when v_row.author = p_user then public.social_story_kept(p_user, s)
      else jsonb_build_object('id', s.id, 'photo', s.photo, 'body', s.body, 'tone', s.tone, 'audience', coalesce(s.archived_from, s.audience), 'createdAt', s.created_at, 'seen', true,
        'liked', exists (select 1 from public.social_story_views v where v.story_id = s.id and v.viewer = p_user and v.liked),
        'media', case when s.media ? 'music' then s.media || jsonb_build_object('music', public.social_music_json(s.media->'music')) else s.media end)
        || case when jsonb_array_length(coalesce(s.media->'stickers', '[]'::jsonb)) > 0 then jsonb_build_object('results', public.social_story_results(p_user, s.id, s.author)) else '{}'::jsonb end end order by s.created_at)
    into v_stories from public.social_highlight_stories i join public.social_stories s on s.id = i.story_id where i.highlight_id = p_highlight and public.social_highlight_visible(p_user, s);
  if v_stories is null then raise exception 'STORY_NOT_FOUND'; end if;
  return jsonb_build_object('id', v_row.id, 'title', v_row.title, 'cover', v_row.cover, 'person', public.social_person(v_row.author), 'stories', v_stories);
end $$;

-- Crea (sin `p_highlight`) o cambia una destacada. La lista de historias reemplaza a la anterior.
create or replace function public.social_highlight_save(p_user uuid, p_highlight uuid, p_title text, p_ids uuid[], p_cover uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_highlight;
begin
  perform public.social_require_profile(p_user);
  if coalesce(cardinality(p_ids), 0) not between 1 and 100 or exists (select 1 from unnest(p_ids) i left join public.social_stories s on s.id = i and s.author = p_user where s.id is null) then raise exception 'STORY_NOT_FOUND'; end if;
  if v_id is null then
    if (select count(*) from public.social_highlights where author = p_user) >= 50 then raise exception 'HIGHLIGHT_LIMIT'; end if;
    insert into public.social_highlights (author, title, cover) values (p_user, p_title, coalesce(p_cover, p_ids[1])) returning id into v_id;
  else
    update public.social_highlights set title = p_title, cover = coalesce(p_cover, p_ids[1]), updated_at = case when exists (select 1 from unnest(p_ids) i where not exists (select 1 from public.social_highlight_stories h where h.highlight_id = v_id and h.story_id = i)) then now() else updated_at end where id = v_id and author = p_user;
    if not found then raise exception 'STORY_NOT_FOUND'; end if;
    delete from public.social_highlight_stories where highlight_id = v_id and story_id <> all (p_ids);
  end if;
  insert into public.social_highlight_stories (highlight_id, story_id) select v_id, i from unnest(p_ids) i on conflict do nothing;
  return v_id;
end $$;

-- Quitar la destacada no borra sus historias: siguen en el archivo.
create or replace function public.social_highlight_delete(p_user uuid, p_highlight uuid) returns void
language sql security definer set search_path = public as $$ delete from public.social_highlights where id = p_highlight and author = p_user; $$;

-- Una destacada se queda sin historias cuando se borran: entonces también se va.
create or replace function public.social_highlight_empty() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.social_highlights h where h.id = old.highlight_id and not exists (select 1 from public.social_highlight_stories i where i.highlight_id = h.id);
  return null;
end $$;
drop trigger if exists social_highlight_empty on public.social_highlight_stories;
create trigger social_highlight_empty after delete on public.social_highlight_stories for each row execute function public.social_highlight_empty();

create or replace function public.social_see_story(p_user uuid, p_story uuid, p_liked boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_row public.social_stories; v_live boolean;
begin
  perform public.social_require_profile(p_user);
  select * into v_row from public.social_stories where id = p_story and hidden_at is null;
  v_live := v_row.expires_at > now() and v_row.audience <> 'archived';
  if v_row.id is null or not (case when v_live then public.social_can_see(p_user, v_row.author, v_row.audience)
    else exists (select 1 from public.social_highlight_stories where story_id = p_story) and public.social_highlight_visible(p_user, v_row) end) then raise exception 'STORY_NOT_FOUND'; end if;
  if v_row.author = p_user then return; end if;
  insert into public.social_story_views (story_id, viewer, liked) values (p_story, p_user, coalesce(p_liked, false))
  on conflict (story_id, viewer) do update set liked = coalesce(p_liked, social_story_views.liked);
  if p_liked and v_live then perform public.social_notify(v_row.author, p_user, 'story_like', p_story); end if;
end $$;

-- Aunque se haya apagado guardar historias, lo destacado se conserva.
create or replace function public.social_purge_stories(p_user uuid) returns text[]
language sql security definer set search_path = public as $$
  with gone as (
    delete from public.social_stories where id in (
      select s.id from public.social_stories s join public.social_profiles a on a.user_id = s.author where s.expires_at < now() - interval '1 hour' and not a.keep_stories and s.audience <> 'archived'
        and not exists (select 1 from public.social_highlight_stories h where h.story_id = s.id)
        order by s.author = p_user desc, s.expires_at limit 100 for update of s skip locked)
    returning photo, media)
  select coalesce(array_agg(file), '{}') from gone, unnest(public.social_story_files(photo, media)) file;
$$;

do $$
declare v_table text; v_function regprocedure;
begin
  foreach v_table in array array['social_highlights', 'social_highlight_stories'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from anon, authenticated', v_table);
    execute format('grant select, insert, update, delete on public.%I to service_role', v_table);
  end loop;
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'social\_highlight%' or proname in ('social_see_story', 'social_purge_stories')) loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
