-- VITAMATE 0032: comentarios fijados y videos que llevan a productos de VITASHOP.
-- Se puede ejecutar más de una vez.

-- ---------- Comentarios fijados ----------

alter table public.social_comments add column if not exists pinned_at timestamptz;

create or replace function public.social_comment_json(p_user uuid, p_comment public.social_comments) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_comment.id, 'author', public.social_person(p_comment.author), 'body', p_comment.body, 'createdAt', p_comment.created_at, 'parentId', p_comment.parent_id,
    'likes', (select count(*) from public.social_comment_likes l where l.comment_id = p_comment.id),
    'liked', exists (select 1 from public.social_comment_likes l where l.comment_id = p_comment.id and l.user_id = p_user))
    || case when p_comment.pinned_at is not null then '{"pinned": true}'::jsonb else '{}'::jsonb end;
$$;

-- Lo fijado llega aunque la conversación sea muy larga.
create or replace function public.social_open_post(p_user uuid, p_post uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.social_visible_post(p_user, p_post);
  return public.social_post_json(p_user, p_post) || jsonb_build_object('thread', coalesce((
    select jsonb_agg(public.social_comment_json(p_user, row(latest.*)::public.social_comments) order by latest.created_at)
    from (select c.* from public.social_visible_comments(p_user, p_post) c order by (c.pinned_at is not null) desc, c.created_at desc limit 400) latest), '[]'::jsonb));
end $$;

-- Sólo quien publicó, hasta tres. Devuelve a quién avisar.
create or replace function public.social_pin_comment(p_user uuid, p_comment uuid, p_on boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_row public.social_comments;
begin
  perform public.social_require_profile(p_user);
  select * into v_row from public.social_comments where id = p_comment;
  -- El candado evita pasar de tres con dos toques a la vez.
  perform 1 from public.social_posts where id = v_row.post_id and author = p_user for update;
  if not found then raise exception 'COMMENT_NOT_FOUND'; end if;
  if not p_on then update public.social_comments set pinned_at = null where id = p_comment; return null; end if;
  if v_row.parent_id is not null or not exists (select 1 from public.social_visible_comments(p_user, v_row.post_id) where id = p_comment) then raise exception 'COMMENT_NOT_FOUND'; end if;
  if (select count(*) from public.social_visible_comments(p_user, v_row.post_id) where pinned_at is not null and id <> p_comment) >= 3 then raise exception 'PIN_LIMIT'; end if;
  update public.social_comments set pinned_at = now() where id = p_comment and pinned_at is null;
  if not found or v_row.author = p_user then return null; end if;
  if exists (select 1 from public.social_notices where user_id = v_row.author and actor = p_user and kind = 'comment_pin' and comment_id = p_comment) then return null; end if;
  perform public.social_notify_comment(v_row.author, p_user, 'comment_pin', v_row.post_id, p_comment, v_row.body);
  return v_row.author;
end $$;

-- ---------- Productos en un video ----------

alter table public.social_posts add column if not exists products uuid[] not null default '{}';
alter table public.social_posts add column if not exists paid_promo boolean not null default false;
alter table public.social_posts drop constraint if exists social_posts_products_check;
alter table public.social_posts add constraint social_posts_products_check check (cardinality(products) <= 3 and (cardinality(products) = 0 or video is not null));
create index if not exists social_posts_products_idx on public.social_posts using gin (products) where products <> '{}';

-- Una persona cuenta una vez por producto y video.
create table if not exists public.social_product_opens (
  post_id uuid not null references public.social_posts(id) on delete cascade,
  product_id uuid not null references public.shop_products(id) on delete cascade,
  viewer uuid not null references public.social_profiles(user_id) on delete cascade,
  opened_at timestamptz not null default now(),
  primary key (post_id, product_id, viewer)
);
create index if not exists social_product_opens_viewer_idx on public.social_product_opens (viewer);
create index if not exists social_product_opens_product_idx on public.social_product_opens (product_id);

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
  return public.social_post_json(p_user, v_id);
end $$;

create or replace function public.social_product_open(p_user uuid, p_post uuid, p_product uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.social_visible_post(p_user, p_post) = p_user then return; end if;
  insert into public.social_product_opens (post_id, product_id, viewer) select p_post, p_product, p_user from public.social_posts where id = p_post and p_product = any(products) on conflict do nothing;
end $$;

-- Videos que enseñan un producto, para verlo en uso antes de comprar.
create or replace function public.shop_product_reels(p_user uuid, p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'photo', photos[1], 'author', public.social_person(author), 'views', views) order by views desc, created_at desc), '[]'::jsonb) from (
    select p.*, (select count(*) from public.social_reel_views v where v.post_id = p.id) as views from public.social_posts p
    where p.products @> array[p_id] and p.products <> '{}' and p.audience <> 'archived' and p.hidden_at is null and public.social_can_see(p_user, p.author, p.audience)
      and exists (select 1 from public.shop_products s where s.id = p_id and public.shop_visible(p_user, s))
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id in (p.id, p.author))
      and not exists (select 1 from public.social_reel_views w where w.post_id = p.id and w.viewer = p_user and w.skipped)
    order by p.created_at desc limit 12) page;
$$;

-- ---------- Avisos ----------

create or replace function public.social_quiet_group(p_kind text) returns text
language sql immutable set search_path = public as $$
  select case when p_kind like 'shop\_%' then 'shop' when p_kind in ('message', 'missed_call') then 'messages'
    when p_kind in ('like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention', 'story_like', 'story_mention', 'story_answer', 'moment_reaction') then 'posts'
    when p_kind in ('cheer', 'challenge', 'challenge_joined', 'workout_accepted') then 'challenges' else 'people' end;
$$;

create or replace function public.social_delete_post(p_user uuid, p_post uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_files text[];
begin
  delete from public.social_posts where id = p_post and author = p_user returning array_remove(photos || video, null) into v_files;
  if v_files is null then raise exception 'POST_NOT_FOUND'; end if;
  delete from public.social_notices where entity = p_post and kind in ('like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention');
  return v_files;
end $$;

create or replace function public.social_archive_post(p_user uuid, p_post uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_on then update public.social_posts set archived_from = audience, archived_at = now(), audience = 'archived' where id = p_post and author = p_user and audience <> 'archived';
  else update public.social_posts set audience = coalesce(archived_from, 'friends'), archived_from = null, archived_at = null where id = p_post and author = p_user and audience = 'archived'; end if;
  if not found and not exists (select 1 from public.social_posts where id = p_post and author = p_user) then raise exception 'POST_NOT_FOUND'; end if;
  -- Un aviso no debe llevar a algo que ya no se ve.
  if p_on then delete from public.social_notices where entity = p_post and user_id <> p_user and kind in ('like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention'); end if;
end $$;

alter table public.social_notices drop constraint if exists social_notices_kind_check;
alter table public.social_notices add constraint social_notices_kind_check check (kind in ('request', 'accepted', 'follow', 'like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention', 'story_like', 'story_mention', 'story_answer', 'message', 'cheer', 'challenge', 'challenge_joined', 'workout_accepted', 'missed_call', 'moment_reaction', 'shop_order', 'shop_message', 'shop_question', 'shop_answer', 'shop_review'));

-- ---------- Permisos ----------

alter table public.social_product_opens enable row level security;
revoke all on table public.social_product_opens from anon, authenticated;
grant all on table public.social_product_opens to service_role;
do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in ('social_comment_json', 'social_open_post', 'social_pin_comment', 'social_post_json', 'social_create_post', 'social_product_open', 'shop_product_reels', 'social_quiet_group', 'social_delete_post', 'social_archive_post') loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
