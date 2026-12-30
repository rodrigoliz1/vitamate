-- Correcciones de Amigos: leídos falsos, comentarios borrados que seguían en
-- Avisos, solicitudes repetidas y avisos perdidos por mala señal.

-- Un comentario borrado se lleva su aviso.
alter table public.social_notices add column if not exists comment_id uuid references public.social_comments(id) on delete cascade;
create index if not exists social_notices_comment_idx on public.social_notices (comment_id) where comment_id is not null;
update public.social_notices n set comment_id = (
  select c.id from public.social_comments c where c.post_id = n.entity and c.author = n.actor and left(c.body, 180) = n.extra order by abs(extract(epoch from c.created_at - n.created_at)) limit 1)
where n.kind = 'comment' and n.comment_id is null;
delete from public.social_notices where kind = 'comment' and comment_id is null;

-- El teléfono aparta un aviso y confirma cuando ya lo mostró.
alter table public.social_notices add column if not exists claimed_at timestamptz;

create table if not exists public.social_request_pings (
  sender uuid not null references public.social_profiles(user_id) on delete cascade,
  recipient uuid not null references public.social_profiles(user_id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (sender, recipient)
);
create index if not exists social_request_pings_recipient_idx on public.social_request_pings (recipient);
alter table public.social_request_pings enable row level security;
revoke all on public.social_request_pings from anon, authenticated;
grant select, insert, update, delete on public.social_request_pings to service_role;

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
    -- Cancelar y volver a pedir no hace sonar el teléfono otra vez el mismo día.
    insert into public.social_request_pings (sender, recipient) values (new.requester, new.addressee)
    on conflict (sender, recipient) do update set sent_at = now() where social_request_pings.sent_at < now() - interval '1 day';
    if not found then
      update public.social_notices set delivered_at = now() where user_id = new.addressee and actor = new.requester and kind = 'request' and delivered_at is null;
    end if;
  end if;
  return new;
end $$;

create or replace function public.social_comment(p_user uuid, p_post uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_row public.social_comments;
begin
  perform public.social_require_profile(p_user);
  v_author := public.social_visible_post(p_user, p_post);
  insert into public.social_comments (post_id, author, body) values (p_post, p_user, p_body) returning * into v_row;
  perform public.social_notify(v_author, p_user, 'comment', p_post, p_body);
  update public.social_notices set comment_id = v_row.id where user_id = v_author and actor = p_user and kind = 'comment' and entity = p_post and comment_id is null and created_at = now();
  return jsonb_build_object('id', v_row.id, 'author', public.social_person(p_user), 'body', v_row.body, 'createdAt', v_row.created_at);
end $$;

-- Escribir no marca como leído lo que la otra persona mandó: eso lo hace abrir el chat.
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
  perform public.social_notify(p_other, p_user, 'message', v_row.id, coalesce(nullif(v_row.body, ''), case when v_row.photo is not null then '#photo' else '#post' end));
  return public.social_message_json(p_user, v_row);
end $$;

drop function if exists public.social_claim_notices(uuid);
create or replace function public.social_claim_notices(p_user uuid, p_lease boolean default false) returns jsonb
language sql security definer set search_path = public as $$
  with taken as (
    update public.social_notices set claimed_at = now(), delivered_at = case when p_lease and created_at > now() - interval '1 day' then null else now() end where id in (
      select id from public.social_notices where user_id = p_user and delivered_at is null and (not p_lease or claimed_at is null or claimed_at < now() - interval '2 minutes') for update skip locked)
    returning *)
  select coalesce(jsonb_agg(public.social_notice_json(row(t.*)::public.social_notices) order by t.created_at), '[]'::jsonb)
  from taken t where t.created_at > now() - interval '1 day' and t.read_at is null;
$$;

create or replace function public.social_shown_notices(p_user uuid, p_ids jsonb) returns void
language sql security definer set search_path = public as $$
  update public.social_notices set delivered_at = coalesce(delivered_at, now()) where user_id = p_user and id in (select value::uuid from jsonb_array_elements_text(p_ids));
$$;

-- Cerrar sesión cierra la de todos los equipos: ninguno conserva su llave.
create or replace function public.social_inbox_revoke_all(p_user uuid) returns void
language sql security definer set search_path = public as $$ delete from public.social_inbox_tokens where user_id = p_user; $$;

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in ('social_on_friendship', 'social_comment', 'social_send_message', 'social_claim_notices', 'social_shown_notices', 'social_inbox_revoke_all') loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
