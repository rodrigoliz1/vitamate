-- Chats cifrados de extremo a extremo y revisión hecha por personas.
-- El servidor guarda sobres cerrados: nunca recibe la llave que los abre.
-- Se puede correr más de una vez.

-- ---------- Llaves ----------

-- Sólo la parte pública. La privada vive en el teléfono; «backup» es una copia cerrada
-- con un código de recuperación que tampoco llega aquí.
create table if not exists public.social_keys (
  user_id uuid not null references public.social_profiles (user_id) on delete cascade,
  id text not null check (id ~ '^[0-9a-f]{32}$'),
  public text not null check (char_length(public) between 80 and 100),
  backup jsonb,
  created_at timestamptz not null default now(),
  retired_at timestamptz,
  primary key (user_id, id)
);
create unique index if not exists social_keys_active_idx on public.social_keys (user_id) where retired_at is null;

create or replace function public.social_my_key(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'public', public, 'backup', backup) from public.social_keys where user_id = p_user and retired_at is null;
$$;

create or replace function public.social_set_key(p_user uuid, p_id text, p_public text, p_backup jsonb, p_replace boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_now public.social_keys;
begin
  perform public.social_require_profile(p_user);
  perform pg_advisory_xact_lock(hashtextextended('social-key:' || p_user::text, 0));
  select * into v_now from public.social_keys where user_id = p_user and retired_at is null;
  if v_now.id = p_id then
    if v_now.public <> p_public then raise exception 'KEY_EXISTS'; end if;
    update public.social_keys set backup = p_backup where user_id = p_user and id = p_id;
    return public.social_my_key(p_user);
  end if;
  -- Otro teléfono ya creó la llave: no se cambia sin que la persona lo pida.
  if v_now.id is not null and not p_replace then raise exception 'KEY_EXISTS'; end if;
  if exists (select 1 from public.social_keys where user_id = p_user and id = p_id) then raise exception 'KEY_EXISTS'; end if;
  update public.social_keys set retired_at = now(), backup = null where user_id = p_user and retired_at is null;
  insert into public.social_keys (user_id, id, public, backup) values (p_user, p_id, p_public, p_backup);
  return public.social_my_key(p_user);
end $$;

/* Llaves públicas de quienes están en un chat, la propia incluida. */
create or replace function public.social_chat_keys(p_user uuid, p_other uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_people uuid[];
begin
  if public.social_in_group(p_user, p_other) then select array_agg(user_id) into v_people from public.social_group_members where group_id = p_other;
  elsif public.social_are_friends(p_user, p_other) then v_people := array[p_user, p_other];
  else raise exception 'CHAT_CLOSED'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user', user_id, 'id', id, 'public', public) order by user_id) from public.social_keys where user_id = any(v_people) and retired_at is null), '[]'::jsonb);
end $$;

-- ---------- Mensajes cerrados ----------

alter table public.social_messages add column if not exists sealed jsonb;
alter table public.social_messages add column if not exists files text[];
alter table public.social_messages drop constraint if exists social_messages_content_check;
alter table public.social_messages add constraint social_messages_content_check
  check (deleted_at is not null or opened_at is not null or body <> '' or photo is not null or ref is not null or voice is not null or event is not null or sealed is not null);

create or replace function public.social_message_files(p_message public.social_messages) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(distinct file), '{}') from unnest(coalesce(p_message.photos, '{}') || coalesce(p_message.files, '{}') || p_message.photo || (p_message.voice->>'clip') || (p_message.film->>'video')) file where file is not null;
$$;

/* El sobre debe venir de la llave vigente de quien manda y poder abrirse por todas las personas del chat. */
create or replace function public.social_check_sealed(p_user uuid, p_other uuid, p_sealed jsonb, p_everyone boolean default false) returns void
language plpgsql stable security definer set search_path = public as $$
declare v_people uuid[]; v_group boolean := public.social_in_group(p_user, p_other); v_keys text[]; v_sent text[];
begin
  if jsonb_typeof(p_sealed) is distinct from 'object' or jsonb_typeof(p_sealed->'w') is distinct from 'object' or length(p_sealed::text) > 60000 then raise exception 'SEAL_REQUIRED'; end if;
  if v_group then select array_agg(user_id) into v_people from public.social_group_members where group_id = p_other; else v_people := array[p_user, p_other]; end if;
  select array_agg(id order by id) into v_keys from public.social_keys where user_id = any(v_people) and retired_at is null;
  if (not v_group or p_everyone) and exists (select 1 from unnest(v_people) person where person <> p_user and not exists (select 1 from public.social_keys where user_id = person and retired_at is null)) then raise exception 'PEER_NO_KEY'; end if;
  select array_agg(key order by key) into v_sent from jsonb_object_keys(p_sealed->'w') key;
  if v_sent is distinct from v_keys or not exists (select 1 from public.social_keys where user_id = p_user and id = p_sealed->>'s' and retired_at is null) then raise exception 'KEYS_CHANGED'; end if;
end $$;

/* Cada quien recibe sólo sus copias de la llave del mensaje, y la llave pública de quien lo mandó. */
create or replace function public.social_sealed_json(p_user uuid, p_message public.social_messages) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p_message.sealed is null or p_message.deleted_at is not null then '{}'::jsonb else jsonb_build_object(
    'sealed', (p_message.sealed - 'w') || jsonb_build_object(
      'p', (select public from public.social_keys where user_id = p_message.sender and id = p_message.sealed->>'s'),
      'w', coalesce((select jsonb_object_agg(k.id, p_message.sealed->'w'->k.id) from public.social_keys k where k.user_id = p_user and p_message.sealed->'w' ? k.id), '{}'::jsonb)),
    'files', case when p_message.once then '[]'::jsonb else to_jsonb(coalesce(p_message.files, '{}')) end) end;
$$;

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
  v_sealed jsonb := nullif(p_message->'sealed', 'null'::jsonb); v_files text[] := array(select jsonb_array_elements_text(coalesce(nullif(p_message->'files', 'null'::jsonb), '[]'::jsonb)));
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
  -- Nada escrito llega legible. Compartir una publicación sin texto no lleva sobre.
  if coalesce(p_message->>'body', '') <> '' or p_message->>'photo' is not null or (v_sealed is null and (v_ref is null or cardinality(v_files) > 0)) then raise exception 'SEAL_REQUIRED'; end if;
  if v_sealed is not null then perform public.social_check_sealed(p_user, p_other, v_sealed); end if;
  -- Cada mensaje dice en cuál de los dos espacios se escribió.
  v_temporary := not v_group and coalesce((p_message->>'temporary')::boolean, false);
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
  else perform public.social_notify(p_other, p_user, 'message', v_row.id, v_extra); end if;
  return public.social_message_json(p_user, v_row);
end $$;

drop function if exists public.social_edit_message(uuid, uuid, text);
create or replace function public.social_edit_message(p_user uuid, p_message uuid, p_sealed jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages := public.social_message_for(p_user, p_message);
begin
  perform public.social_require_profile(p_user);
  if v_row.sender <> p_user or v_row.once or (v_row.sealed is null and v_row.body = '') then raise exception 'MESSAGE_NOT_FOUND'; end if;
  if v_row.created_at < now() - interval '15 minutes' then raise exception 'EDIT_CLOSED'; end if;
  perform public.social_check_sealed(p_user, coalesce(v_row.group_id, v_row.recipient), p_sealed);
  update public.social_messages set sealed = p_sealed, body = '', edited_at = now() where id = p_message returning * into v_row;
  perform public.social_message_signal(p_user, v_row);
  return public.social_message_json(p_user, v_row);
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
  update public.social_messages set deleted_at = now(), body = '', photo = null, photos = null, files = null, sealed = null, voice = null, film = null, ref = null, once = false where id = p_message;
  delete from public.social_message_reactions where message_id = p_message;
  delete from public.social_notices where kind = 'message' and entity = p_message;
  perform public.social_message_signal(p_user, v_row);
  return public.social_message_files(v_row);
end $$;

-- Lo que se escribió antes del cifrado: el teléfono de su autor lo cierra y aquí se borra lo legible.
create or replace function public.social_plain_messages(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.social_message_json(p_user, m) || jsonb_build_object('chat', coalesce(m.group_id, m.recipient)) order by m.created_at desc), '[]'::jsonb) from (
    select x.* from public.social_messages x where x.sender = p_user and x.sealed is null and x.deleted_at is null and x.event is null and not x.once and not x.temporary and (x.body <> '' or x.photo is not null or x.voice is not null)
      and case when x.group_id is not null then public.social_in_group(p_user, x.group_id)
          and not exists (select 1 from public.social_group_members g where g.group_id = x.group_id and not exists (select 1 from public.social_keys k where k.user_id = g.user_id and k.retired_at is null))
        else exists (select 1 from public.social_keys k where k.user_id = x.recipient and k.retired_at is null) end
    order by x.created_at desc limit 30) m;
$$;

create or replace function public.social_seal_message(p_user uuid, p_message uuid, p_sealed jsonb, p_files text[]) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages;
begin
  select * into v_row from public.social_messages where id = p_message and sender = p_user and sealed is null and deleted_at is null and event is null and not once and not temporary for update;
  if v_row.id is null then raise exception 'MESSAGE_NOT_FOUND'; end if;
  perform public.social_check_sealed(p_user, coalesce(v_row.group_id, v_row.recipient), p_sealed, true);
  update public.social_messages set sealed = p_sealed, files = case when cardinality(p_files) > 0 then p_files end, body = '', photo = null, photos = null, voice = null, film = null where id = p_message;
  return public.social_message_files(v_row);
end $$;

-- Los avisos guardaban el principio del mensaje.
update public.social_notices set extra = '#private' where kind = 'message' and extra is not null and extra not like '#%';

do $$ begin
  if to_regclass('storage.buckets') is not null then
    update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime', 'audio/mp4', 'audio/wav', 'application/octet-stream'] where id = 'social-media';
  end if;
end $$;

-- ---------- Revisión hecha por personas ----------

create table if not exists public.social_staff (
  user_id uuid primary key references public.social_profiles (user_id) on delete cascade,
  owner boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.social_suspensions (
  user_id uuid primary key references public.social_profiles (user_id) on delete cascade,
  until timestamptz,
  note text not null default '',
  created_at timestamptz not null default now()
);
-- Todo lo que hace quien modera queda anotado.
create table if not exists public.social_staff_log (
  id bigint generated always as identity primary key,
  staff uuid references auth.users (id) on delete set null,
  action text not null,
  content_type text,
  content_id uuid,
  person uuid references auth.users (id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now()
);
alter table public.social_reports add column if not exists evidence jsonb;
alter table public.social_reports add column if not exists outcome text check (outcome in ('kept', 'removed'));
alter table public.social_reports add column if not exists closed_at timestamptz;
create index if not exists social_reports_open_idx on public.social_reports (created_at) where closed_at is null;

create or replace function public.social_is_staff(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$ select exists (select 1 from public.social_staff where user_id = p_user); $$;

create or replace function public.social_staff_me(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('staff', true, 'owner', owner, 'open', (select count(distinct coalesce(content_id, reported)) from public.social_reports where closed_at is null)) from public.social_staff where user_id = p_user;
$$;

-- Una cuenta suspendida puede leer, exportar y borrar lo suyo, pero no publicar ni escribir.
create or replace function public.social_require_profile(p_user uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.social_profiles where user_id = p_user) then raise exception 'USERNAME_REQUIRED'; end if;
  if exists (select 1 from public.social_suspensions where user_id = p_user and (until is null or until > now())) then raise exception 'SUSPENDED'; end if;
end $$;

create or replace function public.social_edit_post(p_user uuid, p_post uuid, p_body text, p_audience text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  update public.social_posts set body = p_body, audience = p_audience, edited_at = case when body is distinct from p_body then now() else edited_at end
  where id = p_post and author = p_user and audience <> 'archived' and (p_body <> '' or cardinality(photos) > 0 or card is not null);
  if not found then raise exception 'POST_NOT_FOUND'; end if;
  return public.social_post_json(p_user, p_post);
end $$;

drop function if exists public.social_report(uuid, text, uuid, text);
create or replace function public.social_report(p_user uuid, p_type text, p_id uuid, p_reason text, p_evidence jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_text text; v_evidence jsonb;
begin
  if not exists (select 1 from public.social_profiles where user_id = p_user) then raise exception 'USERNAME_REQUIRED'; end if;
  if p_type = 'post' then select author, body into v_author, v_text from public.social_posts where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'comment' then select c.author, c.body into v_author, v_text from public.social_comments c join public.social_posts p on p.id = c.post_id where c.id = p_id and public.social_can_see(p_user, p.author, p.audience);
  elsif p_type = 'story' then select author, body into v_author, v_text from public.social_stories where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'moment' then select author, body into v_author, v_text from public.social_moments where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'message' then
    -- Sólo se conoce lo que quien reporta decidió mandar de ese mensaje.
    select sender, body into v_author, v_text from public.social_messages m where id = p_id and event is null and (recipient = p_user or exists (select 1 from public.social_group_members g where g.group_id = m.group_id and g.user_id = p_user and m.created_at >= g.joined_at));
    v_evidence := p_evidence; v_text := coalesce(nullif(p_evidence->>'text', ''), v_text);
  elsif p_type = 'person' then select user_id, about into v_author, v_text from public.social_meet where user_id = p_id and active and hidden_at is null;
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
    if p_type = 'person' then update public.social_meet set hidden_at = coalesce(hidden_at, now()) where user_id = p_id; end if;
  end if;
end $$;

/* Lo publicado que se está revisando. Un mensaje nunca aparece aquí: sólo la copia que mandó quien lo reportó. */
create or replace function public.social_staff_content(p_type text, p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case p_type
    when 'post' then (select jsonb_build_object('body', body, 'photos', to_jsonb(photos), 'video', video, 'hidden', hidden_at is not null) from public.social_posts where id = p_id)
    when 'comment' then (select jsonb_build_object('body', body, 'hidden', hidden_at is not null) from public.social_comments where id = p_id)
    when 'story' then (select jsonb_build_object('body', body, 'photos', to_jsonb(array_remove(array[photo, media->>'overlay'], null)), 'video', media->>'video', 'hidden', hidden_at is not null) from public.social_stories where id = p_id)
    when 'moment' then (select jsonb_build_object('body', body, 'photos', to_jsonb(array_remove(array[photo, front], null)), 'hidden', hidden_at is not null) from public.social_moments where id = p_id)
    when 'person' then (select jsonb_build_object('body', about, 'hidden', hidden_at is not null) from public.social_meet where user_id = p_id)
    when 'product' then (select jsonb_build_object('body', title || E'\n' || body, 'photos', to_jsonb(photos), 'hidden', hidden_at is not null) from public.shop_products where id = p_id and deleted_at is null)
    when 'question' then (select jsonb_build_object('body', body, 'hidden', hidden_at is not null) from public.shop_questions where id = p_id)
    when 'ad' then (select jsonb_build_object('body', headline || E'\n' || body, 'hidden', hidden_at is not null) from public.ad_campaigns where id = p_id and deleted_at is null) end;
$$;

create or replace function public.social_staff_reports(p_user uuid, p_closed boolean, p_before timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.social_is_staff(p_user) then raise exception 'STAFF_ONLY'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('type', coalesce(g.content_type, 'username'), 'id', g.key, 'count', g.count, 'at', g.at, 'outcome', g.outcome, 'reasons', g.reasons, 'excerpt', g.excerpt, 'evidence', g.evidence,
      'person', public.social_person(g.reported), 'username', g.username, 'content', public.social_staff_content(g.content_type, g.key),
      'suspended', exists (select 1 from public.social_suspensions s where s.user_id = g.reported and (s.until is null or s.until > now())),
      'before', (select count(distinct content_id) from public.social_reports r where r.reported = g.reported and r.outcome = 'removed')) order by g.at desc)
    from (select r.content_type, coalesce(r.content_id, r.reported) as key, count(distinct r.reporter) as count, max(coalesce(r.closed_at, r.created_at)) as at, max(r.outcome) as outcome, jsonb_agg(distinct r.reason) as reasons,
        (array_agg(r.excerpt order by r.created_at) filter (where r.excerpt <> ''))[1] as excerpt, coalesce(jsonb_agg(r.evidence) filter (where r.evidence is not null), '[]'::jsonb) as evidence, (array_agg(r.reported))[1] as reported, max(r.reported_username) as username
      from public.social_reports r where (r.closed_at is not null) = p_closed and coalesce(r.content_id, r.reported) is not null
      group by r.content_type, coalesce(r.content_id, r.reported) having p_before is null or max(coalesce(r.closed_at, r.created_at)) < p_before order by 4 desc limit 30) g), '[]'::jsonb);
end $$;

/* Sólo lo que su autor dejó a la vista de cualquiera. */
create or replace function public.social_staff_recent(p_user uuid, p_before timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.social_is_staff(p_user) then raise exception 'STAFF_ONLY'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('type', 'post', 'id', p.id, 'count', 0, 'at', p.created_at, 'reasons', '[]'::jsonb, 'evidence', '[]'::jsonb, 'person', public.social_person(p.author), 'username', '',
      'content', public.social_staff_content('post', p.id), 'suspended', exists (select 1 from public.social_suspensions s where s.user_id = p.author and (s.until is null or s.until > now()))) order by p.created_at desc)
    from (select x.id, x.author, x.created_at from public.social_posts x join public.social_profiles a on a.user_id = x.author where x.audience = 'everyone' and not a.official and (p_before is null or x.created_at < p_before) order by x.created_at desc limit 30) p), '[]'::jsonb);
end $$;

create or replace function public.social_staff_close(p_user uuid, p_type text, p_id uuid, p_remove boolean) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_files text[] := '{}'; v_author uuid;
begin
  if not public.social_is_staff(p_user) then raise exception 'STAFF_ONLY'; end if;
  select reported into v_author from public.social_reports where coalesce(content_id, reported) = p_id limit 1;
  if p_remove then
    if p_type = 'post' then select author into v_author from public.social_posts where id = p_id; if found then v_files := public.social_delete_post(v_author, p_id); end if;
    elsif p_type = 'story' then select author into v_author from public.social_stories where id = p_id; if found then v_files := public.social_delete_story(v_author, p_id); end if;
    elsif p_type = 'moment' then select author into v_author from public.social_moments where id = p_id; if found then v_files := public.social_delete_moment(v_author, p_id); end if;
    elsif p_type = 'comment' then delete from public.social_comments where id = p_id;
    elsif p_type = 'message' then select sender into v_author from public.social_messages where id = p_id and deleted_at is null; if found then v_files := public.social_delete_message(v_author, p_id); end if;
    elsif p_type = 'person' then update public.social_meet set hidden_at = coalesce(hidden_at, now()) where user_id = p_id;
    elsif p_type = 'product' then update public.shop_products set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'question' then update public.shop_questions set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'ad' then update public.ad_campaigns set hidden_at = coalesce(hidden_at, now()) where id = p_id; end if;
  else
    update public.social_posts set hidden_at = null where id = p_id; update public.social_comments set hidden_at = null where id = p_id;
    update public.social_stories set hidden_at = null where id = p_id; update public.social_moments set hidden_at = null where id = p_id;
    update public.shop_products set hidden_at = null where id = p_id; update public.shop_questions set hidden_at = null where id = p_id; update public.ad_campaigns set hidden_at = null where id = p_id;
    if p_type = 'person' then update public.social_meet set hidden_at = null where user_id = p_id; end if;
  end if;
  -- Las copias de un chat se borran en cuanto se decide.
  select v_files || coalesce(array_agg(file), '{}') into v_files from public.social_reports r, jsonb_array_elements_text(coalesce(r.evidence->'photos', '[]'::jsonb)) file where coalesce(r.content_id, r.reported) = p_id;
  update public.social_reports set closed_at = now(), outcome = case when p_remove then 'removed' else 'kept' end, evidence = null, excerpt = case when content_type = 'message' then null else excerpt end where coalesce(content_id, reported) = p_id and closed_at is null;
  insert into public.social_staff_log (staff, action, content_type, content_id, person) values (p_user, case when p_remove then 'remove' else 'keep' end, p_type, p_id, v_author);
  return v_files;
end $$;

/* Días nulos: hasta nuevo aviso. Cero: se levanta. */
create or replace function public.social_staff_suspend(p_user uuid, p_person uuid, p_days integer, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.social_is_staff(p_user) then raise exception 'STAFF_ONLY'; end if;
  if public.social_is_staff(p_person) or not exists (select 1 from public.social_profiles where user_id = p_person and not official) then raise exception 'STAFF_TARGET'; end if;
  if p_days = 0 then delete from public.social_suspensions where user_id = p_person;
  else insert into public.social_suspensions (user_id, until, note) values (p_person, now() + make_interval(days => p_days), p_note) on conflict (user_id) do update set until = excluded.until, note = excluded.note, created_at = now(); end if;
  insert into public.social_staff_log (staff, action, person, note) values (p_user, case when p_days = 0 then 'lift' else 'suspend' end, p_person, coalesce(p_days::text || ' · ', '') || p_note);
end $$;

create or replace function public.social_staff_list(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.social_is_staff(p_user) then raise exception 'STAFF_ONLY'; end if;
  return (select jsonb_agg(public.social_person(user_id) || jsonb_build_object('owner', owner) order by owner desc, created_at) from public.social_staff);
end $$;

create or replace function public.social_staff_set(p_user uuid, p_username text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_person uuid;
begin
  if not exists (select 1 from public.social_staff where user_id = p_user and owner) then raise exception 'STAFF_ONLY'; end if;
  select user_id into v_person from public.social_profiles where username = lower(p_username) and not official;
  if v_person is null then raise exception 'FRIEND_NOT_FOUND'; end if;
  if p_on then insert into public.social_staff (user_id) values (v_person) on conflict do nothing;
  else delete from public.social_staff where user_id = v_person and not owner; end if;
  insert into public.social_staff_log (staff, action, person) values (p_user, case when p_on then 'add-staff' else 'remove-staff' end, v_person);
end $$;

-- Las copias de un reporte abierto no se barren como archivos sin usar.
create or replace function public.social_unused_files(p_user uuid, p_files text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(file), '{}') from unnest(p_files) file
  where file like p_user::text || '/%'
    and not exists (select 1 from public.social_profiles where user_id = p_user and avatar_path = file)
    and not exists (select 1 from public.social_posts where author = p_user and (file = any(photos) or file = video))
    and not exists (select 1 from public.social_moments where author = p_user and file in (photo, front))
    and not exists (select 1 from public.social_messages m where sender = p_user and public.social_message_live(m) and file = any(public.social_message_files(m)))
    and not exists (select 1 from public.shop_stores where user_id = p_user and photo = file)
    and not exists (select 1 from public.shop_products where seller = p_user and deleted_at is null and file = any(photos))
    and not public.shop_file_used(file)
    and not exists (select 1 from public.social_groups where photo = file)
    and not exists (select 1 from public.social_reports where reporter = p_user and closed_at is null and evidence->'photos' ? file)
    and not exists (select 1 from public.coach_messages where user_id = p_user and metadata->'voice'->>'clip' = file)
    and not exists (select 1 from public.social_stories where author = p_user and file = any(public.social_story_files(photo, media)));
$$;

-- ---------- Permisos ----------

do $$
declare v_table text; v_function regprocedure;
begin
  foreach v_table in array array['social_keys', 'social_staff', 'social_suspensions', 'social_staff_log'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from anon, authenticated', v_table);
    execute format('grant select, insert, update, delete on public.%I to service_role', v_table);
  end loop;
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in ('social_my_key', 'social_set_key', 'social_chat_keys', 'social_message_files', 'social_check_sealed', 'social_sealed_json', 'social_message_json', 'social_send_message', 'social_edit_message', 'social_delete_message', 'social_plain_messages', 'social_seal_message', 'social_is_staff', 'social_staff_me', 'social_require_profile', 'social_edit_post', 'social_report', 'social_staff_content', 'social_staff_reports', 'social_staff_recent', 'social_staff_close', 'social_staff_suspend', 'social_staff_list', 'social_staff_set', 'social_unused_files') loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
