-- Etiquetas en fotos, menciones ocultas o posteriores, historias compartidas, seguimiento de VITACOACH y versión de la app.
-- Todo es aditivo: no borra ni cambia datos existentes.

alter table public.social_notices drop constraint if exists social_notices_kind_check;
alter table public.social_notices add constraint social_notices_kind_check check (kind in ('request', 'accepted', 'follow', 'like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention', 'tag', 'story_like', 'story_mention', 'story_repost', 'story_answer', 'message', 'cheer', 'challenge', 'challenge_joined', 'workout_accepted', 'missed_call', 'moment_reaction', 'game_invite', 'game_turn', 'game_over', 'live', 'shop_order', 'shop_message', 'shop_question', 'shop_answer', 'shop_review', 'shop_saved'));

alter table public.social_profiles add column if not exists tags_from text not null default 'known' check (tags_from in ('everyone', 'known', 'nobody'));

-- Personas señaladas en una foto: lugar de 0 a 1 dentro de ella.
create table if not exists public.social_post_people (
  post_id uuid not null references public.social_posts(id) on delete cascade,
  person uuid not null references auth.users(id) on delete cascade,
  photo smallint not null default 0 check (photo between 0 and 3),
  x real not null check (x between 0 and 1),
  y real not null check (y between 0 and 1),
  created_at timestamptz not null default now(),
  primary key (post_id, person)
);
create index if not exists social_post_people_person_idx on public.social_post_people (person, created_at desc);
alter table public.social_post_people enable row level security;

-- Menciones de una historia que no van dibujadas. Las ocultas sólo las ven su autor y la persona mencionada.
create table if not exists public.social_story_people (
  story_id uuid not null references public.social_stories(id) on delete cascade,
  person uuid not null references auth.users(id) on delete cascade,
  hidden boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (story_id, person)
);
create index if not exists social_story_people_person_idx on public.social_story_people (person, created_at desc);
alter table public.social_story_people enable row level security;
create index if not exists social_stories_stickers_idx on public.social_stories using gin ((media->'stickers') jsonb_path_ops);

create or replace function public.social_quiet_group(p_kind text) returns text
language sql immutable set search_path = public as $$
  select case when p_kind like 'shop\_%' then 'shop' when p_kind like 'game\_%' then 'games' when p_kind in ('message', 'missed_call') then 'messages'
    when p_kind in ('like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention', 'tag', 'story_repost', 'story_like', 'story_mention', 'story_answer', 'moment_reaction', 'live') then 'posts'
    when p_kind in ('cheer', 'challenge', 'challenge_joined', 'workout_accepted') then 'challenges' else 'people' end;
$$;

-- A quién se puede etiquetar o mencionar en una historia: lo decide cada persona.
create or replace function public.social_taggable(p_actor uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_actor <> p_person and not public.social_blocked(p_actor, p_person) and exists (select 1 from public.social_profiles s where s.user_id = p_person and not s.official and (s.tags_from = 'everyone'
    or (s.tags_from = 'known' and (public.social_are_friends(p_actor, p_person) or exists (select 1 from public.social_follows where follower = p_person and followee = p_actor)))));
$$;

create or replace function public.social_mentioned(p_actor uuid, p_text text, p_author uuid, p_audience text) returns setof uuid
language sql stable security definer set search_path = public as $$
  select s.user_id from public.social_profiles s
  where s.username in (select distinct lower(found[1]) from regexp_matches(coalesce(p_text, ''), '(?:^|[^A-Za-z0-9_@])@([A-Za-z][A-Za-z0-9_]{2,19})', 'g') found limit 5)
    and s.user_id <> p_actor and s.tags_from <> 'nobody' and not public.social_blocked(p_actor, s.user_id) and public.social_can_see(s.user_id, p_author, p_audience);
$$;

-- Sugerencias al escribir una arroba o al etiquetar: primero la gente cercana.
create or replace function public.social_mentionable(p_user uuid, p_query text, p_tag boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  with asked as (select public.social_plain(coalesce(p_query, '')) as q),
  found as (
    select s.user_id, s.username, near.rank, s.username = q as exact
    from asked, public.social_profiles s left join public.profiles p on p.id = s.user_id
    cross join lateral (select case when public.social_are_friends(p_user, s.user_id) then 0
      when exists (select 1 from public.social_follows where follower = p_user and followee = s.user_id) then 1
      when exists (select 1 from public.social_follows where follower = s.user_id and followee = p_user) then 2 else 3 end as rank) near
    where s.user_id <> p_user and not s.official and not public.social_blocked(p_user, s.user_id) and s.tags_from <> 'nobody'
      and (near.rank < 3 or (s.searchable and char_length(q) >= 2) or s.username = q)
      and (q = '' or starts_with(s.username, q) or starts_with(public.social_plain(p.preferred_name), q) or strpos(public.social_plain(p.preferred_name), ' ' || q) > 0)
      and (not p_tag or public.social_taggable(p_user, s.user_id))
    order by exact desc, near.rank, s.username limit 20)
  select coalesce(jsonb_agg(public.social_person(user_id) order by exact desc, rank, username), '[]'::jsonb) from found;
$$;

-- A quién le quedó un aviso por entregar de lo que esta persona acaba de hacer.
create or replace function public.social_told(p_user uuid, p_entity uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(distinct user_id), '[]'::jsonb) from public.social_notices
  where actor = p_user and entity = p_entity and delivered_at is null and read_at is null and created_at > now() - interval '2 minutes';
$$;

-- ---------- Publicaciones ----------

-- Deja justo estas etiquetas. Sólo avisa a quien es nuevo; quien ya estaba se queda aunque haya cambiado sus ajustes.
create or replace function public.social_tag_post(p_user uuid, p_post uuid, p_people jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_row public.social_posts; v_item jsonb; v_person uuid;
begin
  select * into v_row from public.social_posts where id = p_post and author = p_user;
  if v_row.id is null then raise exception 'POST_NOT_FOUND'; end if;
  delete from public.social_notices n using public.social_post_people t where t.post_id = p_post and n.entity = p_post and n.kind = 'tag' and n.user_id = t.person
    and not exists (select 1 from jsonb_array_elements(p_people) k where (k->>'id')::uuid = t.person);
  delete from public.social_post_people t where t.post_id = p_post and not exists (select 1 from jsonb_array_elements(p_people) k where (k->>'id')::uuid = t.person);
  for v_item in select value from jsonb_array_elements(p_people) limit 20 loop
    v_person := (v_item->>'id')::uuid;
    if exists (select 1 from public.social_post_people where post_id = p_post and person = v_person) then
      update public.social_post_people set photo = (v_item->>'slot')::smallint, x = (v_item->>'x')::real, y = (v_item->>'y')::real where post_id = p_post and person = v_person;
    elsif public.social_taggable(p_user, v_person) and public.social_can_see(v_person, p_user, v_row.audience) then
      insert into public.social_post_people (post_id, person, photo, x, y) values (p_post, v_person, (v_item->>'slot')::smallint, (v_item->>'x')::real, (v_item->>'y')::real);
      perform public.social_notify(v_person, p_user, 'tag', p_post);
    end if;
  end loop;
end $$;

create or replace function public.social_untag_post(p_user uuid, p_post uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.social_post_people where post_id = p_post and person = p_user;
  delete from public.social_notices where entity = p_post and user_id = p_user and kind = 'tag';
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
    -- Cada quien ve sólo los productos que puede comprar; lo pausado o borrado desaparece solo.
    || case when cardinality(p.products) > 0 then jsonb_build_object('products', coalesce((select jsonb_agg(public.shop_card(p_user, s) order by array_position(p.products, s.id)) from public.shop_products s where s.id = any(p.products) and public.shop_visible(p_user, s)), '[]'::jsonb)) else '{}'::jsonb end
    || case when cardinality(p.products) > 0 and p.author = p_user then jsonb_build_object('productOpens', (select count(distinct o.viewer) from public.social_product_opens o where o.post_id = p.id)) else '{}'::jsonb end
    || coalesce((select jsonb_build_object('people', jsonb_agg(public.social_person(t.person) || jsonb_build_object('slot', t.photo, 'x', t.x, 'y', t.y) order by t.photo, t.created_at))
      from public.social_post_people t where t.post_id = p.id and not public.social_blocked(p_user, t.person) having count(*) > 0), '{}'::jsonb)
    || case when p.paid_promo then '{"paidPromo": true}'::jsonb else '{}'::jsonb end
    || case when p.audience = 'archived' then '{"archived": true}'::jsonb else '{}'::jsonb end
  from public.social_posts p where p.id = p_post;
$$;

create or replace function public.social_create_post(p_user uuid, p_post jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_person uuid; v_products uuid[] := array(select value::uuid from jsonb_array_elements_text(coalesce(nullif(p_post->'products', 'null'::jsonb), '[]'::jsonb)));
begin
  perform public.social_require_profile(p_user);
  if (select count(*) from public.social_posts where author = p_user and created_at > now() - interval '1 day') >= 30 then raise exception 'POST_LIMIT'; end if;
  if cardinality(v_products) > 0 then
    perform public.shop_member(p_user);
    if (select count(*) from public.shop_products s where s.id = any(v_products) and s.hidden_at is null and not s.paused and public.shop_visible(p_user, s)) <> cardinality(v_products) then raise exception 'PRODUCT_NOT_FOUND'; end if;
  end if;
  insert into public.social_posts (author, body, photos, card, audience, ratio, video, video_seconds, music, products, paid_promo)
  values (p_user, coalesce(p_post->>'body', ''), array(select jsonb_array_elements_text(coalesce(p_post->'photos', '[]'::jsonb))), nullif(p_post->'card', 'null'::jsonb), p_post->>'audience', (p_post->>'ratio')::real, p_post->>'video', (p_post->>'videoSeconds')::real, public.social_save_music(p_post->'music'),
    v_products, cardinality(v_products) > 0 and coalesce((p_post->>'paidPromo')::boolean, false))
  returning id into v_id;
  for v_person in select public.social_mentioned(p_user, p_post->>'body', p_user, p_post->>'audience') loop
    perform public.social_notify(v_person, p_user, 'mention', v_id, p_post->>'body');
  end loop;
  if jsonb_typeof(p_post->'people') = 'array' then perform public.social_tag_post(p_user, v_id, p_post->'people'); end if;
  return public.social_post_json(p_user, v_id);
end $$;

-- Con un valor por defecto para las etiquetas, la API anterior sigue funcionando mientras se publica la nueva.
drop function if exists public.social_edit_post(uuid, uuid, text, text);
create or replace function public.social_edit_post(p_user uuid, p_post uuid, p_body text, p_audience text, p_people jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_old text; v_person uuid;
begin
  perform public.social_require_profile(p_user);
  select body into v_old from public.social_posts where id = p_post and author = p_user for update;
  update public.social_posts set body = p_body, audience = p_audience, edited_at = case when body is distinct from p_body then now() else edited_at end
  where id = p_post and author = p_user and audience <> 'archived' and (p_body <> '' or cardinality(photos) > 0 or card is not null);
  if not found then raise exception 'POST_NOT_FOUND'; end if;
  -- Sólo se avisa a quien se mencionó ahora.
  for v_person in select m from public.social_mentioned(p_user, p_body, p_user, p_audience) m except select m from public.social_mentioned(p_user, v_old, p_user, p_audience) m loop
    if not exists (select 1 from public.social_notices where user_id = v_person and actor = p_user and kind = 'mention' and entity = p_post and comment_id is null) then perform public.social_notify(v_person, p_user, 'mention', p_post, p_body); end if;
  end loop;
  if p_people is not null then perform public.social_tag_post(p_user, p_post, p_people); end if;
  return public.social_post_json(p_user, p_post);
end $$;

create or replace function public.social_archive_post(p_user uuid, p_post uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_on then update public.social_posts set archived_from = audience, archived_at = now(), audience = 'archived' where id = p_post and author = p_user and audience <> 'archived';
  else update public.social_posts set audience = coalesce(archived_from, 'friends'), archived_from = null, archived_at = null where id = p_post and author = p_user and audience = 'archived'; end if;
  if not found and not exists (select 1 from public.social_posts where id = p_post and author = p_user) then raise exception 'POST_NOT_FOUND'; end if;
  -- Un aviso no debe llevar a algo que ya no se ve.
  if p_on then delete from public.social_notices where entity = p_post and user_id <> p_user and kind in ('like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention', 'tag'); end if;
end $$;

create or replace function public.social_delete_post(p_user uuid, p_post uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_files text[];
begin
  delete from public.social_posts where id = p_post and author = p_user returning array_remove(photos || video, null) into v_files;
  if v_files is null then raise exception 'POST_NOT_FOUND'; end if;
  delete from public.social_notices where entity = p_post and kind in ('like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention', 'tag');
  return v_files;
end $$;

-- ---------- Historias ----------

-- La historia menciona a esta persona, a la vista u oculta, o comparte una suya.
create or replace function public.social_story_names(p_person uuid, p_story public.social_stories) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.social_story_people where story_id = p_story.id and person = p_person)
    or exists (select 1 from jsonb_array_elements(coalesce(p_story.media->'stickers', '[]'::jsonb)) k
      where (k->>'type' = 'mention' and k->>'userId' = p_person::text and not k ? 'gone') or (k->>'type' = 'story' and k->>'authorId' = p_person::text));
$$;

-- Lo que alguien comparte en su historia sólo lo ve quien podría ver lo original.
create or replace function public.social_story_shares(p_viewer uuid, p_story public.social_stories) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from jsonb_array_elements(coalesce(p_story.media->'stickers', '[]'::jsonb)) k left join public.social_posts p on k->>'type' = 'post' and p.id = (k->>'postId')::uuid
    where (k->>'type' = 'post' and (p.id is null or p.hidden_at is not null or not public.social_can_see(p_viewer, p.author, p.audience)))
      or (k->>'type' = 'story' and (public.social_blocked(p_story.author, (k->>'authorId')::uuid) or not public.social_can_see(p_viewer, (k->>'authorId')::uuid, k->>'audience'))));
$$;

-- Mencionar a alguien le deja ver esa historia, aunque no esté entre sus amistades.
create or replace function public.social_story_visible(p_viewer uuid, p_story public.social_stories) returns boolean
language sql stable security definer set search_path = public as $$
  select p_story.expires_at > now() and p_story.audience <> 'archived' and (p_story.hidden_at is null or p_story.author = p_viewer)
    and (public.social_can_see(p_viewer, p_story.author, p_story.audience) or (not public.social_blocked(p_viewer, p_story.author) and public.social_story_names(p_viewer, p_story)))
    and not exists (select 1 from public.social_hidden h where h.user_id = p_viewer and h.content_id = p_story.id)
    and public.social_story_shares(p_viewer, p_story);
$$;

-- Se puede llevar a la propia historia si te mencionan, no es sólo para mejores amigos y no trae contenido de alguien más.
create or replace function public.social_story_repostable(p_user uuid, p_story public.social_stories) returns boolean
language sql stable security definer set search_path = public as $$
  select p_story.author <> p_user and p_story.audience <> 'close' and public.social_story_names(p_user, p_story)
    and not exists (select 1 from jsonb_array_elements(coalesce(p_story.media->'stickers', '[]'::jsonb)) k where k->>'type' in ('post', 'story'));
$$;

create or replace function public.social_story_json(p_user uuid, p_story public.social_stories) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_story.id, 'photo', p_story.photo, 'body', p_story.body, 'tone', p_story.tone, 'audience', p_story.audience, 'createdAt', p_story.created_at,
      'seen', v.viewer is not null, 'liked', coalesce(v.liked, false),
      'media', case when p_story.media ? 'music' then p_story.media || jsonb_build_object('music', public.social_music_json(p_story.media->'music')) else p_story.media end)
    || case when jsonb_array_length(coalesce(p_story.media->'stickers', '[]'::jsonb)) > 0 then jsonb_build_object('results', public.social_story_results(p_user, p_story.id, p_story.author)) else '{}'::jsonb end
    || coalesce((select jsonb_build_object('people', jsonb_agg(public.social_person(t.person) || jsonb_build_object('hidden', t.hidden) order by t.created_at))
      from public.social_story_people t where t.story_id = p_story.id and (not t.hidden or p_user in (p_story.author, t.person)) and not public.social_blocked(p_user, t.person) having count(*) > 0), '{}'::jsonb)
    || case when p_story.author = p_user then jsonb_build_object('views', (select count(*) from public.social_story_views w where w.story_id = p_story.id))
      when public.social_story_names(p_user, p_story) then jsonb_build_object('named', true, 'repostable', public.social_story_repostable(p_user, p_story)) else '{}'::jsonb end
  from (select 1) one left join public.social_story_views v on v.story_id = p_story.id and v.viewer = p_user;
$$;

create or replace function public.social_story_rail(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with around as (
    select s.id from public.social_stories s where s.expires_at > now() and (s.author = p_user or s.author in (select followee from public.social_follows where follower = p_user))
    union select story_id from public.social_story_people where person = p_user
    union select s.id from public.social_stories s where s.media->'stickers' @> jsonb_build_array(jsonb_build_object('type', 'mention', 'userId', p_user))),
  visible as (select s.author, s.created_at, public.social_story_json(p_user, s) as story from public.social_stories s where s.id in (select id from around) and public.social_story_visible(p_user, s))
  select coalesce(jsonb_agg(jsonb_build_object('person', public.social_person(author), 'seen', all_seen, 'stories', stories) order by author = p_user desc, all_seen, latest desc), '[]'::jsonb)
  from (select author, bool_and((story->>'seen')::boolean or author = p_user) as all_seen, max(created_at) as latest, jsonb_agg(story order by created_at) as stories from visible group by author) people;
$$;

-- Una sola, para abrir un aviso o la original de una compartida.
create or replace function public.social_story_one(p_user uuid, p_story uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_row public.social_stories;
begin
  select * into v_row from public.social_stories where id = p_story;
  if v_row.id is null or not public.social_story_visible(p_user, v_row) then raise exception 'STORY_NOT_FOUND'; end if;
  return jsonb_build_object('person', public.social_person(v_row.author), 'seen', false, 'stories', jsonb_build_array(public.social_story_json(p_user, v_row)));
end $$;

-- Deja justo estas menciones fuera del dibujo. Sólo avisa a quien es nuevo.
create or replace function public.social_story_mention(p_user uuid, p_story uuid, p_people jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.social_stories; v_item jsonb; v_person uuid;
begin
  select * into v_row from public.social_stories where id = p_story and author = p_user and audience <> 'archived' and expires_at > now();
  if v_row.id is null then raise exception 'STORY_NOT_FOUND'; end if;
  delete from public.social_notices n using public.social_story_people t where t.story_id = p_story and n.entity = p_story and n.kind = 'story_mention' and n.user_id = t.person
    and not exists (select 1 from jsonb_array_elements(p_people) k where (k->>'id')::uuid = t.person);
  delete from public.social_story_people t where t.story_id = p_story and not exists (select 1 from jsonb_array_elements(p_people) k where (k->>'id')::uuid = t.person);
  for v_item in select value from jsonb_array_elements(p_people) limit 20 loop
    v_person := (v_item->>'id')::uuid;
    if exists (select 1 from public.social_story_people where story_id = p_story and person = v_person) then
      update public.social_story_people set hidden = coalesce((v_item->>'hidden')::boolean, true) where story_id = p_story and person = v_person;
    elsif public.social_taggable(p_user, v_person) and not public.social_story_names(v_person, v_row) then
      insert into public.social_story_people (story_id, person, hidden) values (p_story, v_person, coalesce((v_item->>'hidden')::boolean, true));
      perform public.social_notify(v_person, p_user, 'story_mention', p_story);
    end if;
  end loop;
  return public.social_story_json(p_user, v_row);
end $$;

-- La mención dibujada conserva su lugar en la lista: las respuestas de encuestas se guardan por posición.
create or replace function public.social_story_unmention(p_user uuid, p_story uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.social_story_people where story_id = p_story and person = p_user;
  update public.social_stories set media = media || jsonb_build_object('stickers', (select jsonb_agg(case when s->>'type' = 'mention' and s->>'userId' = p_user::text then s || '{"gone": true, "username": ""}'::jsonb else s end order by place) from jsonb_array_elements(media->'stickers') with ordinality as list(s, place)))
  where id = p_story and media->'stickers' @> jsonb_build_array(jsonb_build_object('type', 'mention', 'userId', p_user));
  delete from public.social_notices where entity = p_story and user_id = p_user and kind = 'story_mention';
end $$;

-- Si su autor la quita, la archiva o la oculta moderación, también deja de verse donde se compartió. Vencer a las 24 horas no cuenta.
create or replace function public.social_story_withdraw(p_story uuid) returns void
language sql security definer set search_path = public as $$
  update public.social_stories set hidden_at = coalesce(hidden_at, now()) where media->'stickers' @> jsonb_build_array(jsonb_build_object('type', 'story', 'storyId', p_story));
$$;
create or replace function public.social_story_withdrawn() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_story_withdraw(new.id);
  return null;
end $$;
drop trigger if exists social_story_withdrawn on public.social_stories;
create trigger social_story_withdrawn after update of audience, hidden_at on public.social_stories for each row
  when ((new.audience in ('archived', 'close') and old.audience is distinct from new.audience) or (new.hidden_at is not null and old.hidden_at is null)) execute function public.social_story_withdrawn();

create or replace function public.social_create_story(p_user uuid, p_story jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_source public.social_stories; v_media jsonb := nullif(p_story->'media', 'null'::jsonb); v_stickers jsonb; v_person uuid;
begin
  perform public.social_require_profile(p_user);
  if (select count(*) from public.social_stories where author = p_user and created_at > now() - interval '1 day') >= 30 then raise exception 'POST_LIMIT'; end if;
  if v_media ? 'stickers' then
    -- Sólo se lleva a una historia lo propio o lo que su autor dejó a la vista de cualquiera.
    for v_person in select (s->>'postId')::uuid from jsonb_array_elements(v_media->'stickers') s where s->>'type' = 'post' loop
      perform public.social_visible_post(p_user, v_person);
      if not exists (select 1 from public.social_posts p join public.social_profiles a on a.user_id = p.author where p.id = v_person and (p.author = p_user or p.audience = 'everyone' or (p.audience = 'followers' and a.is_open))) then raise exception 'STORY_POST'; end if;
    end loop;
    for v_person in select (s->>'storyId')::uuid from jsonb_array_elements(v_media->'stickers') s where s->>'type' = 'story' loop
      select * into v_source from public.social_stories where id = v_person;
      if v_source.id is null or not public.social_story_visible(p_user, v_source) or not public.social_story_repostable(p_user, v_source) then raise exception 'STORY_REPOST'; end if;
    end loop;
    -- Los nombres salen de la base, no de lo que diga el teléfono; sólo se menciona a quien lo permite.
    select coalesce(jsonb_agg(case when s->>'type' = 'mention' then s || jsonb_build_object('username', (select username from public.social_profiles where user_id = (s->>'userId')::uuid))
      when s->>'type' = 'story' then s || (select jsonb_build_object('authorId', o.author, 'audience', o.audience, 'username', a.username) from public.social_stories o join public.social_profiles a on a.user_id = o.author where o.id = (s->>'storyId')::uuid) else s end order by place), '[]'::jsonb)
    into v_stickers from jsonb_array_elements(v_media->'stickers') with ordinality as list(s, place)
    where s->>'type' <> 'mention' or public.social_taggable(p_user, (s->>'userId')::uuid);
    v_media := v_media || jsonb_build_object('stickers', v_stickers);
  end if;
  if v_media ? 'music' then v_media := v_media || jsonb_build_object('music', public.social_save_music(v_media->'music')); end if;
  insert into public.social_stories (author, photo, body, tone, audience, media)
  values (p_user, p_story->>'photo', coalesce(p_story->>'body', ''), coalesce((p_story->>'tone')::smallint, 0), p_story->>'audience', v_media) returning id into v_id;
  for v_person in select distinct (s->>'userId')::uuid from jsonb_array_elements(coalesce(v_stickers, '[]'::jsonb)) s where s->>'type' = 'mention' loop
    perform public.social_notify(v_person, p_user, 'story_mention', v_id);
  end loop;
  for v_person in select distinct (s->>'authorId')::uuid from jsonb_array_elements(coalesce(v_stickers, '[]'::jsonb)) s where s->>'type' = 'story' loop
    perform public.social_notify(v_person, p_user, 'story_repost', v_id);
  end loop;
  if jsonb_typeof(p_story->'people') = 'array' and jsonb_array_length(p_story->'people') > 0 then perform public.social_story_mention(p_user, v_id, p_story->'people'); end if;
  return v_id;
end $$;

create or replace function public.social_see_story(p_user uuid, p_story uuid, p_liked boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_row public.social_stories; v_live boolean;
begin
  perform public.social_require_profile(p_user);
  select * into v_row from public.social_stories where id = p_story and hidden_at is null;
  v_live := v_row.expires_at > now() and v_row.audience <> 'archived';
  if v_row.id is null or not (case when v_live then public.social_story_visible(p_user, v_row)
    else exists (select 1 from public.social_highlight_stories where story_id = p_story) and public.social_highlight_visible(p_user, v_row) end) then raise exception 'STORY_NOT_FOUND'; end if;
  if v_row.author = p_user then return; end if;
  insert into public.social_story_views (story_id, viewer, liked) values (p_story, p_user, coalesce(p_liked, false))
  on conflict (story_id, viewer) do update set liked = coalesce(p_liked, social_story_views.liked);
  if p_liked and v_live then perform public.social_notify(v_row.author, p_user, 'story_like', p_story); end if;
end $$;

create or replace function public.social_answer_story(p_user uuid, p_story uuid, p_sticker integer, p_choice integer, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_sticker jsonb; v_known boolean;
begin
  perform public.social_require_profile(p_user);
  select author, media->'stickers'->p_sticker into v_author, v_sticker from public.social_stories s
  where id = p_story and hidden_at is null and public.social_story_visible(p_user, s);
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

create or replace function public.social_highlight_visible(p_viewer uuid, p_story public.social_stories) returns boolean
language sql stable security definer set search_path = public as $$
  select (p_story.author = p_viewer or (p_story.hidden_at is null
      and not exists (select 1 from public.social_hidden h where h.user_id = p_viewer and h.content_id = p_story.id)
      and public.social_story_shares(p_viewer, p_story)))
    and public.social_can_see(p_viewer, p_story.author, coalesce(p_story.archived_from, p_story.audience));
$$;

create or replace function public.social_report(p_user uuid, p_type text, p_id uuid, p_reason text, p_evidence jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_text text; v_evidence jsonb;
begin
  if not exists (select 1 from public.social_profiles where user_id = p_user) then raise exception 'USERNAME_REQUIRED'; end if;
  if p_type = 'post' then select author, body into v_author, v_text from public.social_posts where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'comment' then select c.author, c.body into v_author, v_text from public.social_comments c join public.social_posts p on p.id = c.post_id where c.id = p_id and public.social_can_see(p_user, p.author, p.audience);
  elsif p_type = 'story' then select author, body into v_author, v_text from public.social_stories s where id = p_id and (public.social_can_see(p_user, author, audience) or public.social_story_names(p_user, s));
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

create or replace function public.social_archive_story(p_user uuid, p_story uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_on then update public.social_stories set archived_from = audience, archived_at = now(), audience = 'archived' where id = p_story and author = p_user and audience <> 'archived';
  -- Sólo vuelve a verse si aún no pasan sus 24 horas.
  else update public.social_stories set audience = coalesce(archived_from, 'friends'), archived_from = null, archived_at = null where id = p_story and author = p_user and audience = 'archived' and expires_at > now(); end if;
  if not found and (not p_on or not exists (select 1 from public.social_stories where id = p_story and author = p_user)) then raise exception 'STORY_NOT_FOUND'; end if;
  if p_on then delete from public.social_notices where entity = p_story and user_id <> p_user and kind in ('story_mention', 'story_repost', 'story_answer'); end if;
end $$;

create or replace function public.social_delete_story(p_user uuid, p_story uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_files text[];
begin
  delete from public.social_stories where id = p_story and author = p_user returning public.social_story_files(photo, media) into v_files;
  if not found then raise exception 'STORY_NOT_FOUND'; end if;
  perform public.social_story_withdraw(p_story);
  delete from public.social_notices where kind in ('story_like', 'story_mention', 'story_repost', 'story_answer') and entity = p_story;
  return v_files;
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
    tags_from = case when p_changes ? 'tagsFrom' then p_changes->>'tagsFrom' else tags_from end,
    quiet = case when p_changes ? 'quiet' then array(select jsonb_array_elements_text(p_changes->'quiet')) else quiet end,
    updated_at = now()
  where user_id = p_user;
  -- Devuelve la foto que dejó de usarse, para borrarla del almacén.
  return case when p_changes ? 'avatar' and v_old is distinct from p_changes->>'avatar' then v_old end;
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
    || case when p_user = p_other then jsonb_build_object('quiet', v_row.quiet, 'searchable', v_row.searchable, 'keepStories', v_row.keep_stories, 'tagsFrom', v_row.tags_from)
        || case when public.social_can_verify(p_user) then '{"canVerify": true}'::jsonb else '{}'::jsonb end
      else public.social_common(p_user, p_other) || case when v_friend then jsonb_strip_nulls(jsonb_build_object('together', public.social_streak(p_user, p_other))) else '{}'::jsonb end end
    || case when v_friend and v_row.sharing then public.social_activity(p_other, p_today) else '{}'::jsonb end;
end $$;

-- ---------- VITACOACH ----------

alter table public.notification_devices add column if not exists coach boolean not null default true;
create table if not exists public.coach_followups (
  user_id uuid primary key references auth.users(id) on delete cascade,
  step smallint not null default 0,
  sent_at timestamptz not null default now()
);
alter table public.coach_followups enable row level security;

-- Toma a quién escribirle hoy. Cuenta desde la última plática: a los 4, 9, 18 y 28 días, y luego deja de insistir.
-- Se aparta al tomarse, así que repetir la tarea el mismo día no escribe dos veces.
create or replace function public.coach_followups_due(p_now timestamptz default now()) returns jsonb
language sql security definer set search_path = public as $$
  with phones as (
    select distinct on (d.user_id) d.user_id, coalesce(z.name, 'America/Mexico_City') as zone, d.locale, d.last_seen_at, min(d.created_at) over (partition by d.user_id) as since
    from public.notification_devices d left join pg_timezone_names z on z.name = d.timezone
    where d.platform = 'ios' and d.active and d.coach order by d.user_id, d.last_seen_at desc),
  quiet as (
    select f.*, greatest(f.since, t.last_message_at, (select max(m.created_at) from public.coach_messages m where m.user_id = f.user_id and m.role = 'user')) as talked
    from phones f left join public.coach_threads t on t.user_id = f.user_id
    join public.subscription_entitlements e on e.user_id = f.user_id and e.plan = 'premium' and e.status in ('trialing', 'active') and (e.current_period_end is null or e.current_period_end > p_now)),
  turn as (
    select q.*, case when s.sent_at > q.talked then s.step else 0 end as step, s.sent_at, floor(extract(epoch from p_now - q.last_seen_at) / 86400)::int as away
    from quiet q left join public.coach_followups s on s.user_id = q.user_id),
  due as (
    select * from turn where step < 4 and p_now - talked >= make_interval(days => (array[4, 9, 18, 28])[step + 1]) and (sent_at is null or p_now - sent_at > interval '100 hours')
      and extract(hour from p_now at time zone zone) between 9 and 20
      -- Esos días el teléfono ya manda su propio recordatorio.
      and away <> all (array[3, 5, 7, 10, 14, 21, 30]) order by talked desc limit 200),
  taken as (
    insert into public.coach_followups (user_id, step, sent_at) select user_id, step + 1, p_now from due
    on conflict (user_id) do update set step = excluded.step, sent_at = excluded.sent_at where coach_followups.sent_at < p_now - interval '20 hours' returning user_id, step)
  select coalesce(jsonb_agg(jsonb_build_object('user', d.user_id, 'step', k.step, 'away', d.away,
    'locale', coalesce((select p.locale from public.profiles p where p.id = d.user_id), d.locale), 'name', (select nullif(trim(p.preferred_name), '') from public.profiles p where p.id = d.user_id))), '[]'::jsonb) from due d join taken k on k.user_id = d.user_id;
$$;

-- ---------- Versión de la app ----------

-- La última versión que ya abrió alguien desde TestFlight o la App Store. Antes de eso, nadie tiene que actualizar.
create table if not exists public.app_releases (
  platform text primary key check (platform in ('ios')),
  build integer not null,
  updated_at timestamptz not null default now()
);
alter table public.app_releases enable row level security;
create or replace function public.app_release(p_build integer, p_newest integer) returns integer
language plpgsql security definer set search_path = public as $$
begin
  if p_build = p_newest then
    insert into public.app_releases (platform, build) values ('ios', p_build) on conflict (platform) do update set build = excluded.build, updated_at = now() where app_releases.build < excluded.build;
  end if;
  return coalesce((select build from public.app_releases where platform = 'ios'), 0);
end $$;

do $$
declare f text;
begin
  foreach f in array array['social_quiet_group(text)', 'social_taggable(uuid,uuid)', 'social_mentionable(uuid,text,boolean)', 'social_told(uuid,uuid)', 'social_tag_post(uuid,uuid,jsonb)', 'social_untag_post(uuid,uuid)', 'social_edit_post(uuid,uuid,text,text,jsonb)', 'social_story_names(uuid,public.social_stories)', 'social_story_shares(uuid,public.social_stories)', 'social_story_visible(uuid,public.social_stories)', 'social_story_repostable(uuid,public.social_stories)', 'social_story_json(uuid,public.social_stories)', 'social_story_one(uuid,uuid)', 'social_story_mention(uuid,uuid,jsonb)', 'social_story_unmention(uuid,uuid)', 'social_story_withdraw(uuid)', 'social_story_withdrawn()', 'coach_followups_due(timestamptz)', 'app_release(integer,integer)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
revoke all on public.social_post_people, public.social_story_people, public.coach_followups, public.app_releases from anon, authenticated;
