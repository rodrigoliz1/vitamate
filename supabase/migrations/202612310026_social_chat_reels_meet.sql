-- Chat: editar, notas de voz, varias fotos, foto de una vez, chat temporal y grupos.
-- Reels: orden y vistas de los videos. Conocer gente: voluntario y sólo para mayores de 18.
-- Sólo agrega: lo ya guardado no cambia.

-- ---------- Tablas ----------

create table if not exists public.social_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 50),
  photo text,
  created_by uuid references public.social_profiles(user_id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.social_group_members (
  group_id uuid not null references public.social_groups(id) on delete cascade,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  admin boolean not null default false,
  joined_at timestamptz not null default clock_timestamp(),
  read_at timestamptz not null default clock_timestamp(),
  -- Quien entra no ve lo que se escribió antes.
  cleared_at timestamptz not null default clock_timestamp(),
  muted boolean not null default false,
  primary key (group_id, user_id)
);
create index if not exists social_group_members_user_idx on public.social_group_members (user_id);

alter table public.social_messages alter column recipient drop not null;
alter table public.social_messages
  add column if not exists group_id uuid references public.social_groups(id) on delete cascade,
  add column if not exists edited_at timestamptz,
  add column if not exists photos text[],
  add column if not exists voice jsonb,
  add column if not exists once boolean not null default false,
  add column if not exists opened_at timestamptz,
  add column if not exists temporary boolean not null default false,
  add column if not exists event jsonb;
create index if not exists social_messages_group_idx on public.social_messages (group_id, created_at desc) where group_id is not null;
create index if not exists social_messages_temporary_idx on public.social_messages (created_at) where temporary;
do $$
declare v_name text;
begin
  -- La regla anterior exigía texto, foto o publicación; ahora también valen voz y eventos.
  for v_name in select conname from pg_constraint where conrelid = 'public.social_messages'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%deleted_at IS NOT NULL%' loop
    execute format('alter table public.social_messages drop constraint %I', v_name);
  end loop;
end $$;
alter table public.social_messages add constraint social_messages_content_check
  check (deleted_at is not null or opened_at is not null or body <> '' or photo is not null or ref is not null or voice is not null or event is not null);
alter table public.social_messages drop constraint if exists social_messages_target_check;
alter table public.social_messages add constraint social_messages_target_check check ((recipient is null) <> (group_id is null));

alter table public.social_notices add column if not exists group_id uuid references public.social_groups(id) on delete cascade;

-- El chat temporal vale para las dos personas. `a` es la de id menor.
create table if not exists public.social_temporary_chats (
  a uuid not null references public.social_profiles(user_id) on delete cascade,
  b uuid not null references public.social_profiles(user_id) on delete cascade,
  started_by uuid not null references public.social_profiles(user_id) on delete cascade,
  started_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);

create table if not exists public.social_reel_views (
  post_id uuid not null references public.social_posts(id) on delete cascade,
  viewer uuid not null references public.social_profiles(user_id) on delete cascade,
  seconds real not null default 0,
  seen_at timestamptz not null default now(),
  -- «No me interesa»: ya no se sugiere, pero sigue en el perfil y en lo guardado.
  skipped boolean not null default false,
  primary key (post_id, viewer)
);
create index if not exists social_reel_views_viewer_idx on public.social_reel_views (viewer);
create index if not exists social_posts_video_idx on public.social_posts (created_at desc) where video is not null;

-- Lo que cada persona decide decir para que otras la encuentren.
create table if not exists public.social_meet (
  user_id uuid primary key references public.social_profiles(user_id) on delete cascade,
  active boolean not null default true,
  -- Sólo se usa para calcular la edad: la fecha no sale de aquí.
  birthday date not null,
  show_age boolean not null default true,
  about text not null default '' check (char_length(about) <= 200),
  interests text[] not null default '{}' check (cardinality(interests) <= 12),
  goals text[] not null default '{}' check (cardinality(goals) <= 6),
  looking text[] not null default '{}' check (cardinality(looking) <= 5),
  -- Zona de unos 10 km, nunca la ubicación exacta: por eso un solo decimal.
  zone_lat numeric(3, 1) check (zone_lat between -90 and 90),
  zone_lng numeric(4, 1) check (zone_lng between -180 and 180),
  -- Tres reportes lo ocultan; volver a guardar no lo regresa.
  hidden_at timestamptz,
  -- Pocos cambios de zona al día: moverla a voluntad permitiría ubicar a alguien.
  zone_day date,
  zone_moves integer not null default 0,
  updated_at timestamptz not null default now(),
  check ((zone_lat is null) = (zone_lng is null))
);
create index if not exists social_meet_active_idx on public.social_meet (updated_at desc) where active;

do $$
declare v_table text;
begin
  foreach v_table in array array['social_groups', 'social_group_members', 'social_temporary_chats', 'social_reel_views', 'social_meet'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from anon, authenticated', v_table);
    execute format('grant select, insert, update, delete on public.%I to service_role', v_table);
  end loop;
end $$;

do $$ begin
  if to_regclass('storage.buckets') is not null then
    update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime', 'audio/mp4', 'audio/wav'] where id = 'social-media';
  end if;
end $$;

-- ---------- Grupos ----------

create or replace function public.social_in_group(p_user uuid, p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.social_group_members where group_id = p_group and user_id = p_user);
$$;

-- Un grupo nunca se queda sin quien lo administre, ni vacío. Vale también al borrar una cuenta.
create or replace function public.social_on_member_gone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Si dos personas salen a la vez, la segunda espera y ve lo que dejó la primera.
  perform 1 from public.social_groups where id = old.group_id for update;
  if not exists (select 1 from public.social_group_members where group_id = old.group_id) then
    delete from public.social_groups where id = old.group_id;
  elsif not exists (select 1 from public.social_group_members where group_id = old.group_id and admin) then
    update public.social_group_members set admin = true where group_id = old.group_id and user_id = (
      select user_id from public.social_group_members where group_id = old.group_id order by joined_at, user_id limit 1);
  end if;
  return null;
end $$;
drop trigger if exists social_member_gone on public.social_group_members;
create trigger social_member_gone after delete on public.social_group_members for each row execute function public.social_on_member_gone();

create or replace function public.social_group_signal(p_group uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_person uuid;
begin
  for v_person in select user_id from public.social_group_members where group_id = p_group and user_id <> p_actor loop
    perform public.social_signal(v_person, 'chat', jsonb_build_object('actor', p_group));
  end loop;
end $$;

-- Lo que pasó en el grupo queda escrito en la conversación.
create or replace function public.social_group_event(p_group uuid, p_actor uuid, p_event jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.social_messages (sender, group_id, event) values (p_actor, p_group, p_event);
  perform public.social_group_signal(p_group, p_actor);
end $$;

create or replace function public.social_create_group(p_user uuid, p_name text, p_photo text, p_people uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_people uuid[];
begin
  perform public.social_require_profile(p_user);
  select coalesce(array_agg(distinct person), '{}') into v_people from unnest(p_people) person where public.social_are_friends(p_user, person);
  if cardinality(v_people) = 0 or cardinality(v_people) > 49 then raise exception 'GROUP_PEOPLE'; end if;
  if (select count(*) from public.social_groups where created_by = p_user and created_at > now() - interval '1 day') >= 10 then raise exception 'GROUP_LIMIT'; end if;
  insert into public.social_groups (name, photo, created_by) values (trim(p_name), p_photo, p_user) returning id into v_id;
  insert into public.social_group_members (group_id, user_id, admin) values (v_id, p_user, true);
  insert into public.social_group_members (group_id, user_id) select v_id, person from unnest(v_people) person;
  perform public.social_group_event(v_id, p_user, '{"type": "created"}');
  return v_id;
end $$;

-- Agregar puede cualquiera del grupo, y sólo a sus amistades; quitar y cambiar datos, quien administra.
create or replace function public.social_group_add(p_user uuid, p_group uuid, p_people uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare v_person uuid;
begin
  if not public.social_in_group(p_user, p_group) then raise exception 'GROUP_NOT_FOUND'; end if;
  perform 1 from public.social_groups where id = p_group for update;
  for v_person in select distinct person from unnest(p_people) person where public.social_are_friends(p_user, person) and not public.social_in_group(person, p_group) loop
    if (select count(*) from public.social_group_members where group_id = p_group) >= 50 then raise exception 'GROUP_FULL'; end if;
    insert into public.social_group_members (group_id, user_id) values (p_group, v_person);
    perform public.social_group_event(p_group, p_user, jsonb_build_object('type', 'added', 'person', v_person));
  end loop;
end $$;

create or replace function public.social_group_remove(p_user uuid, p_group uuid, p_person uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.social_groups where id = p_group for update;
  if not public.social_in_group(p_user, p_group) then raise exception 'GROUP_NOT_FOUND'; end if;
  if p_user <> p_person and not exists (select 1 from public.social_group_members where group_id = p_group and user_id = p_user and admin) then raise exception 'GROUP_ADMIN'; end if;
  if not public.social_in_group(p_person, p_group) then return; end if;
  if p_user = p_person then perform public.social_group_event(p_group, p_user, '{"type": "left"}');
  else perform public.social_group_event(p_group, p_user, jsonb_build_object('type', 'removed', 'person', p_person)); end if;
  delete from public.social_notices where user_id = p_person and group_id = p_group;
  delete from public.social_group_members where group_id = p_group and user_id = p_person;
end $$;

create or replace function public.social_group_admin(p_user uuid, p_group uuid, p_person uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.social_group_members where group_id = p_group and user_id = p_user and admin) then raise exception 'GROUP_ADMIN'; end if;
  update public.social_group_members set admin = true where group_id = p_group and user_id = p_person;
  perform public.social_group_signal(p_group, p_user);
end $$;

-- Devuelve la foto anterior si dejó de usarse.
create or replace function public.social_group_edit(p_user uuid, p_group uuid, p_changes jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare v_old public.social_groups;
begin
  if not exists (select 1 from public.social_group_members where group_id = p_group and user_id = p_user and admin) then raise exception 'GROUP_ADMIN'; end if;
  select * into v_old from public.social_groups where id = p_group for update;
  update public.social_groups set
    name = case when p_changes ? 'name' then trim(p_changes->>'name') else name end,
    photo = case when p_changes ? 'photo' then p_changes->>'photo' else photo end where id = p_group;
  if p_changes ? 'name' and trim(p_changes->>'name') <> v_old.name then perform public.social_group_event(p_group, p_user, jsonb_build_object('type', 'renamed', 'name', trim(p_changes->>'name'))); end if;
  if p_changes ? 'photo' and p_changes->>'photo' is distinct from v_old.photo then
    perform public.social_group_event(p_group, p_user, '{"type": "photo"}');
    return v_old.photo;
  end if;
  return null;
end $$;

-- ---------- Mensajes ----------

create or replace function public.social_message_live(p_message public.social_messages) returns boolean
language sql stable set search_path = public as $$ select not p_message.temporary or p_message.created_at > now() - interval '24 hours'; $$;

-- Quién puede ver un mensaje: las dos personas, o quien está en el grupo desde antes de que se mandara.
create or replace function public.social_message_for(p_user uuid, p_message uuid) returns public.social_messages
language plpgsql stable security definer set search_path = public as $$
declare v_row public.social_messages;
begin
  select * into v_row from public.social_messages m where id = p_message and deleted_at is null and event is null and public.social_message_live(m)
    and (p_user in (sender, recipient) or exists (select 1 from public.social_group_members g where g.group_id = m.group_id and g.user_id = p_user and m.created_at > g.joined_at));
  if v_row.id is null or (v_row.recipient is not null and public.social_blocked(v_row.sender, v_row.recipient)) or (v_row.group_id is not null and not public.social_in_group(p_user, v_row.group_id)) then raise exception 'MESSAGE_NOT_FOUND'; end if;
  return v_row;
end $$;

create or replace function public.social_message_signal(p_user uuid, p_message public.social_messages) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_message.group_id is not null then perform public.social_group_signal(p_message.group_id, p_user);
  else perform public.social_signal(case when p_message.sender = p_user then p_message.recipient else p_message.sender end, 'chat', jsonb_build_object('actor', p_user)); end if;
end $$;

create or replace function public.social_message_files(p_message public.social_messages) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(distinct file), '{}') from unnest(coalesce(p_message.photos, '{}') || p_message.photo || (p_message.voice->>'clip')) file where file is not null;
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
        when p_message.ref is not null then jsonb_build_object('type', p_message.ref->>'type') end,
      -- La cita no enseña lo que esta persona ya no puede ver: lo borrado, lo vencido, lo anterior a su entrada o lo de alguien bloqueado.
      'replyTo', (select jsonb_build_object('id', r.id, 'mine', r.sender = p_user, 'name', public.social_person(r.sender)->>'name', 'body', case when r.shown then left(r.body, 140) else '' end,
          'hasPhoto', r.shown and (r.photo is not null or r.once), 'hasVoice', r.shown and r.voice is not null, 'deleted', not r.shown)
        from (select q.*, q.deleted_at is null and public.social_message_live(q) and not public.social_blocked(p_user, q.sender)
            and (q.group_id is null or exists (select 1 from public.social_group_members g where g.group_id = q.group_id and g.user_id = p_user and q.created_at >= g.joined_at)) as shown
          from public.social_messages q where q.id = p_message.reply_to) r),
      'reactions', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'mine', x.user_id = p_user)) from public.social_message_reactions x where x.message_id = p_message.id), '[]'::jsonb))
      || case when p_message.edited_at is not null then '{"edited": true}'::jsonb else '{}'::jsonb end
      || case when p_message.temporary then '{"temporary": true}'::jsonb else '{}'::jsonb end
      || case when p_message.voice is not null then jsonb_build_object('voice', p_message.voice) else '{}'::jsonb end
      || case when cardinality(p_message.photos) > 1 then jsonb_build_object('photos', to_jsonb(p_message.photos)) else '{}'::jsonb end
      || case when p_message.once then jsonb_build_object('once', jsonb_build_object('opened', p_message.opened_at is not null)) else '{}'::jsonb end end;
$$;

create or replace function public.social_notice_json(p_notice public.social_notices) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_notice.id, 'kind', p_notice.kind, 'actor', public.social_person(p_notice.actor), 'entity', p_notice.entity, 'extra', p_notice.extra, 'createdAt', p_notice.created_at, 'read', p_notice.read_at is not null)
    || case when p_notice.group_id is not null then jsonb_build_object('group', (select jsonb_build_object('id', id, 'name', name) from public.social_groups where id = p_notice.group_id)) else '{}'::jsonb end;
$$;

create or replace function public.social_send_message(p_user uuid, p_other uuid, p_message jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages; v_id uuid := (p_message->>'id')::uuid; v_reply uuid := (p_message->>'replyTo')::uuid; v_ref jsonb := nullif(p_message->'ref', 'null'::jsonb);
  v_photos text[] := array(select jsonb_array_elements_text(coalesce(nullif(p_message->'photos', 'null'::jsonb), '[]'::jsonb))); v_voice jsonb := nullif(p_message->'voice', 'null'::jsonb);
  v_group boolean := public.social_in_group(p_user, p_other); v_temporary boolean; v_once boolean; v_extra text; v_person record;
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
  if v_reply is not null and not exists (select 1 from public.social_messages where id = v_reply and case when v_group then group_id = p_other else group_id is null and p_user in (sender, recipient) and p_other in (sender, recipient) end) then v_reply := null; end if;
  if v_ref->>'type' = 'post' then perform public.social_visible_post(p_user, (v_ref->>'id')::uuid); end if;
  -- Si cualquiera de las dos personas ya lo encendió, el mensaje es temporal.
  v_temporary := not v_group and (coalesce((p_message->>'temporary')::boolean, false) or exists (select 1 from public.social_temporary_chats where a = least(p_user, p_other) and b = greatest(p_user, p_other)));
  v_once := not v_group and coalesce((p_message->>'once')::boolean, false) and p_message->>'photo' is not null;
  insert into public.social_messages (id, sender, recipient, group_id, body, photo, photos, voice, once, temporary, ref, reply_to)
  values (v_id, p_user, case when not v_group then p_other end, case when v_group then p_other end, coalesce(p_message->>'body', ''), p_message->>'photo', case when cardinality(v_photos) > 1 and not v_once then v_photos end, v_voice, v_once, v_temporary, v_ref, v_reply) returning * into v_row;
  -- El aviso de algo temporal no dice qué era.
  v_extra := case when v_temporary then '#temporary' when v_once then '#once' when v_row.body <> '' then v_row.body when v_voice is not null then '#voice' when v_row.photo is not null then '#photo' else '#post' end;
  if v_group then
    for v_person in select g.user_id, g.muted or 'messages' = any(s.quiet) as silent from public.social_group_members g join public.social_profiles s on s.user_id = g.user_id where g.group_id = p_other and g.user_id <> p_user and not public.social_blocked(g.user_id, p_user) loop
      insert into public.social_notices (user_id, actor, kind, entity, extra, group_id, delivered_at) values (v_person.user_id, p_user, 'message', v_row.id, left(v_extra, 180), p_other, case when v_person.silent then now() end);
      perform public.social_signal(v_person.user_id, 'notice', jsonb_build_object('kind', 'message', 'actor', p_other));
    end loop;
  else perform public.social_notify(p_other, p_user, 'message', v_row.id, v_extra); end if;
  return public.social_message_json(p_user, v_row);
end $$;

-- Como en otras apps: sólo el texto propio y durante los primeros 15 minutos.
create or replace function public.social_edit_message(p_user uuid, p_message uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages := public.social_message_for(p_user, p_message);
begin
  if v_row.sender <> p_user or v_row.body = '' or p_body = '' then raise exception 'MESSAGE_NOT_FOUND'; end if;
  if v_row.created_at < now() - interval '15 minutes' then raise exception 'EDIT_CLOSED'; end if;
  if v_row.body is distinct from p_body then
    update public.social_messages set body = p_body, edited_at = now() where id = p_message returning * into v_row;
    update public.social_notices set extra = left(p_body, 180) where kind = 'message' and entity = p_message and extra not like '#%';
    perform public.social_message_signal(p_user, v_row);
  end if;
  return public.social_message_json(p_user, v_row);
end $$;

-- La primera vez entrega el archivo; después ya no existe para nadie.
create or replace function public.social_open_once(p_user uuid, p_message uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages := public.social_message_for(p_user, p_message); v_file text;
begin
  if v_row.recipient is distinct from p_user or not v_row.once then raise exception 'MESSAGE_NOT_FOUND'; end if;
  select photo into v_file from public.social_messages where id = p_message and opened_at is null for update;
  if v_file is null then raise exception 'ONCE_OPENED'; end if;
  update public.social_messages set opened_at = now(), photo = null where id = p_message;
  perform public.social_message_signal(p_user, v_row);
  return v_file;
end $$;

create or replace function public.social_set_temporary(p_user uuid, p_other uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.social_are_friends(p_user, p_other) then raise exception 'CHAT_CLOSED'; end if;
  if p_on then insert into public.social_temporary_chats (a, b, started_by) values (least(p_user, p_other), greatest(p_user, p_other), p_user) on conflict do nothing;
  else delete from public.social_temporary_chats where a = least(p_user, p_other) and b = greatest(p_user, p_other); end if;
  perform public.social_signal(p_other, 'chat', jsonb_build_object('actor', p_user));
end $$;

-- Al salir del chat se borra lo temporal que esta persona ya leyó, y lo que pasó de 24 horas.
create or replace function public.social_leave_chat(p_user uuid, p_other uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_files text[]; v_gone integer;
begin
  with gone as (
    delete from public.social_messages m where m.temporary and p_user in (m.sender, m.recipient) and (not public.social_message_live(m)
      or (m.sender = p_other and m.recipient = p_user and m.created_at <= coalesce((select read_at from public.social_chat_state where user_id = p_user and other = p_other), 'epoch')))
    returning m.id, public.social_message_files(m) as files),
  notices as (delete from public.social_notices where kind = 'message' and entity in (select id from gone))
  select count(*), coalesce((select array_agg(file) from gone, unnest(gone.files) file), '{}') into v_gone, v_files from gone;
  if v_gone > 0 then perform public.social_signal(p_other, 'chat', jsonb_build_object('actor', p_user)); end if;
  return v_files;
end $$;

-- Lo temporal que pasó de 24 horas se borra aunque nadie vuelva a abrir ese chat.
create or replace function public.social_purge_temporary() returns text[]
language sql security definer set search_path = public as $$
  with gone as (
    delete from public.social_messages m where m.id in (
      select id from public.social_messages where temporary and created_at <= now() - interval '24 hours' order by created_at limit 100 for update skip locked)
    returning m.id, public.social_message_files(m) as files),
  notices as (delete from public.social_notices where kind = 'message' and entity in (select id from gone))
  select coalesce((select array_agg(file) from gone, unnest(gone.files) file), '{}');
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
    'temporary', exists (select 1 from public.social_temporary_chats where a = least(p_user, p_other) and b = greatest(p_user, p_other)),
    'messages', coalesce((select jsonb_agg(public.social_message_json(p_user, m) order by m.created_at) from (
      select * from public.social_messages x where least(sender, recipient) = least(p_user, p_other) and greatest(sender, recipient) = greatest(p_user, p_other) and group_id is null
        and created_at > v_cleared and (p_before is null or created_at < p_before) and public.social_message_live(x) order by created_at desc limit 40) m), '[]'::jsonb));
end $$;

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
  delete from public.social_notices where user_id = p_user and actor = p_other and kind = 'message' and group_id is null and created_at <= v_until + interval '1 second';
  if exists (select 1 from public.social_messages where sender = p_other and recipient = p_user and created_at > coalesce(v_before, 'epoch') and created_at <= v_until) then
    perform public.social_signal(p_other, 'chat', jsonb_build_object('actor', p_user));
  end if;
end $$;

create or replace function public.social_chats(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with last as (
    select distinct on (other) other, m.id, m.created_at from (
      select case when x.sender = p_user then x.recipient else x.sender end as other, x.id, x.created_at from public.social_messages x where p_user in (x.sender, x.recipient) and x.group_id is null and public.social_message_live(x)) m
    where m.created_at > coalesce((select cleared_at from public.social_chat_state s where s.user_id = p_user and s.other = m.other), 'epoch')
      and not public.social_blocked(p_user, m.other)
    order by other, m.created_at desc),
  people as (
    select l.created_at as at, jsonb_build_object('person', public.social_person(l.other), 'last', public.social_message_json(p_user, m), 'muted', coalesce(s.muted, false),
      'readAt', (select read_at from public.social_chat_state t where t.user_id = l.other and t.other = p_user),
      'unread', (select count(*) from public.social_messages u where u.sender = l.other and u.recipient = p_user and u.deleted_at is null and public.social_message_live(u) and u.created_at > greatest(coalesce(s.read_at, 'epoch'), coalesce(s.cleared_at, 'epoch')))) as chat
    from last l join public.social_messages m on m.id = l.id left join public.social_chat_state s on s.user_id = p_user and s.other = l.other),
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
      where m.recipient = p_user and m.deleted_at is null and public.social_message_live(m) and m.created_at > greatest(coalesce(s.read_at, 'epoch'), coalesce(s.cleared_at, 'epoch')) and not public.social_blocked(p_user, m.sender))
      + (select count(*) from public.social_group_members g where g.user_id = p_user and exists (select 1 from public.social_messages u where u.group_id = g.group_id and u.sender <> p_user and u.deleted_at is null and u.event is null
        and u.created_at > greatest(g.read_at, g.cleared_at) and not public.social_blocked(p_user, u.sender))));
$$;

create or replace function public.social_react(p_user uuid, p_message uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages := public.social_message_for(p_user, p_message);
begin
  if p_kind is null then delete from public.social_message_reactions where message_id = p_message and user_id = p_user;
  else insert into public.social_message_reactions (message_id, user_id, kind) values (p_message, p_user, p_kind) on conflict (message_id, user_id) do update set kind = excluded.kind; end if;
  perform public.social_message_signal(p_user, v_row);
end $$;

create or replace function public.social_delete_message(p_user uuid, p_message uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages;
begin
  select * into v_row from public.social_messages where id = p_message and sender = p_user and deleted_at is null and event is null for update;
  if v_row.id is null then raise exception 'MESSAGE_NOT_FOUND'; end if;
  update public.social_messages set deleted_at = now(), body = '', photo = null, photos = null, voice = null, ref = null, once = false where id = p_message;
  delete from public.social_message_reactions where message_id = p_message;
  delete from public.social_notices where kind = 'message' and entity = p_message;
  perform public.social_message_signal(p_user, v_row);
  return public.social_message_files(v_row);
end $$;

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
  if p_clear then delete from public.social_notices where user_id = p_user and actor = p_other and kind = 'message' and group_id is null; end if;
end $$;

-- A quién hay que avisarle por push de lo que se mandó.
create or replace function public.social_chat_people(p_user uuid, p_other uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select case when public.social_in_group(p_user, p_other) then (select coalesce(array_agg(user_id), '{}') from public.social_group_members where group_id = p_other and user_id <> p_user) else array[p_other] end;
$$;

create or replace function public.social_report(p_user uuid, p_type text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_text text;
begin
  perform public.social_require_profile(p_user);
  if p_type = 'post' then select author, body into v_author, v_text from public.social_posts where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'comment' then select c.author, c.body into v_author, v_text from public.social_comments c join public.social_posts p on p.id = c.post_id where c.id = p_id and public.social_can_see(p_user, p.author, p.audience);
  elsif p_type = 'story' then select author, body into v_author, v_text from public.social_stories where id = p_id and public.social_can_see(p_user, author, audience);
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
    update public.social_stories set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    if p_type = 'person' then update public.social_meet set hidden_at = coalesce(hidden_at, now()) where user_id = p_id; end if;
  end if;
end $$;

create or replace function public.social_unused_files(p_user uuid, p_files text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(file), '{}') from unnest(p_files) file
  where file like p_user::text || '/%'
    and not exists (select 1 from public.social_profiles where user_id = p_user and avatar_path = file)
    and not exists (select 1 from public.social_posts where author = p_user and (file = any(photos) or file = video))
    and not exists (select 1 from public.social_messages m where sender = p_user and public.social_message_live(m) and file = any(public.social_message_files(m)))
    and not exists (select 1 from public.social_groups where photo = file)
    and not exists (select 1 from public.coach_messages where user_id = p_user and metadata->'voice'->>'clip' = file)
    and not exists (select 1 from public.social_stories where author = p_user and file = any(public.social_story_files(photo, media)));
$$;

-- ---------- Reels ----------

create or replace function public.social_post_json(p_user uuid, p_post uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'author', public.social_person(p.author), 'body', p.body, 'photos', to_jsonb(p.photos), 'card', p.card, 'audience', p.audience, 'createdAt', p.created_at,
    'ratio', p.ratio, 'edited', p.edited_at is not null,
    'likes', (select count(*) from public.social_post_likes l where l.post_id = p.id),
    'liked', exists (select 1 from public.social_post_likes l where l.post_id = p.id and l.user_id = p_user),
    'saved', exists (select 1 from public.social_saves s where s.post_id = p.id and s.user_id = p_user),
    'comments', (select count(*) from public.social_visible_comments(p_user, p.id)))
    || case when p.music is not null then jsonb_strip_nulls(jsonb_build_object('music', public.social_music_json(p.music))) else '{}'::jsonb end
    || case when p.video is not null then jsonb_build_object('video', p.video, 'videoSeconds', p.video_seconds, 'views', (select count(*) from public.social_reel_views v where v.post_id = p.id)) else '{}'::jsonb end
  from public.social_posts p where p.id = p_post;
$$;

-- Primero lo nuevo de quien sigues; después lo que más gusta de cuentas abiertas. Lo ya visto va al final.
-- «Todos»: quien lo elige deja que cualquier persona de VITAMATE lo descubra, aunque su perfil sea privado.
alter table public.social_posts drop constraint if exists social_posts_audience_check;
alter table public.social_posts add constraint social_posts_audience_check check (audience in ('everyone', 'followers', 'friends', 'close'));

create or replace function public.social_can_see(p_viewer uuid, p_author uuid, p_audience text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_viewer = p_author or (not public.social_blocked(p_viewer, p_author) and case
    when p_audience = 'everyone' then true
    when p_audience = 'close' then public.social_are_friends(p_viewer, p_author) and exists (select 1 from public.social_close_friends where owner = p_author and person = p_viewer)
    else public.social_are_friends(p_viewer, p_author)
      or (p_audience = 'followers' and (
        exists (select 1 from public.social_profiles where user_id = p_author and is_open)
        or exists (select 1 from public.social_follows where follower = p_viewer and followee = p_author))) end);
$$;

create or replace function public.social_reels(p_user uuid, p_skip uuid[], p_first uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with followed as (select followee from public.social_follows where follower = p_user),
  recent as (
    select p.id, p.author, p.created_at, p.author in (select followee from followed) as known from public.social_posts p
    where p.video is not null and p.hidden_at is null and not p.id = any(coalesce(p_skip, '{}')) and p.id is distinct from p_first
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

create or replace function public.social_reel_seen(p_user uuid, p_post uuid, p_seconds real) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.social_visible_post(p_user, p_post) = p_user then return; end if;
  insert into public.social_reel_views (post_id, viewer, seconds) values (p_post, p_user, least(p_seconds, 600))
  on conflict (post_id, viewer) do update set seconds = greatest(social_reel_views.seconds, excluded.seconds), seen_at = now();
end $$;

-- «No me interesa»: esa publicación o esa persona ya no se sugiere.
create or replace function public.social_hide(p_user uuid, p_content uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  if exists (select 1 from public.social_posts where id = p_content) then
    insert into public.social_reel_views (post_id, viewer, skipped) values (p_content, p_user, true) on conflict (post_id, viewer) do update set skipped = true;
  else
    insert into public.social_hidden (user_id, content_id) values (p_user, p_content) on conflict do nothing;
  end if;
end $$;

-- ---------- Conocer gente ----------

create or replace function public.social_age(p_birthday date) returns integer
language sql stable set search_path = public as $$ select extract(year from age(current_date, p_birthday))::integer; $$;

create or replace function public.social_meet_me(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('active', active, 'birthday', birthday, 'showAge', show_age, 'about', about, 'interests', to_jsonb(interests), 'goals', to_jsonb(goals), 'looking', to_jsonb(looking), 'zone', zone_lat is not null)
  from public.social_meet where user_id = p_user;
$$;

-- La fecha de nacimiento sólo se dice una vez: así nadie la mueve para aparecer con otra edad.
create or replace function public.social_meet_save(p_user uuid, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_birthday date := coalesce((select birthday from public.social_meet where user_id = p_user), (p_changes->>'birthday')::date);
  v_old public.social_meet; v_lat numeric := round((p_changes->'zone'->>'lat')::numeric, 1); v_lng numeric := round((p_changes->'zone'->>'lng')::numeric, 1); v_moves integer;
begin
  perform public.social_require_profile(p_user);
  if v_birthday is null or v_birthday < current_date - interval '110 years' or v_birthday > current_date then raise exception 'MEET_ADULTS'; end if;
  if public.social_age(v_birthday) < 18 then
    -- La fecha queda dicha: volver con otra no abre la puerta. Se devuelve vacío para que esto sí se guarde.
    insert into public.social_meet (user_id, birthday, active) values (p_user, v_birthday, false) on conflict do nothing;
    return null;
  end if;
  select * into v_old from public.social_meet where user_id = p_user for update;
  v_moves := case when v_old.zone_day = current_date then v_old.zone_moves else 0 end;
  if v_lat is not null and (v_lat, v_lng) is distinct from (v_old.zone_lat, v_old.zone_lng) then
    v_moves := v_moves + 1;
    if v_moves > 3 then raise exception 'MEET_ZONE'; end if;
  end if;
  insert into public.social_meet (user_id, birthday, active, show_age, about, interests, goals, looking, zone_day, zone_moves, zone_lat, zone_lng)
  values (p_user, v_birthday, (p_changes->>'active')::boolean, (p_changes->>'showAge')::boolean, p_changes->>'about',
    array(select jsonb_array_elements_text(p_changes->'interests')), array(select jsonb_array_elements_text(p_changes->'goals')), array(select jsonb_array_elements_text(p_changes->'looking')),
    current_date, v_moves, v_lat, v_lng)
  on conflict (user_id) do update set active = excluded.active, show_age = excluded.show_age, about = excluded.about, interests = excluded.interests, goals = excluded.goals, looking = excluded.looking, zone_day = excluded.zone_day, zone_moves = excluded.zone_moves,
    -- Sin `zone` se conserva la que había; con null se borra.
    zone_lat = case when p_changes ? 'zone' then excluded.zone_lat else social_meet.zone_lat end, zone_lng = case when p_changes ? 'zone' then excluded.zone_lng else social_meet.zone_lng end, updated_at = now();
  return public.social_meet_me(p_user);
end $$;

-- Sólo ve a los demás quien también se deja ver. La cercanía va en tramos, nunca en kilómetros.
create or replace function public.social_meet_people(p_user uuid, p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_me public.social_meet;
begin
  select * into v_me from public.social_meet where user_id = p_user and active;
  if v_me.user_id is null then raise exception 'MEET_OFF'; end if;
  return (
    with others as (
      select m.*, public.social_age(m.birthday) as age,
        array(select unnest(m.interests) intersect select unnest(v_me.interests)) as same_interests,
        array(select unnest(m.goals) intersect select unnest(v_me.goals)) as same_goals,
        case when m.zone_lat is null or v_me.zone_lat is null then null else
          111 * sqrt(power((m.zone_lat - v_me.zone_lat)::float, 2) + power((m.zone_lng - v_me.zone_lng)::float * cos(radians(v_me.zone_lat::float)), 2)) end as km
      from public.social_meet m
      where m.active and m.hidden_at is null and m.user_id <> p_user and public.social_age(m.birthday) >= 18 and not public.social_blocked(p_user, m.user_id)
        and public.social_relation(p_user, m.user_id) = 'none'
        and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = m.user_id)),
    chosen as (
      select *, cardinality(same_interests) * 2 + cardinality(same_goals) * 2 + case when km < 15 then 4 when km < 50 then 2 else 0 end
        - least(abs(age - public.social_age(v_me.birthday)), 30) * .1 - extract(epoch from now() - updated_at) / 86400 * .02 as score
      from others where (p_filters->>'from' is null or (show_age and age >= (p_filters->>'from')::int)) and (p_filters->>'to' is null or (show_age and age <= (p_filters->>'to')::int))
        and (not coalesce((p_filters->>'near')::boolean, false) or km < 50)
        and (p_filters->>'interest' is null or p_filters->>'interest' = any(interests))
      order by score desc, user_id limit 40)
    select coalesce(jsonb_agg(public.social_result(p_user, user_id) || jsonb_build_object('age', case when show_age then age end, 'about', about, 'interests', to_jsonb(interests), 'goals', to_jsonb(goals), 'looking', to_jsonb(looking),
      'shared', to_jsonb(same_interests || same_goals), 'near', case when km < 15 then 'zone' when km < 50 then 'region' end) order by score desc, user_id), '[]'::jsonb) from chosen);
end $$;

-- ---------- Permisos ----------

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'social\_%' and proname <> 'social_can_join' loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
