-- Solicitudes de mensaje, menciones e invitaciones a jugar dentro del chat. Sólo agrega: no borra datos de nadie.

-- ---------- Solicitudes de mensaje ----------

/* Quien no es tu amigo puede pedir escribirte; tú decides. Con una fila por pareja. */
create table if not exists public.social_chat_requests (
  a uuid not null references public.social_profiles(user_id) on delete cascade,
  b uuid not null references public.social_profiles(user_id) on delete cascade,
  sender uuid not null references public.social_profiles(user_id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  primary key (a, b), check (a < b), check (sender in (a, b))
);
create index if not exists social_chat_requests_b_idx on public.social_chat_requests (b);
create index if not exists social_chat_requests_sender_idx on public.social_chat_requests (sender, created_at);
alter table public.social_chat_requests enable row level security;
revoke all on public.social_chat_requests from anon, authenticated;
grant select, insert, update, delete on public.social_chat_requests to service_role;

alter table public.social_profiles add column if not exists messages_from text not null default 'everyone';
alter table public.social_profiles drop constraint if exists social_profiles_messages_from_check;
alter table public.social_profiles add constraint social_profiles_messages_from_check check (messages_from in ('everyone', 'known', 'nobody'));

/* Cómo está el chat para esta persona. A quien la mandó nunca se le dice que la rechazaron. */
create or replace function public.social_chat_request(p_user uuid, p_other uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when public.social_are_friends(p_user, p_other) then 'open' else coalesce((
    select case when status = 'accepted' then 'open' when sender = p_user then 'sent' when status = 'pending' then 'received' else 'declined' end
    from public.social_chat_requests where a = least(p_user, p_other) and b = greatest(p_user, p_other)), 'none') end;
$$;

/* A quién se le puede mandar una. Entre una persona adulta y una menor, sólo si quien la recibe ya sigue a quien escribe. */
create or replace function public.social_chat_asks(p_user uuid, p_other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user <> p_other and not public.social_blocked(p_user, p_other) and exists (
    select 1 from public.social_profiles s, lateral (select exists (select 1 from public.social_follows where follower = p_other and followee = p_user) as follows) f
    where s.user_id = p_other and not s.official and (f.follows or (s.messages_from = 'everyone' and public.social_adult(p_user) = public.social_adult(p_other))) and s.messages_from <> 'nobody');
$$;

/* Mensajes que caben antes de que respondan. */
create or replace function public.social_chat_left(p_user uuid, p_other uuid) returns integer
language sql stable security definer set search_path = public as $$
  select greatest(0, 3 - (select count(*)::integer from public.social_messages m join public.social_chat_requests r on r.a = least(p_user, p_other) and r.b = greatest(p_user, p_other)
    where m.sender = p_user and m.recipient = p_other and m.group_id is null and m.created_at >= r.created_at));
$$;

create or replace function public.social_chat_answer(p_user uuid, p_other uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_accept then perform public.social_require_profile(p_user); end if;
  update public.social_chat_requests set status = case when p_accept then 'accepted' else 'declined' end, answered_at = now()
  where a = least(p_user, p_other) and b = greatest(p_user, p_other) and sender = p_other and status <> 'accepted';
  if not found then raise exception 'REQUEST_NOT_FOUND'; end if;
  if p_accept then perform public.social_signal(p_other, 'chat', jsonb_build_object('actor', p_user));
  else perform public.social_chat_options(p_user, p_other, null, true); end if;
end $$;

create or replace function public.social_chat_keys(p_user uuid, p_other uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_people uuid[];
begin
  if public.social_in_group(p_user, p_other) then select array_agg(user_id) into v_people from public.social_group_members where group_id = p_other;
  elsif not public.social_blocked(p_user, p_other) and (public.social_chat_request(p_user, p_other) <> 'none' or public.social_chat_asks(p_user, p_other)) then v_people := array[p_user, p_other];
  else raise exception 'CHAT_CLOSED'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user', user_id, 'id', id, 'public', public) order by user_id) from public.social_keys where user_id = any(v_people) and retired_at is null), '[]'::jsonb);
end $$;

create or replace function public.social_send_message(p_user uuid, p_other uuid, p_message jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages; v_id uuid := (p_message->>'id')::uuid; v_reply uuid := (p_message->>'replyTo')::uuid; v_ref jsonb := nullif(p_message->'ref', 'null'::jsonb);
  v_sealed jsonb := nullif(p_message->'sealed', 'null'::jsonb); v_files text[] := array(select jsonb_array_elements_text(coalesce(nullif(p_message->'files', 'null'::jsonb), '[]'::jsonb)));
  v_group boolean := public.social_in_group(p_user, p_other); v_temporary boolean; v_once boolean; v_extra text; v_person record; v_state text := 'open';
begin
  perform public.social_require_profile(p_user);
  if not v_group and not public.social_are_friends(p_user, p_other) then
    if exists (select 1 from public.social_groups where id = p_other) then raise exception 'GROUP_NOT_FOUND'; end if;
    if public.social_blocked(p_user, p_other) then raise exception 'CHAT_CLOSED'; end if;
    -- Dos primeros mensajes al mismo tiempo no abren dos solicitudes.
    perform pg_advisory_xact_lock(hashtextextended('chat-request:' || least(p_user, p_other)::text || greatest(p_user, p_other)::text, 0));
    v_state := public.social_chat_request(p_user, p_other);
  end if;
  -- El teléfono pone el id: reintentar sin conexión no duplica el mensaje.
  select * into v_row from public.social_messages where id = v_id;
  if v_row.id is not null then
    if v_row.sender <> p_user or coalesce(v_row.group_id, v_row.recipient) <> p_other then raise exception 'MESSAGE_NOT_FOUND'; end if;
    return public.social_message_json(p_user, v_row);
  end if;
  if v_state = 'none' then
    if not public.social_chat_asks(p_user, p_other) then raise exception 'CHAT_CLOSED'; end if;
    if (select count(*) from public.social_chat_requests where sender = p_user and created_at > now() - interval '1 day') >= 15 then raise exception 'CHAT_REQUESTS'; end if;
    insert into public.social_chat_requests (a, b, sender) values (least(p_user, p_other), greatest(p_user, p_other), p_user);
  elsif v_state = 'sent' and public.social_chat_left(p_user, p_other) = 0 then raise exception 'CHAT_WAIT';
  -- Contestar es aceptar.
  elsif v_state in ('received', 'declined') then perform public.social_chat_answer(p_user, p_other, true); v_state := 'open'; end if;
  -- Antes de que acepte sólo llega texto: ni fotos ni videos de alguien que no conoce.
  if v_state <> 'open' and (cardinality(v_files) > 0 or coalesce((p_message->>'once')::boolean, false) or v_ref->>'type' = 'post') then raise exception 'CHAT_TEXT'; end if;
  -- Nada escrito llega legible. Compartir una publicación sin texto no lleva sobre.
  if coalesce(p_message->>'body', '') <> '' or p_message->>'photo' is not null or (v_sealed is null and (v_ref is null or cardinality(v_files) > 0)) then raise exception 'SEAL_REQUIRED'; end if;
  if v_sealed is not null then perform public.social_check_sealed(p_user, p_other, v_sealed); end if;
  -- Cada mensaje dice en cuál de los dos espacios se escribió.
  v_temporary := not v_group and v_state = 'open' and coalesce((p_message->>'temporary')::boolean, false);
  if v_reply is not null and not exists (select 1 from public.social_messages where id = v_reply and case when v_group then group_id = p_other else group_id is null and p_user in (sender, recipient) and p_other in (sender, recipient) and temporary = v_temporary end) then v_reply := null; end if;
  if v_ref->>'type' = 'post' then perform public.social_visible_post(p_user, (v_ref->>'id')::uuid); end if;
  v_once := coalesce((p_message->>'once')::boolean, false);
  if v_once and (v_group or cardinality(v_files) <> 1) then raise exception 'MESSAGE_NOT_FOUND'; end if;
  insert into public.social_messages (id, sender, recipient, group_id, photo, files, once, temporary, ref, reply_to, sealed)
  values (v_id, p_user, case when not v_group then p_other end, case when v_group then p_other end, case when v_once then v_files[1] end, case when not v_once and cardinality(v_files) > 0 then v_files end, v_once, v_temporary, v_ref, v_reply, v_sealed) returning * into v_row;
  -- El aviso no puede decir qué era: el servidor no lo sabe.
  v_extra := case when v_temporary then '#temporary' when v_once then '#once' when v_sealed is null then '#post' else '#private' end;
  if v_group then
    for v_person in select g.user_id, g.muted or 'messages' = any(s.quiet) as silent from public.social_group_members g join public.social_profiles s on s.user_id = g.user_id where g.group_id = p_other and g.user_id <> p_user and not public.social_blocked(g.user_id, p_user) loop
      insert into public.social_notices (user_id, actor, kind, entity, extra, group_id, delivered_at) values (v_person.user_id, p_user, 'message', v_row.id, v_extra, p_other, case when v_person.silent then now() end);
      perform public.social_signal(v_person.user_id, 'notice', jsonb_build_object('kind', 'message', 'actor', p_other));
    end loop;
  elsif v_state = 'open' then perform public.social_notify(p_other, p_user, 'message', v_row.id, v_extra);
  -- Una solicitud avisa una sola vez, aunque traiga varios mensajes.
  elsif v_state = 'none' then perform public.social_notify(p_other, p_user, 'message', v_row.id, '#request');
  else perform public.social_signal(p_other, 'chat', jsonb_build_object('actor', p_user)); end if;
  return public.social_message_json(p_user, v_row);
end $$;

create or replace function public.social_chat(p_user uuid, p_other uuid, p_before timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_cleared timestamptz; v_me public.social_group_members; v_group public.social_groups; v_state text;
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
  v_state := public.social_chat_request(p_user, p_other);
  v_cleared := coalesce((select cleared_at from public.social_chat_state where user_id = p_user and other = p_other), 'epoch');
  return jsonb_build_object('person', public.social_person(p_other), 'open', v_state = 'open', 'friends', public.social_are_friends(p_user, p_other),
    'request', case when v_state = 'none' and not public.social_chat_asks(p_user, p_other) then 'closed' when v_state <> 'open' then v_state end,
    'left', case when v_state = 'sent' then public.social_chat_left(p_user, p_other) end,
    'muted', coalesce((select muted from public.social_chat_state where user_id = p_user and other = p_other), false),
    -- Leer una solicitud no avisa a quien la mandó.
    'readAt', case when v_state <> 'sent' then (select read_at from public.social_chat_state where user_id = p_other and other = p_user) end,
    -- Las versiones anteriores leen «temporary» como interruptor: aquí siempre está apagado.
    'temporary', false, 'streak', public.social_streak(p_user, p_other), 'fleeting', public.social_fleeting(p_user, p_other),
    'private', public.social_private_state(p_user, p_other),
    'messages', coalesce((select jsonb_agg(public.social_message_json(p_user, m) order by m.created_at) from (
      select * from public.social_messages x where least(sender, recipient) = least(p_user, p_other) and greatest(sender, recipient) = greatest(p_user, p_other) and group_id is null
        and created_at > v_cleared and (p_before is null or created_at < p_before) and not temporary order by created_at desc limit 40) m), '[]'::jsonb));
end $$;

/* La misma lista sirve para el chat y para las solicitudes. */
drop function if exists public.social_chats(uuid);
create or replace function public.social_chats(p_user uuid, p_requests boolean default false) returns jsonb
language sql stable security definer set search_path = public as $$
  with pairs as (
    select case when x.sender = p_user then x.recipient else x.sender end as other, max(x.created_at) filter (where not x.temporary) as normal
    from public.social_messages x where p_user in (x.sender, x.recipient) and x.group_id is null group by 1),
  known as (
    select p.other, p.normal, s, public.social_fleeting(p_user, p.other) as fleeting,
      (select m.id from public.social_messages m where least(m.sender, m.recipient) = least(p_user, p.other) and greatest(m.sender, m.recipient) = greatest(p_user, p.other) and m.group_id is null
        and not m.temporary and m.created_at > coalesce(s.cleared_at, 'epoch') order by m.created_at desc limit 1) as last
    from pairs p left join public.social_chat_state s on s.user_id = p_user and s.other = p.other where not public.social_blocked(p_user, p.other)
      and case public.social_chat_request(p_user, p.other) when 'received' then p_requests when 'declined' then false else not p_requests end),
  people as (
    -- Lo temporal no se cuela en la lista: sólo se dice cuántos esperan.
    select greatest(m.created_at, (k.fleeting->>'at')::timestamptz) as at, jsonb_build_object('person', public.social_person(k.other), 'muted', coalesce((k.s).muted, false), 'fleeting', k.fleeting, 'streak', public.social_streak(p_user, k.other),
      'last', case when m.id is not null then public.social_message_json(p_user, m) else jsonb_build_object('id', k.other, 'mine', false, 'createdAt', k.fleeting->>'at', 'deleted', false, 'body', '', 'photo', null, 'ref', null, 'replyTo', null, 'reactions', '[]'::jsonb, 'empty', true) end,
      'request', nullif(public.social_chat_request(p_user, k.other), 'open'),
      'readAt', case when public.social_chat_request(p_user, k.other) <> 'sent' then (select read_at from public.social_chat_state t where t.user_id = k.other and t.other = p_user) end,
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
    where g.user_id = p_user and not p_requests)
  select coalesce(jsonb_agg(chat order by at desc), '[]'::jsonb) from (select * from people union all select * from groups) every_chat;
$$;

create or replace function public.social_read_chat(p_user uuid, p_other uuid, p_at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare v_until timestamptz := least(p_at, clock_timestamp()); v_before timestamptz;
begin
  if public.social_in_group(p_user, p_other) then
    select read_at into v_before from public.social_group_members where group_id = p_other and user_id = p_user;
    update public.social_group_members set read_at = greatest(read_at, v_until) where group_id = p_other and user_id = p_user;
    delete from public.social_notices where user_id = p_user and group_id = p_other and created_at <= v_until + interval '1 second';
    if v_until > v_before then perform public.social_group_signal(p_other, p_user); end if;
    return;
  end if;
  if not exists (select 1 from public.social_profiles where user_id = p_other) then return; end if;
  select read_at into v_before from public.social_chat_state where user_id = p_user and other = p_other;
  insert into public.social_chat_state (user_id, other, read_at) values (p_user, p_other, v_until)
  on conflict (user_id, other) do update set read_at = greatest(social_chat_state.read_at, excluded.read_at);
  delete from public.social_notices where user_id = p_user and actor = p_other and kind in ('message', 'missed_call') and extra is distinct from '#temporary' and group_id is null and created_at <= v_until + interval '1 second';
  if public.social_chat_request(p_user, p_other) <> 'received' and exists (select 1 from public.social_messages where sender = p_other and recipient = p_user and not temporary and created_at > coalesce(v_before, 'epoch') and created_at <= v_until) then
    perform public.social_signal(p_other, 'chat', jsonb_build_object('actor', p_user));
  end if;
end $$;

create or replace function public.social_counts(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with fresh as (select m.sender, public.social_chat_request(p_user, m.sender) as state from (
      select distinct m.sender from public.social_messages m left join public.social_chat_state s on s.user_id = p_user and s.other = m.sender
      where m.recipient = p_user and public.social_message_new(m, s) and not public.social_blocked(p_user, m.sender)) m)
  select jsonb_build_object(
    'notices', (select count(*) from public.social_notices where user_id = p_user and kind <> 'message' and read_at is null),
    'requests', (select count(*) from fresh where state = 'received'),
    'chats', (select count(*) from fresh where state not in ('received', 'declined'))
      + (select count(*) from public.social_group_members g where g.user_id = p_user and exists (select 1 from public.social_messages u where u.group_id = g.group_id and u.sender <> p_user and u.deleted_at is null and u.event is null
        and u.created_at > greatest(g.read_at, g.cleared_at) and not public.social_blocked(p_user, u.sender))));
$$;

create or replace function public.social_on_friendship() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.social_follows where (follower = old.requester and followee = old.addressee) or (follower = old.addressee and followee = old.requester);
    delete from public.social_notices where kind in ('request', 'accepted') and ((user_id = old.addressee and actor = old.requester) or (user_id = old.requester and actor = old.addressee));
    -- Sin amistad se acaba también lo privado que compartían.
    delete from public.social_couples where a = least(old.requester, old.addressee) and b = greatest(old.requester, old.addressee);
    delete from public.social_private_entries where status = 'pending' and least(creator, partner) = least(old.requester, old.addressee) and greatest(creator, partner) = greatest(old.requester, old.addressee);
    -- Para volver a escribirse hará falta una solicitud.
    if old.status = 'accepted' then delete from public.social_chat_requests where a = least(old.requester, old.addressee) and b = greatest(old.requester, old.addressee); end if;
    return old;
  end if;
  if new.status = 'accepted' and (tg_op = 'INSERT' or old.status <> 'accepted') then
    delete from public.social_chat_requests where a = least(new.requester, new.addressee) and b = greatest(new.requester, new.addressee);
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
  delete from public.social_chat_requests where a = least(p_user, p_other) and b = greatest(p_user, p_other);
  delete from public.social_cheers where sender = p_other and recipient = p_user;
  delete from public.social_challenge_members mine
  where mine.user_id = p_user and exists (select 1 from public.social_challenge_members theirs where theirs.challenge_id = mine.challenge_id and theirs.user_id = p_other);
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
    messages_from = case when p_changes ? 'messagesFrom' then p_changes->>'messagesFrom' else messages_from end,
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
    || case when p_user = p_other then jsonb_build_object('quiet', v_row.quiet, 'searchable', v_row.searchable, 'keepStories', v_row.keep_stories, 'tagsFrom', v_row.tags_from, 'messagesFrom', v_row.messages_from)
        || case when public.social_can_verify(p_user) then '{"canVerify": true}'::jsonb else '{}'::jsonb end
      else public.social_common(p_user, p_other) || jsonb_build_object('canMessage', public.social_chat_request(p_user, p_other) <> 'none' or public.social_chat_asks(p_user, p_other)) || case when v_friend then jsonb_strip_nulls(jsonb_build_object('together', public.social_streak(p_user, p_other))) else '{}'::jsonb end end
    || case when v_friend and v_row.sharing then public.social_activity(p_other, p_today) else '{}'::jsonb end;
end $$;

-- ---------- Menciones en historias e invitaciones a jugar, dentro del chat ----------

create or replace function public.social_message_new(p_message public.social_messages, p_state public.social_chat_state) returns boolean
language sql stable set search_path = public as $$
  select p_message.deleted_at is null and not (coalesce(p_message.ref->>'type', '') = 'call' and p_message.ref->>'state' <> 'missed')
    -- La invitación ya tiene su propio aviso: no se cuenta dos veces.
    and coalesce(p_message.ref->>'type', '') <> 'game'
    and case when p_message.temporary then public.social_message_live(p_message) and p_message.created_at > greatest(coalesce(p_state.temp_read_at, 'epoch'), coalesce(p_state.temp_cleared_at, 'epoch'))
      else p_message.created_at > greatest(coalesce(p_state.read_at, 'epoch'), coalesce(p_state.cleared_at, 'epoch')) end;
$$;

create or replace function public.social_on_pair_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Lo que escribe el servidor (llamadas, menciones, invitaciones) no cuenta como que alguien escribió; tampoco una solicitud.
  if new.recipient is not null and new.event is null and coalesce(new.ref->>'type', '') not in ('call', 'mention', 'game') and public.social_are_friends(new.sender, new.recipient) then
    perform public.social_pair_day(new.sender, new.recipient, (new.created_at at time zone 'America/Mexico_City')::date);
  end if;
  return new;
exception when others then return new; -- Una racha nunca impide mandar un mensaje.
end $$;

create or replace function public.social_message_json(p_user uuid, p_message public.social_messages) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_message.id, 'mine', p_message.sender = p_user, 'createdAt', p_message.created_at, 'deleted', p_message.deleted_at is not null)
    || case when p_message.group_id is not null then jsonb_build_object('from', public.social_person(p_message.sender)) else '{}'::jsonb end
    || case when p_message.event is not null then jsonb_build_object('event', p_message.event || case when p_message.event ? 'person' then jsonb_build_object('name', public.social_person((p_message.event->>'person')::uuid)->>'name') else '{}'::jsonb end) else '{}'::jsonb end
    || public.social_sealed_json(p_user, p_message)
    || case when p_message.deleted_at is not null then '{}'::jsonb else jsonb_build_object(
      'body', p_message.body, 'photo', case when not p_message.once then p_message.photo end,
      'ref', case
        when p_message.ref->>'type' = 'post' then jsonb_build_object('type', 'post', 'id', p_message.ref->>'id', 'post', (
          select jsonb_build_object('author', public.social_person(p.author), 'body', left(p.body, 140), 'photo', p.photos[1], 'card', p.card, 'reel', p.video is not null) from public.social_posts p
          where p.id = (p_message.ref->>'id')::uuid and p.hidden_at is null and public.social_can_see(p_user, p.author, p.audience)))
        when p_message.ref->>'type' = 'workout' then jsonb_build_object('type', 'workout', 'id', p_message.ref->>'id', 'workout', public.social_workout_json(p_user, (p_message.ref->>'id')::uuid))
        when p_message.ref->>'type' = 'private' then public.social_private_json(p_user, p_message.id, p_message.ref)
        when p_message.ref->>'type' = 'call' then p_message.ref
        -- La historia se ve mientras dure y mientras la mención siga puesta.
        when p_message.ref->>'type' = 'mention' then jsonb_build_object('type', 'mention', 'id', p_message.ref->>'id', 'story', (
          select public.social_story_json(p_user, s) from public.social_stories s where s.id = (p_message.ref->>'id')::uuid and public.social_story_visible(p_user, s) and public.social_story_names(p_message.recipient, s)))
        when p_message.ref->>'type' = 'game' then jsonb_build_object('type', 'game', 'id', p_message.ref->>'id', 'match', (
          select public.game_match_json(p_user, g.match_id, false) from public.game_seats g where g.match_id = (p_message.ref->>'id')::uuid and g.user_id = p_user limit 1))
        when p_message.ref is not null then jsonb_build_object('type', p_message.ref->>'type') end,
      -- La cita no enseña lo que esta persona ya no puede ver: lo borrado, lo vencido, lo anterior a su entrada o lo de alguien bloqueado.
      'replyTo', (select jsonb_build_object('id', r.id, 'mine', r.sender = p_user, 'name', public.social_person(r.sender)->>'name', 'body', case when r.shown then left(r.body, 140) else '' end,
          'hasPhoto', r.shown and (r.photo is not null or r.once), 'hasVoice', r.shown and r.voice is not null, 'hasVideo', r.shown and r.film is not null, 'deleted', not r.shown)
        from (select q.*, q.deleted_at is null and public.social_message_live(q) and not public.social_blocked(p_user, q.sender)
            and (q.group_id is null or exists (select 1 from public.social_group_members g where g.group_id = q.group_id and g.user_id = p_user and q.created_at >= g.joined_at)) as shown
          from public.social_messages q where q.id = p_message.reply_to) r),
      'reactions', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'mine', x.user_id = p_user)) from public.social_message_reactions x where x.message_id = p_message.id), '[]'::jsonb))
      || case when p_message.edited_at is not null then '{"edited": true}'::jsonb else '{}'::jsonb end
      || case when p_message.temporary then '{"temporary": true}'::jsonb else '{}'::jsonb end
      || case when p_message.voice is not null then jsonb_build_object('voice', p_message.voice) else '{}'::jsonb end
      || case when p_message.film is not null then jsonb_build_object('film', p_message.film) else '{}'::jsonb end
      || case when cardinality(p_message.photos) > 1 then jsonb_build_object('photos', to_jsonb(p_message.photos)) else '{}'::jsonb end
      || case when p_message.once then jsonb_build_object('once', jsonb_build_object('opened', p_message.opened_at is not null)) else '{}'::jsonb end end;
$$;

create or replace function public.social_can_join(p_topic text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_parts text[] := string_to_array(p_topic, ':');
begin
  if v_me is null then return false; end if;
  if v_parts[1] <> 'chat' or cardinality(v_parts) <> 3 then return false; end if;
  return v_me::text in (v_parts[2], v_parts[3]) and public.social_chat_request(v_parts[2]::uuid, v_parts[3]::uuid) = 'open';
exception when others then return false;
end $$;

/* Quien ya puede escribirse contigo te menciona por mensaje, como en cualquier chat; los demás, en Avisos. */
create or replace function public.social_story_tell(p_user uuid, p_person uuid, p_story uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user = p_person or public.social_blocked(p_user, p_person) then return; end if;
  if public.social_chat_request(p_user, p_person) <> 'open' then perform public.social_notify(p_person, p_user, 'story_mention', p_story); return; end if;
  if exists (select 1 from public.social_messages where sender = p_user and recipient = p_person and deleted_at is null and ref->>'type' = 'mention' and ref->>'id' = p_story::text) then return; end if;
  perform public.social_card_message(p_user, p_person, jsonb_build_object('type', 'mention', 'id', p_story), '#mention');
end $$;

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
    perform public.social_story_tell(p_user, v_person, v_id);
  end loop;
  for v_person in select distinct (s->>'authorId')::uuid from jsonb_array_elements(coalesce(v_stickers, '[]'::jsonb)) s where s->>'type' = 'story' loop
    perform public.social_notify(v_person, p_user, 'story_repost', v_id);
  end loop;
  if jsonb_typeof(p_story->'people') = 'array' and jsonb_array_length(p_story->'people') > 0 then perform public.social_story_mention(p_user, v_id, p_story->'people'); end if;
  return v_id;
end $$;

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
      perform public.social_story_tell(p_user, v_person, p_story);
    end if;
  end loop;
  return public.social_story_json(p_user, v_row);
end $$;

create or replace function public.social_told(p_user uuid, p_entity uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(distinct user_id), '[]'::jsonb) from public.social_notices
  where actor = p_user and (entity = p_entity or (kind = 'message' and extra = '#mention' and entity in (select id from public.social_messages where sender = p_user and ref->>'id' = p_entity::text and created_at > now() - interval '5 minutes'))) and delivered_at is null and read_at is null and created_at > now() - interval '2 minutes';
$$;

/* La invitación queda en el chat de las dos personas y se actualiza con la partida. */
create or replace function public.social_game_card(p_user uuid, p_person uuid, p_match uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.social_are_friends(p_user, p_person) or exists (select 1 from public.social_messages where sender = p_user and recipient = p_person and deleted_at is null and ref->>'type' = 'game' and ref->>'id' = p_match::text) then return; end if;
  insert into public.social_messages (id, sender, recipient, body, ref) values (gen_random_uuid(), p_user, p_person, '', jsonb_build_object('type', 'game', 'id', p_match));
  perform public.social_signal(p_person, 'chat', jsonb_build_object('actor', p_user));
end $$;

create or replace function public.game_match_create(p_user uuid, p_id uuid, p_game text, p_people uuid[], p_bots integer, p_level integer, p_goal integer, p_seed bigint, p_stake integer default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_people uuid[]; v_person uuid; v_seat integer := 0; v_total integer; v_casino boolean := public.game_casino(p_game);
begin
  perform public.social_require_profile(p_user);
  if exists (select 1 from public.game_matches where id = p_id) then
    if not exists (select 1 from public.game_matches where id = p_id and host = p_user) then raise exception 'GAME_NOT_FOUND'; end if;
    return public.game_match_json(p_user, p_id, false);
  end if;
  -- Apostar VITACOINS, en el juego que sea, es sólo entre personas adultas.
  perform public.game_require_adult(p_user, case when p_stake > 0 then 'poker' else p_game end);
  select coalesce(array_agg(distinct person), '{}') into v_people from unnest(p_people) person where person <> p_user;
  v_total := 1 + cardinality(v_people) + p_bots;
  if v_total > (case when p_game = 'poker' then 7 when p_game in ('blackjack', 'domino', 'cards') then 5 else 2 end) or (cardinality(v_people) = 0 and not v_casino) or (p_game = 'poker' and v_total < 2) or (p_game = 'blackjack' and p_bots > 0) or (p_stake > 0 and not v_casino and p_bots > 0) then raise exception 'GAME_PEOPLE'; end if;
  if exists (select 1 from unnest(v_people) person where person not in (select f.person from public.game_friends(p_user) f)) then raise exception 'GAME_PEOPLE'; end if;
  if (v_casino or p_stake > 0) and exists (select 1 from unnest(v_people) person where not public.social_adult(person)) then raise exception 'GAME_GUEST'; end if;
  if (select count(*) from public.game_matches where host = p_user and status = 'waiting') >= 10 or (select count(*) from public.game_matches where host = p_user and created_at > now() - interval '24 hours') >= 60 then raise exception 'GAME_LIMIT'; end if;
  perform public.game_stake(p_user, p_id, p_stake);
  insert into public.game_matches (id, host, game, goal, seed, stake) values (p_id, p_user, p_game, p_goal, p_seed, p_stake);
  insert into public.game_seats (match_id, seat, user_id, status, seen_at) values (p_id, 0, p_user, 'joined', now());
  foreach v_person in array v_people loop
    v_seat := v_seat + 1;
    insert into public.game_seats (match_id, seat, user_id) values (p_id, v_seat, v_person);
    perform public.social_notify(v_person, p_user, 'game_invite', p_id, p_game); perform public.social_game_card(p_user, v_person, p_id);
  end loop;
  for v_total in 1..p_bots loop v_seat := v_seat + 1; insert into public.game_seats (match_id, seat, bot, status) values (p_id, v_seat, p_level, 'joined'); end loop;
  perform public.game_signal(p_id, p_user);
  return public.game_match_json(p_user, p_id, false);
end $$;

create or replace function public.game_room_create(p_user uuid, p_id uuid, p_code text, p_goal integer, p_people uuid[], p_bots integer[], p_look text, p_seed bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_person uuid;
begin
  perform public.social_require_profile(p_user);
  if exists (select 1 from public.game_matches where id = p_id) then
    if not exists (select 1 from public.game_matches where id = p_id and host = p_user) then raise exception 'GAME_NOT_FOUND'; end if;
    return public.game_match_json(p_user, p_id, false);
  end if;
  if (select count(*) from public.game_matches where host = p_user and status = 'waiting') >= 10 or (select count(*) from public.game_matches where host = p_user and created_at > now() - interval '24 hours') >= 60 then raise exception 'GAME_LIMIT'; end if;
  if exists (select 1 from unnest(p_people) person where person not in (select f.person from public.game_friends(p_user) f)) then raise exception 'GAME_PEOPLE'; end if;
  if 1 + cardinality(p_people) + cardinality(p_bots) > 4 then raise exception 'GAME_FULL'; end if;
  insert into public.game_matches (id, host, game, goal, seed, code) values (p_id, p_user, 'city', p_goal, p_seed, p_code);
  insert into public.game_seats (match_id, seat, user_id, status, seen_at, look, ready) values (p_id, 0, p_user, 'joined', now(), p_look, true);
  foreach v_person in array p_people loop perform public.game_room_seat(p_id, v_person, 'invited'); perform public.social_notify(v_person, p_user, 'game_invite', p_id, 'city'); perform public.social_game_card(p_user, v_person, p_id); end loop;
  perform public.game_room_bots(p_id, p_bots);
  perform public.game_signal(p_id, p_user);
  return public.game_match_json(p_user, p_id, false);
end $$;

create or replace function public.game_room_change(p_user uuid, p_id uuid, p_change jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches; v_person uuid;
begin
  select * into v_match from public.game_matches where id = p_id and game = 'city' and status = 'waiting' for update;
  if v_match.id is null or not exists (select 1 from public.game_seats where match_id = p_id and user_id = p_user and status = 'joined') then raise exception 'GAME_NOT_FOUND'; end if;
  if p_change ? 'look' then
    if exists (select 1 from public.game_seats where match_id = p_id and user_id <> p_user and status = 'joined' and look = p_change->>'look') then raise exception 'GAME_TOKEN'; end if;
    update public.game_seats set look = p_change->>'look' where match_id = p_id and user_id = p_user;
  end if;
  if p_change ? 'ready' then update public.game_seats set ready = (p_change->>'ready')::boolean where match_id = p_id and user_id = p_user and user_id is distinct from v_match.host; end if;
  if p_change ?| array['goal', 'bots', 'invite', 'remove'] then
    if v_match.host is distinct from p_user then raise exception 'GAME_HOST'; end if;
    if p_change ? 'goal' then
      -- Si cambia el modo, cada quien confirma otra vez.
      update public.game_seats set ready = false where match_id = p_id and user_id is not null and user_id <> p_user and v_match.goal <> (p_change->>'goal')::integer;
      update public.game_matches set goal = (p_change->>'goal')::integer where id = p_id;
    end if;
    if p_change ? 'remove' then update public.game_seats set status = 'left', ready = false where match_id = p_id and seat = (p_change->>'remove')::integer and user_id is not null and user_id <> p_user; end if;
    if p_change ? 'bots' then perform public.game_room_bots(p_id, array(select value::integer from jsonb_array_elements_text(p_change->'bots'))); end if;
    if p_change ? 'invite' then
      v_person := (p_change->>'invite')::uuid;
      if v_person not in (select f.person from public.game_friends(p_user) f) then raise exception 'GAME_PEOPLE'; end if;
      if not exists (select 1 from public.game_seats where match_id = p_id and user_id = v_person and status <> 'left') then
        perform public.game_room_seat(p_id, v_person, 'invited');
        perform public.social_notify(v_person, p_user, 'game_invite', p_id, 'city'); perform public.social_game_card(p_user, v_person, p_id);
      end if;
    end if;
  end if;
  update public.game_matches set version = version + 1 where id = p_id;
  perform public.game_signal(p_id, p_user);
  return public.game_match_json(p_user, p_id, false);
end $$;

do $$
declare f text;
begin
  foreach f in array array['social_chat_request(uuid,uuid)', 'social_chat_asks(uuid,uuid)', 'social_chat_left(uuid,uuid)', 'social_chat_answer(uuid,uuid,boolean)', 'social_chats(uuid,boolean)', 'social_story_tell(uuid,uuid,uuid)', 'social_game_card(uuid,uuid,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
