-- Chat: videos, un espacio temporal aparte del chat normal, llamadas y videollamadas entre amistades.
-- Sólo agrega: lo ya guardado no cambia.

-- ---------- Tablas ----------

alter table public.social_messages add column if not exists film jsonb;
-- Lo temporal lleva su propia cuenta de leído y de vaciado, por persona.
alter table public.social_chat_state
  add column if not exists temp_read_at timestamptz not null default 'epoch',
  add column if not exists temp_cleared_at timestamptz not null default 'epoch';

create table if not exists public.social_calls (
  id uuid primary key,
  caller uuid not null references public.social_profiles(user_id) on delete cascade,
  callee uuid not null references public.social_profiles(user_id) on delete cascade,
  video boolean not null default false,
  state text not null default 'ringing' check (state in ('ringing', 'active', 'ended', 'missed', 'declined', 'cancelled')),
  created_at timestamptz not null default clock_timestamp(),
  answered_at timestamptz,
  ended_at timestamptz,
  -- Última vez que cada teléfono dio señales de seguir en la llamada.
  caller_seen timestamptz not null default clock_timestamp(),
  callee_seen timestamptz,
  check (caller <> callee)
);
create index if not exists social_calls_caller_idx on public.social_calls (caller, created_at desc);
create index if not exists social_calls_callee_idx on public.social_calls (callee, created_at desc);
create index if not exists social_calls_open_idx on public.social_calls (created_at) where state in ('ringing', 'active');

-- Recados para conectar los dos teléfonos. La voz y el video nunca pasan por aquí.
create table if not exists public.social_call_signals (
  n bigint generated always as identity primary key,
  call_id uuid not null references public.social_calls(id) on delete cascade,
  recipient uuid not null references public.social_profiles(user_id) on delete cascade,
  data jsonb not null
);
create index if not exists social_call_signals_idx on public.social_call_signals (call_id, recipient, n);
create index if not exists social_call_signals_recipient_idx on public.social_call_signals (recipient);

do $$
declare v_table text;
begin
  foreach v_table in array array['social_calls', 'social_call_signals'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from public, anon, authenticated', v_table);
    execute format('grant all on public.%I to service_role', v_table);
  end loop;
end $$;

alter table public.social_notices drop constraint if exists social_notices_kind_check;
alter table public.social_notices add constraint social_notices_kind_check check (kind in ('request', 'accepted', 'follow', 'like', 'comment', 'reply', 'comment_like', 'mention', 'story_like', 'story_mention', 'story_answer', 'message', 'cheer', 'challenge', 'challenge_joined', 'workout_accepted', 'missed_call'));

create or replace function public.social_quiet_group(p_kind text) returns text
language sql immutable set search_path = public as $$
  select case when p_kind in ('message', 'missed_call') then 'messages'
    when p_kind in ('like', 'comment', 'reply', 'comment_like', 'mention', 'story_like', 'story_mention', 'story_answer') then 'posts'
    when p_kind in ('cheer', 'challenge', 'challenge_joined', 'workout_accepted') then 'challenges' else 'people' end;
$$;

-- ---------- Chat temporal ----------

create or replace function public.social_message_files(p_message public.social_messages) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(distinct file), '{}') from unnest(coalesce(p_message.photos, '{}') || p_message.photo || (p_message.voice->>'clip') || (p_message.film->>'video')) file where file is not null;
$$;

-- Sin leer, en el espacio que le toca. Una llamada contestada no cuenta: ya se habló.
create or replace function public.social_message_new(p_message public.social_messages, p_state public.social_chat_state) returns boolean
language sql stable set search_path = public as $$
  select p_message.deleted_at is null and not (coalesce(p_message.ref->>'type', '') = 'call' and p_message.ref->>'state' <> 'missed')
    and case when p_message.temporary then public.social_message_live(p_message) and p_message.created_at > greatest(coalesce(p_state.temp_read_at, 'epoch'), coalesce(p_state.temp_cleared_at, 'epoch'))
      else p_message.created_at > greatest(coalesce(p_state.read_at, 'epoch'), coalesce(p_state.cleared_at, 'epoch')) end;
$$;

-- Cuánto temporal hay con esa persona y cuánto falta por leer. Nunca qué dice.
create or replace function public.social_fleeting(p_user uuid, p_other uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('total', count(*), 'unread', count(*) filter (where m.sender = p_other and public.social_message_new(m, s)), 'at', max(m.created_at))
  from public.social_messages m left join public.social_chat_state s on s.user_id = p_user and s.other = p_other
  where least(m.sender, m.recipient) = least(p_user, p_other) and greatest(m.sender, m.recipient) = greatest(p_user, p_other) and m.group_id is null and m.temporary
    and public.social_message_live(m) and m.created_at > coalesce(s.temp_cleared_at, 'epoch');
$$;

create or replace function public.social_message_json(p_user uuid, p_message public.social_messages) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_message.id, 'mine', p_message.sender = p_user, 'createdAt', p_message.created_at, 'deleted', p_message.deleted_at is not null)
    || case when p_message.group_id is not null then jsonb_build_object('from', public.social_person(p_message.sender)) else '{}'::jsonb end
    || case when p_message.event is not null then jsonb_build_object('event', p_message.event || case when p_message.event ? 'person' then jsonb_build_object('name', public.social_person((p_message.event->>'person')::uuid)->>'name') else '{}'::jsonb end) else '{}'::jsonb end
    || case when p_message.deleted_at is not null then '{}'::jsonb else jsonb_build_object(
      'body', p_message.body, 'photo', case when not p_message.once then p_message.photo end,
      'ref', case
        when p_message.ref->>'type' = 'post' then jsonb_build_object('type', 'post', 'id', p_message.ref->>'id', 'post', (
          select jsonb_build_object('author', public.social_person(p.author), 'body', left(p.body, 140), 'photo', p.photos[1], 'card', p.card, 'reel', p.video is not null) from public.social_posts p
          where p.id = (p_message.ref->>'id')::uuid and p.hidden_at is null and public.social_can_see(p_user, p.author, p.audience)))
        when p_message.ref->>'type' = 'workout' then jsonb_build_object('type', 'workout', 'id', p_message.ref->>'id', 'workout', public.social_workout_json(p_user, (p_message.ref->>'id')::uuid))
        when p_message.ref->>'type' = 'private' then public.social_private_json(p_user, p_message.id, p_message.ref)
        when p_message.ref->>'type' = 'call' then p_message.ref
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

create or replace function public.social_send_message(p_user uuid, p_other uuid, p_message jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages; v_id uuid := (p_message->>'id')::uuid; v_reply uuid := (p_message->>'replyTo')::uuid; v_ref jsonb := nullif(p_message->'ref', 'null'::jsonb);
  v_photos text[] := array(select jsonb_array_elements_text(coalesce(nullif(p_message->'photos', 'null'::jsonb), '[]'::jsonb))); v_voice jsonb := nullif(p_message->'voice', 'null'::jsonb);
  v_film jsonb := nullif(p_message->'film', 'null'::jsonb); v_group boolean := public.social_in_group(p_user, p_other); v_temporary boolean; v_once boolean; v_extra text; v_person record;
begin
  perform public.social_require_profile(p_user);
  if not v_group and not public.social_are_friends(p_user, p_other) then
    if exists (select 1 from public.social_groups where id = p_other) then raise exception 'GROUP_NOT_FOUND'; end if;
    raise exception 'CHAT_CLOSED';
  end if;
  -- El teléfono pone el id: reintentar sin conexión no duplica el mensaje.
  select * into v_row from public.social_messages where id = v_id;
  if v_row.id is not null then
    if v_row.sender <> p_user or coalesce(v_row.group_id, v_row.recipient) <> p_other then raise exception 'MESSAGE_NOT_FOUND'; end if;
    return public.social_message_json(p_user, v_row);
  end if;
  -- Cada mensaje dice en cuál de los dos espacios se escribió.
  v_temporary := not v_group and coalesce((p_message->>'temporary')::boolean, false);
  if v_reply is not null and not exists (select 1 from public.social_messages where id = v_reply and case when v_group then group_id = p_other else group_id is null and p_user in (sender, recipient) and p_other in (sender, recipient) and temporary = v_temporary end) then v_reply := null; end if;
  if v_ref->>'type' = 'post' then perform public.social_visible_post(p_user, (v_ref->>'id')::uuid); end if;
  v_once := not v_group and v_film is null and coalesce((p_message->>'once')::boolean, false) and p_message->>'photo' is not null;
  insert into public.social_messages (id, sender, recipient, group_id, body, photo, photos, voice, film, once, temporary, ref, reply_to)
  values (v_id, p_user, case when not v_group then p_other end, case when v_group then p_other end, coalesce(p_message->>'body', ''), p_message->>'photo', case when cardinality(v_photos) > 1 and not v_once then v_photos end, v_voice, v_film, v_once, v_temporary, v_ref, v_reply) returning * into v_row;
  -- El aviso de algo temporal no dice qué era.
  v_extra := case when v_temporary then '#temporary' when v_once then '#once' when v_row.body <> '' then v_row.body when v_voice is not null then '#voice' when v_film is not null then '#video' when v_row.photo is not null then '#photo' else '#post' end;
  if v_group then
    for v_person in select g.user_id, g.muted or 'messages' = any(s.quiet) as silent from public.social_group_members g join public.social_profiles s on s.user_id = g.user_id where g.group_id = p_other and g.user_id <> p_user and not public.social_blocked(g.user_id, p_user) loop
      insert into public.social_notices (user_id, actor, kind, entity, extra, group_id, delivered_at) values (v_person.user_id, p_user, 'message', v_row.id, left(v_extra, 180), p_other, case when v_person.silent then now() end);
      perform public.social_signal(v_person.user_id, 'notice', jsonb_build_object('kind', 'message', 'actor', p_other));
    end loop;
  else perform public.social_notify(p_other, p_user, 'message', v_row.id, v_extra); end if;
  return public.social_message_json(p_user, v_row);
end $$;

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
    'temporary', false, 'fleeting', public.social_fleeting(p_user, p_other),
    'private', public.social_private_state(p_user, p_other),
    'messages', coalesce((select jsonb_agg(public.social_message_json(p_user, m) order by m.created_at) from (
      select * from public.social_messages x where least(sender, recipient) = least(p_user, p_other) and greatest(sender, recipient) = greatest(p_user, p_other) and group_id is null
        and created_at > v_cleared and (p_before is null or created_at < p_before) and not temporary order by created_at desc limit 40) m), '[]'::jsonb));
end $$;

-- El espacio temporal: sólo lo de las últimas 24 horas que esta persona no ha vaciado.
create or replace function public.social_chat_temporary(p_user uuid, p_other uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.social_blocked(p_user, p_other) or not exists (select 1 from public.social_profiles where user_id = p_other) then raise exception 'FRIEND_NOT_FOUND'; end if;
  return jsonb_build_object('person', public.social_person(p_other), 'open', public.social_are_friends(p_user, p_other), 'temporary', true,
    'muted', coalesce((select muted from public.social_chat_state where user_id = p_user and other = p_other), false),
    'readAt', (select nullif(temp_read_at, 'epoch') from public.social_chat_state where user_id = p_other and other = p_user),
    'messages', coalesce((select jsonb_agg(public.social_message_json(p_user, m) order by m.created_at) from (
      select * from public.social_messages x where least(sender, recipient) = least(p_user, p_other) and greatest(sender, recipient) = greatest(p_user, p_other) and group_id is null and temporary
        and created_at > coalesce((select temp_cleared_at from public.social_chat_state where user_id = p_user and other = p_other), 'epoch') and public.social_message_live(x) order by created_at desc limit 300) m), '[]'::jsonb));
end $$;

create or replace function public.social_read_temporary(p_user uuid, p_other uuid, p_at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare v_until timestamptz := least(p_at, clock_timestamp()); v_before timestamptz;
begin
  if not exists (select 1 from public.social_profiles where user_id = p_other) then return; end if;
  select temp_read_at into v_before from public.social_chat_state where user_id = p_user and other = p_other;
  insert into public.social_chat_state (user_id, other, read_at, temp_read_at) values (p_user, p_other, 'epoch', v_until)
  on conflict (user_id, other) do update set temp_read_at = greatest(social_chat_state.temp_read_at, excluded.temp_read_at);
  delete from public.social_notices where user_id = p_user and actor = p_other and kind = 'message' and group_id is null and extra = '#temporary' and created_at <= v_until + interval '1 second';
  if exists (select 1 from public.social_messages where sender = p_other and recipient = p_user and temporary and created_at > coalesce(v_before, 'epoch') and created_at <= v_until) then
    perform public.social_signal(p_other, 'chat', jsonb_build_object('actor', p_user));
  end if;
end $$;

-- Vaciar es de cada quien: la otra persona conserva lo suyo hasta que también vacíe o pasen 24 horas.
-- El archivo se borra de verdad cuando ya nadie puede verlo.
create or replace function public.social_clear_temporary(p_user uuid, p_other uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_files text[]; v_theirs timestamptz;
begin
  if not exists (select 1 from public.social_profiles where user_id = p_other) then raise exception 'FRIEND_NOT_FOUND'; end if;
  insert into public.social_chat_state (user_id, other, read_at, temp_cleared_at) values (p_user, p_other, 'epoch', clock_timestamp())
  on conflict (user_id, other) do update set temp_cleared_at = clock_timestamp();
  delete from public.social_notices where user_id = p_user and actor = p_other and kind = 'message' and group_id is null and extra = '#temporary';
  select coalesce(max(temp_cleared_at), 'epoch') into v_theirs from public.social_chat_state where user_id = p_other and other = p_user;
  with gone as (
    delete from public.social_messages m where m.temporary and m.group_id is null and least(m.sender, m.recipient) = least(p_user, p_other) and greatest(m.sender, m.recipient) = greatest(p_user, p_other)
      and (m.created_at <= v_theirs or not public.social_message_live(m))
    returning public.social_message_files(m) as files)
  select coalesce((select array_agg(file) from gone, unnest(gone.files) file), '{}') into v_files;
  return v_files;
end $$;

-- Las versiones anteriores de la app encendían un interruptor compartido y borraban al salir. Ya no hacen nada.
create or replace function public.social_set_temporary(p_user uuid, p_other uuid, p_on boolean) returns void
language sql security definer set search_path = public as $$ select null::void; $$;
create or replace function public.social_leave_chat(p_user uuid, p_other uuid) returns text[]
language sql security definer set search_path = public as $$ select '{}'::text[]; $$;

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
  if exists (select 1 from public.social_messages where sender = p_other and recipient = p_user and not temporary and created_at > coalesce(v_before, 'epoch') and created_at <= v_until) then
    perform public.social_signal(p_other, 'chat', jsonb_build_object('actor', p_user));
  end if;
end $$;

create or replace function public.social_delete_message(p_user uuid, p_message uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages;
begin
  select * into v_row from public.social_messages where id = p_message and sender = p_user and deleted_at is null and event is null and coalesce(ref->>'type', '') <> 'call' for update;
  if v_row.id is null then raise exception 'MESSAGE_NOT_FOUND'; end if;
  -- Lo temporal se quita sin dejar rastro, para las dos personas.
  if v_row.temporary then
    delete from public.social_notices where kind = 'message' and entity = p_message;
    delete from public.social_messages where id = p_message;
    perform public.social_message_signal(p_user, v_row);
    return public.social_message_files(v_row);
  end if;
  update public.social_messages set deleted_at = now(), body = '', photo = null, photos = null, voice = null, film = null, ref = null, once = false where id = p_message;
  delete from public.social_message_reactions where message_id = p_message;
  delete from public.social_notices where kind = 'message' and entity = p_message;
  perform public.social_message_signal(p_user, v_row);
  return public.social_message_files(v_row);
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
    select greatest(m.created_at, (k.fleeting->>'at')::timestamptz) as at, jsonb_build_object('person', public.social_person(k.other), 'muted', coalesce((k.s).muted, false), 'fleeting', k.fleeting,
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

create or replace function public.social_counts(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'notices', (select count(*) from public.social_notices where user_id = p_user and kind <> 'message' and read_at is null),
    'chats', (select count(distinct m.sender) from public.social_messages m left join public.social_chat_state s on s.user_id = p_user and s.other = m.sender
      where m.recipient = p_user and public.social_message_new(m, s) and not public.social_blocked(p_user, m.sender))
      + (select count(*) from public.social_group_members g where g.user_id = p_user and exists (select 1 from public.social_messages u where u.group_id = g.group_id and u.sender <> p_user and u.deleted_at is null and u.event is null
        and u.created_at > greatest(g.read_at, g.cleared_at) and not public.social_blocked(p_user, u.sender))));
$$;

create or replace function public.social_chat_options(p_user uuid, p_other uuid, p_muted boolean, p_clear boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.social_in_group(p_user, p_other) then
    update public.social_group_members set muted = coalesce(p_muted, muted), cleared_at = case when p_clear then clock_timestamp() else cleared_at end where group_id = p_other and user_id = p_user;
    if p_clear then delete from public.social_notices where user_id = p_user and group_id = p_other; end if;
    return;
  end if;
  if not exists (select 1 from public.social_profiles where user_id = p_other) then raise exception 'FRIEND_NOT_FOUND'; end if;
  insert into public.social_chat_state (user_id, other, muted, cleared_at) values (p_user, p_other, coalesce(p_muted, false), case when p_clear then clock_timestamp() else 'epoch' end)
  on conflict (user_id, other) do update set muted = coalesce(p_muted, social_chat_state.muted), cleared_at = case when p_clear then clock_timestamp() else social_chat_state.cleared_at end;
  if p_clear then delete from public.social_notices where user_id = p_user and actor = p_other and kind = 'message' and extra is distinct from '#temporary' and group_id is null; end if;
end $$;

-- ---------- Llamadas ----------

create or replace function public.social_call_json(p_user uuid, p_call public.social_calls) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_call.id, 'mine', p_call.caller = p_user, 'video', p_call.video, 'state', p_call.state, 'createdAt', p_call.created_at, 'answeredAt', p_call.answered_at,
    'person', public.social_person(case when p_call.caller = p_user then p_call.callee else p_call.caller end));
$$;

-- Cierra la llamada una sola vez y deja el registro en el chat.
create or replace function public.social_call_close(p_call uuid, p_state text) returns public.social_calls
language plpgsql security definer set search_path = public as $$
declare v_call public.social_calls; v_missed boolean;
begin
  update public.social_calls set state = p_state, ended_at = clock_timestamp() where id = p_call and state in ('ringing', 'active') returning * into v_call;
  if v_call.id is null then select * into v_call from public.social_calls where id = p_call; return v_call; end if;
  delete from public.social_call_signals where call_id = p_call;
  v_missed := p_state in ('missed', 'cancelled');
  if public.social_are_friends(v_call.caller, v_call.callee) then
    insert into public.social_messages (id, sender, recipient, ref) values (gen_random_uuid(), v_call.caller, v_call.callee, jsonb_build_object('type', 'call', 'video', v_call.video,
      'state', case when v_missed then 'missed' else p_state end, 'seconds', case when v_call.answered_at is not null then round(extract(epoch from v_call.ended_at - v_call.answered_at)) else 0 end));
    if v_missed then perform public.social_notify(v_call.callee, v_call.caller, 'missed_call', v_call.id, case when v_call.video then '#video' else '#voice' end); end if;
  end if;
  perform public.social_signal(v_call.caller, 'call', jsonb_build_object('actor', v_call.callee, 'id', v_call.id));
  perform public.social_signal(v_call.callee, 'call', jsonb_build_object('actor', v_call.caller, 'id', v_call.id));
  return v_call;
end $$;

-- Lo que quedó abierto porque un teléfono se apagó o perdió la red.
create or replace function public.social_calls_expire(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_call public.social_calls;
begin
  for v_call in select * from public.social_calls where p_user in (caller, callee) and state in ('ringing', 'active')
    and case when state = 'ringing' then created_at < now() - interval '50 seconds' or caller_seen < now() - interval '20 seconds'
      else greatest(caller_seen, coalesce(callee_seen, 'epoch')) < now() - interval '45 seconds' or least(caller_seen, coalesce(callee_seen, answered_at)) < now() - interval '75 seconds' end loop
    perform public.social_call_close(v_call.id, case when v_call.state = 'ringing' then 'missed' else 'ended' end);
  end loop;
end $$;

create or replace function public.social_call_start(p_user uuid, p_other uuid, p_id uuid, p_video boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_call public.social_calls;
begin
  perform public.social_require_profile(p_user);
  if not public.social_are_friends(p_user, p_other) or public.social_blocked(p_user, p_other) then raise exception 'CALL_FRIENDS'; end if;
  -- Dos personas que se llaman al mismo tiempo entran a la misma llamada.
  perform pg_advisory_xact_lock(hashtextextended(least(p_user, p_other)::text || greatest(p_user, p_other)::text, 31));
  select * into v_call from public.social_calls where id = p_id;
  if v_call.id is not null then
    if v_call.caller <> p_user then raise exception 'CALL_GONE'; end if;
    return public.social_call_json(p_user, v_call);
  end if;
  perform public.social_calls_expire(p_user);
  perform public.social_calls_expire(p_other);
  select * into v_call from public.social_calls where caller = p_other and callee = p_user and state = 'ringing';
  if v_call.id is not null then return public.social_call_json(p_user, v_call); end if;
  if exists (select 1 from public.social_calls where p_user in (caller, callee) and state in ('ringing', 'active')) then raise exception 'CALL_ONGOING'; end if;
  if (select count(*) from public.social_calls where caller = p_user and created_at > now() - interval '1 hour') >= 40
    or (select count(*) from public.social_calls where caller = p_user and callee = p_other and state in ('missed', 'cancelled', 'declined') and created_at > now() - interval '10 minutes') >= 6 then raise exception 'CALL_LIMIT'; end if;
  if exists (select 1 from public.social_calls where p_other in (caller, callee) and state in ('ringing', 'active')) then
    insert into public.social_calls (id, caller, callee, video) values (p_id, p_user, p_other, p_video);
    v_call := public.social_call_close(p_id, 'missed');
    return public.social_call_json(p_user, v_call) || '{"busy": true}'::jsonb;
  end if;
  insert into public.social_calls (id, caller, callee, video) values (p_id, p_user, p_other, p_video) returning * into v_call;
  perform public.social_signal(p_other, 'call', jsonb_build_object('actor', p_user, 'id', p_id));
  return public.social_call_json(p_user, v_call);
end $$;

-- La que está sonando para esta persona, si hay.
create or replace function public.social_call_ringing(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_call public.social_calls;
begin
  perform public.social_calls_expire(p_user);
  select * into v_call from public.social_calls c where callee = p_user and state = 'ringing' and not public.social_blocked(caller, callee) order by created_at desc limit 1;
  return case when v_call.id is not null then public.social_call_json(p_user, v_call) end;
end $$;

create or replace function public.social_call_answer(p_user uuid, p_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_call public.social_calls;
begin
  select * into v_call from public.social_calls where id = p_id and callee = p_user for update;
  if v_call.id is null or v_call.state <> 'ringing' then raise exception 'CALL_GONE'; end if;
  if p_accept then
    if exists (select 1 from public.social_calls where p_user in (caller, callee) and state = 'active') then raise exception 'CALL_ONGOING'; end if;
    update public.social_calls set state = 'active', answered_at = clock_timestamp(), callee_seen = clock_timestamp() where id = p_id returning * into v_call;
    perform public.social_signal(v_call.caller, 'call', jsonb_build_object('actor', p_user, 'id', p_id));
    -- Sus otros dispositivos dejan de sonar.
    perform public.social_signal(p_user, 'call', jsonb_build_object('actor', v_call.caller, 'id', p_id));
  else v_call := public.social_call_close(p_id, 'declined'); end if;
  return public.social_call_json(p_user, v_call);
end $$;

create or replace function public.social_call_end(p_user uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_call public.social_calls;
begin
  select * into v_call from public.social_calls where id = p_id and p_user in (caller, callee);
  if v_call.id is null or v_call.state not in ('ringing', 'active') then return; end if;
  perform public.social_call_close(p_id, case when v_call.state = 'active' then 'ended' when v_call.caller = p_user then 'cancelled' else 'declined' end);
end $$;

create or replace function public.social_call_send(p_user uuid, p_id uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_call public.social_calls; v_other uuid;
begin
  select * into v_call from public.social_calls where id = p_id and p_user in (caller, callee) and state in ('ringing', 'active');
  if v_call.id is null then raise exception 'CALL_GONE'; end if;
  if (select count(*) from public.social_call_signals where call_id = p_id) > 600 then raise exception 'CALL_GONE'; end if;
  v_other := case when v_call.caller = p_user then v_call.callee else v_call.caller end;
  insert into public.social_call_signals (call_id, recipient, data) select p_id, v_other, item from jsonb_array_elements(p_data) with ordinality as list(item, place) order by place;
  perform public.social_signal(v_other, 'call', jsonb_build_object('actor', p_user, 'id', p_id));
end $$;

-- Cómo va la llamada y los recados nuevos. Preguntar también avisa que este teléfono sigue aquí.
create or replace function public.social_call_check(p_user uuid, p_id uuid, p_after bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_call public.social_calls;
begin
  perform public.social_calls_expire(p_user);
  update public.social_calls set caller_seen = case when caller = p_user then clock_timestamp() else caller_seen end, callee_seen = case when callee = p_user then clock_timestamp() else callee_seen end
  where id = p_id and p_user in (caller, callee) returning * into v_call;
  if v_call.id is null then raise exception 'CALL_GONE'; end if;
  return public.social_call_json(p_user, v_call) || jsonb_build_object('signals', coalesce((select jsonb_agg(jsonb_build_object('n', n, 'data', data) order by n) from public.social_call_signals where call_id = p_id and recipient = p_user and n > p_after), '[]'::jsonb));
end $$;

-- Bloquear cuelga: nadie sigue en una llamada con quien acaba de bloquear.
create or replace function public.social_block_hangs_up() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_call uuid;
begin
  for v_call in select id from public.social_calls where state in ('ringing', 'active') and ((caller = new.blocker and callee = new.blocked) or (caller = new.blocked and callee = new.blocker)) loop
    perform public.social_call_close(v_call, 'ended');
  end loop;
  return new;
end $$;
drop trigger if exists social_block_hangs_up on public.social_blocks;
create trigger social_block_hangs_up after insert on public.social_blocks for each row execute function public.social_block_hangs_up();

-- ---------- Permisos ----------

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'social\_%' and proname <> 'social_can_join' loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
