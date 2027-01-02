-- Acuses como los de siempre (enviado, entregado, leído, con su hora), eliminar un mensaje sólo para uno mismo y borrar avisos. Sólo agrega: no borra mensajes de nadie.

-- ---------- Entregado y leído ----------

/* Una fila por mensaje y persona que lo recibió. Sin hora: llegó antes de que se anotara. */
create table if not exists public.social_receipts (
  message_id uuid not null references public.social_messages(id) on delete cascade,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  delivered_at timestamptz,
  read_at timestamptz,
  primary key (message_id, user_id)
);
create index if not exists social_receipts_user_idx on public.social_receipts (user_id);
alter table public.social_receipts enable row level security;
revoke all on public.social_receipts from anon, authenticated;
grant select, insert, update, delete on public.social_receipts to service_role;

/* Hasta cuándo se revisó lo que le llegó a cada quien: evita recorrer todo su historial cada vez. */
create table if not exists public.social_arrivals (
  user_id uuid primary key references public.social_profiles(user_id) on delete cascade,
  at timestamptz not null
);
alter table public.social_arrivals enable row level security;
revoke all on public.social_arrivals from anon, authenticated;
grant select, insert, update, delete on public.social_arrivals to service_role;

-- Lo anterior a hoy ya llegó; no se inventa a qué hora.
do $$
begin
  if not exists (select 1 from public.social_arrivals) then
    insert into public.social_receipts (message_id, user_id) select id, recipient from public.social_messages where recipient is not null and event is null on conflict do nothing;
    insert into public.social_receipts (message_id, user_id) select m.id, g.user_id from public.social_messages m join public.social_group_members g on g.group_id = m.group_id and g.user_id <> m.sender and g.joined_at <= m.created_at where m.event is null on conflict do nothing;
    insert into public.social_arrivals (user_id, at) select user_id, clock_timestamp() from public.social_profiles on conflict do nothing;
  end if;
end $$;

/* El teléfono de esta persona ya tiene sus mensajes, hasta `p_until`. Avisa a quien los mandó. */
create or replace function public.social_receive(p_user uuid, p_until timestamptz default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_now timestamptz := clock_timestamp(); v_from timestamptz; v_row record;
begin
  select at into v_from from public.social_arrivals where user_id = p_user;
  -- Un mensaje pudo escribirse un instante antes y guardarse después de la revisión anterior.
  v_from := coalesce(v_from, v_now - interval '30 days') - interval '2 minutes';
  for v_row in
    with fresh as (
      select id, sender, null::uuid as group_id from public.social_messages where recipient = p_user and created_at > v_from and (p_until is null or created_at <= p_until) and event is null and deleted_at is null
      union all
      select m.id, m.sender, m.group_id from public.social_group_members g join public.social_messages m on m.group_id = g.group_id and m.created_at > v_from and m.created_at >= g.joined_at
      where g.user_id = p_user and m.sender <> p_user and (p_until is null or m.created_at <= p_until) and m.event is null and m.deleted_at is null),
    taken as (insert into public.social_receipts (message_id, user_id, delivered_at) select id, p_user, v_now from fresh on conflict do nothing returning message_id)
    select distinct f.sender, coalesce(f.group_id, p_user) as chat from taken t join fresh f on f.id = t.message_id
  loop perform public.social_signal(v_row.sender, 'chat', jsonb_build_object('actor', v_row.chat)); end loop;
  -- Con `p_until` pudo quedar algo más nuevo sin entregar: la marca no avanza. Tampoco se escribe en cada revisión.
  if p_until is null then
    insert into public.social_arrivals (user_id, at) values (p_user, v_now) on conflict (user_id) do update set at = excluded.at where social_arrivals.at < excluded.at - interval '5 minutes';
  end if;
end $$;

/* Lo confirma el teléfono al recibir la notificación, con la app cerrada. */
create or replace function public.social_receive_message(p_user uuid, p_message uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_at timestamptz;
begin
  select created_at into v_at from public.social_messages m where id = p_message and (recipient = p_user or exists (select 1 from public.social_group_members g where g.group_id = m.group_id and g.user_id = p_user));
  if v_at is not null then perform public.social_receive(p_user, v_at); end if;
end $$;

/* Anota la lectura de un chat. `p_since` acota lo que se revisa: lo de antes ya estaba anotado. */
create or replace function public.social_mark_read(p_user uuid, p_other uuid, p_group boolean, p_temporary boolean, p_since timestamptz, p_until timestamptz) returns void
language sql security definer set search_path = public as $$
  insert into public.social_receipts as r (message_id, user_id, delivered_at, read_at)
  select m.id, p_user, clock_timestamp(), clock_timestamp() from public.social_messages m
  where case when p_group then m.group_id = p_other and m.sender <> p_user and exists (select 1 from public.social_group_members g where g.group_id = p_other and g.user_id = p_user and g.joined_at <= m.created_at)
      else m.sender = p_other and m.recipient = p_user and m.temporary = p_temporary end
    and m.created_at > p_since - interval '2 minutes' and m.created_at <= p_until and m.event is null and m.deleted_at is null
  on conflict (message_id, user_id) do update set read_at = excluded.read_at where r.read_at is null;
$$;

/* Cómo va un mensaje propio. En un grupo cuenta cuando les llegó, o lo leyeron, todos. */
create or replace function public.social_receipt_json(p_message public.social_messages) returns jsonb
language sql stable security definer set search_path = public as $$
  with people as (
    select p_message.recipient as id where p_message.recipient is not null
    union all select g.user_id from public.social_group_members g where g.group_id = p_message.group_id and g.user_id <> p_message.sender and g.joined_at <= p_message.created_at)
  select jsonb_build_object('arrived', coalesce(bool_and(r.user_id is not null), false), 'seen', coalesce(bool_and(r.read_at is not null), false),
    'people', coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'deliveredAt', r.delivered_at, 'readAt', r.read_at) order by r.read_at nulls last, r.delivered_at nulls last) filter (where r.user_id is not null), '[]'::jsonb), 'total', count(*))
  from people p left join public.social_receipts r on r.message_id = p_message.id and r.user_id = p.id;
$$;

CREATE OR REPLACE FUNCTION public.social_message_json(p_user uuid, p_message social_messages)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  select jsonb_build_object('id', p_message.id, 'mine', p_message.sender = p_user, 'createdAt', p_message.created_at, 'deleted', p_message.deleted_at is not null)
    || case when p_message.group_id is not null then jsonb_build_object('from', public.social_person(p_message.sender)) else '{}'::jsonb end
    || case when p_message.event is not null then jsonb_build_object('event', p_message.event || case when p_message.event ? 'person' then jsonb_build_object('name', public.social_person((p_message.event->>'person')::uuid)->>'name') else '{}'::jsonb end) else '{}'::jsonb end
    || public.social_sealed_json(p_user, p_message)
    || case when p_message.sender = p_user and p_message.event is null and p_message.deleted_at is null and coalesce(p_message.ref->>'type', '') <> 'call' then jsonb_build_object('receipt', public.social_receipt_json(p_message)) else '{}'::jsonb end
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

CREATE OR REPLACE FUNCTION public.social_read_chat(p_user uuid, p_other uuid, p_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare v_until timestamptz := least(p_at, clock_timestamp()); v_before timestamptz;
begin
  if public.social_in_group(p_user, p_other) then
    select read_at into v_before from public.social_group_members where group_id = p_other and user_id = p_user;
    update public.social_group_members set read_at = greatest(read_at, v_until) where group_id = p_other and user_id = p_user;
    delete from public.social_notices where user_id = p_user and group_id = p_other and created_at <= v_until + interval '1 second';
    perform public.social_mark_read(p_user, p_other, true, false, v_before, v_until);
    if v_until > v_before then perform public.social_group_signal(p_other, p_user); end if;
    return;
  end if;
  if not exists (select 1 from public.social_profiles where user_id = p_other) then return; end if;
  select read_at into v_before from public.social_chat_state where user_id = p_user and other = p_other;
  insert into public.social_chat_state (user_id, other, read_at) values (p_user, p_other, v_until)
  on conflict (user_id, other) do update set read_at = greatest(social_chat_state.read_at, excluded.read_at);
  delete from public.social_notices where user_id = p_user and actor = p_other and kind in ('message', 'missed_call') and extra is distinct from '#temporary' and group_id is null and created_at <= v_until + interval '1 second';
  -- Leer una solicitud no avisa a quien la mandó.
  if public.social_chat_request(p_user, p_other) <> 'received' then perform public.social_mark_read(p_user, p_other, false, false, coalesce(v_before, 'epoch'), v_until); end if;
  if public.social_chat_request(p_user, p_other) <> 'received' and exists (select 1 from public.social_messages where sender = p_other and recipient = p_user and not temporary and created_at > coalesce(v_before, 'epoch') and created_at <= v_until) then
    perform public.social_signal(p_other, 'chat', jsonb_build_object('actor', p_user));
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.social_read_temporary(p_user uuid, p_other uuid, p_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare v_until timestamptz := least(p_at, clock_timestamp()); v_before timestamptz;
begin
  if not exists (select 1 from public.social_profiles where user_id = p_other) then return; end if;
  select temp_read_at into v_before from public.social_chat_state where user_id = p_user and other = p_other;
  insert into public.social_chat_state (user_id, other, read_at, temp_read_at) values (p_user, p_other, 'epoch', v_until)
  on conflict (user_id, other) do update set temp_read_at = greatest(social_chat_state.temp_read_at, excluded.temp_read_at);
  delete from public.social_notices where user_id = p_user and actor = p_other and kind = 'message' and group_id is null and extra = '#temporary' and created_at <= v_until + interval '1 second';
  perform public.social_mark_read(p_user, p_other, false, true, coalesce(v_before, 'epoch'), v_until);
  if exists (select 1 from public.social_messages where sender = p_other and recipient = p_user and temporary and created_at > coalesce(v_before, 'epoch') and created_at <= v_until) then
    perform public.social_signal(p_other, 'chat', jsonb_build_object('actor', p_user));
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.social_chat_answer(p_user uuid, p_other uuid, p_accept boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  if p_accept then perform public.social_require_profile(p_user); end if;
  update public.social_chat_requests set status = case when p_accept then 'accepted' else 'declined' end, answered_at = now()
  where a = least(p_user, p_other) and b = greatest(p_user, p_other) and sender = p_other and status <> 'accepted';
  if not found then raise exception 'REQUEST_NOT_FOUND'; end if;
  -- Lo que leyó antes de aceptar se sabe hasta ahora.
  if p_accept then perform public.social_mark_read(p_user, p_other, false, false, 'epoch', (select read_at from public.social_chat_state where user_id = p_user and other = p_other)); end if;
  if p_accept then perform public.social_signal(p_other, 'chat', jsonb_build_object('actor', p_user));
  else perform public.social_chat_options(p_user, p_other, null, true); end if;
end $$;

-- ---------- Eliminar para mí ----------

/* Aparte de `social_hidden`, donde cae lo reportado: un mensaje que se reportó se sigue viendo. */
create table if not exists public.social_hidden_messages (
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  message_id uuid not null references public.social_messages(id) on delete cascade,
  primary key (user_id, message_id)
);
create index if not exists social_hidden_messages_message_idx on public.social_hidden_messages (message_id);
alter table public.social_hidden_messages enable row level security;
revoke all on public.social_hidden_messages from anon, authenticated;
grant select, insert, update, delete on public.social_hidden_messages to service_role;

/* Sólo lo deja de ver quien lo pide; la otra persona lo conserva. */
create or replace function public.social_hide_message(p_user uuid, p_message uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.social_messages m where id = p_message and event is null and (p_user in (sender, recipient) or exists (select 1 from public.social_group_members g where g.group_id = m.group_id and g.user_id = p_user))) then raise exception 'MESSAGE_NOT_FOUND'; end if;
  insert into public.social_hidden_messages (user_id, message_id) values (p_user, p_message) on conflict do nothing;
  delete from public.social_notices where user_id = p_user and kind in ('message', 'missed_call') and entity = p_message;
end $$;

create or replace function public.social_is_hidden(p_user uuid, p_message uuid) returns boolean
language sql stable security definer set search_path = public as $$ select exists (select 1 from public.social_hidden_messages where user_id = p_user and message_id = p_message); $$;

CREATE OR REPLACE FUNCTION public.social_chat(p_user uuid, p_other uuid, p_before timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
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
        select * from public.social_messages where group_id = p_other and created_at >= v_me.cleared_at and (p_before is null or created_at < p_before) and not public.social_blocked(p_user, sender) and not public.social_is_hidden(p_user, id)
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
        and created_at > v_cleared and (p_before is null or created_at < p_before) and not temporary and not public.social_is_hidden(p_user, id) order by created_at desc limit 40) m), '[]'::jsonb));
end $$;

CREATE OR REPLACE FUNCTION public.social_chat_temporary(p_user uuid, p_other uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  if public.social_blocked(p_user, p_other) or not exists (select 1 from public.social_profiles where user_id = p_other) then raise exception 'FRIEND_NOT_FOUND'; end if;
  return jsonb_build_object('person', public.social_person(p_other), 'open', public.social_are_friends(p_user, p_other), 'temporary', true,
    'muted', coalesce((select muted from public.social_chat_state where user_id = p_user and other = p_other), false),
    'readAt', (select nullif(temp_read_at, 'epoch') from public.social_chat_state where user_id = p_other and other = p_user),
    'messages', coalesce((select jsonb_agg(public.social_message_json(p_user, m) order by m.created_at) from (
      select * from public.social_messages x where least(sender, recipient) = least(p_user, p_other) and greatest(sender, recipient) = greatest(p_user, p_other) and group_id is null and temporary
        and created_at > coalesce((select temp_cleared_at from public.social_chat_state where user_id = p_user and other = p_other), 'epoch') and public.social_message_live(x) and not public.social_is_hidden(p_user, x.id) order by created_at desc limit 300) m), '[]'::jsonb));
end $$;

CREATE OR REPLACE FUNCTION public.social_chats(p_user uuid, p_requests boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  with pairs as (
    select case when x.sender = p_user then x.recipient else x.sender end as other, max(x.created_at) filter (where not x.temporary) as normal
    from public.social_messages x where p_user in (x.sender, x.recipient) and x.group_id is null group by 1),
  known as (
    select p.other, p.normal, s, public.social_fleeting(p_user, p.other) as fleeting,
      (select m.id from public.social_messages m where least(m.sender, m.recipient) = least(p_user, p.other) and greatest(m.sender, m.recipient) = greatest(p_user, p.other) and m.group_id is null
        and not m.temporary and m.created_at > coalesce(s.cleared_at, 'epoch') and not public.social_is_hidden(p_user, m.id) order by m.created_at desc limit 1) as last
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
      left join lateral (select * from public.social_messages x where x.group_id = g.group_id and x.created_at >= g.cleared_at and not public.social_blocked(p_user, x.sender) and not public.social_is_hidden(p_user, x.id) order by x.created_at desc limit 1) m on true
    where g.user_id = p_user and not p_requests)
  select coalesce(jsonb_agg(chat order by at desc), '[]'::jsonb) from (select * from people union all select * from groups) every_chat;
$$;

-- ---------- Borrar avisos ----------

/* Uno, o todos hasta `p_until`: lo que llegó mientras la persona decidía no se borra sin que lo vea. */
create or replace function public.social_delete_notices(p_user uuid, p_notice uuid, p_until timestamptz) returns void
language sql security definer set search_path = public as $$
  delete from public.social_notices where user_id = p_user and kind <> 'message' and case when p_notice is not null then id = p_notice else created_at <= p_until end;
$$;

do $$
declare f text;
begin
  foreach f in array array['social_receive(uuid,timestamptz)', 'social_receive_message(uuid,uuid)', 'social_mark_read(uuid,uuid,boolean,boolean,timestamptz,timestamptz)', 'social_receipt_json(public.social_messages)', 'social_hide_message(uuid,uuid)', 'social_is_hidden(uuid,uuid)', 'social_delete_notices(uuid,uuid,timestamptz)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
