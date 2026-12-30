-- Ejercicio con amigos, registros privados con consentimiento, fotos de progreso y publicaciones en historias.

-- ---------- Ejercicio con amigos ----------

create table if not exists public.social_workouts (
  id uuid primary key,
  creator uuid not null references public.social_profiles(user_id) on delete cascade,
  sport text not null check (sport ~ '^[a-z_]{2,30}$'),
  minutes integer not null check (minutes between 1 and 1440),
  happened_at timestamptz not null,
  -- En equipo todos comparten resultado; de rivales, gana uno.
  together boolean not null default true,
  score text not null default '' check (char_length(score) <= 60),
  created_at timestamptz not null default now()
);
create table if not exists public.social_workout_members (
  workout_id uuid not null references public.social_workouts(id) on delete cascade,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'accepted', 'declined')),
  outcome text check (outcome in ('won', 'lost', 'draw')),
  primary key (workout_id, user_id)
);
create index if not exists social_workout_members_user on public.social_workout_members (user_id);
create index if not exists social_workouts_creator on public.social_workouts (creator);

-- ---------- Privado entre dos personas ----------

create table if not exists public.social_couples (
  a uuid not null references public.social_profiles(user_id) on delete cascade,
  b uuid not null references public.social_profiles(user_id) on delete cascade,
  requester uuid not null references public.social_profiles(user_id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active', 'declined')),
  message_id uuid,
  updated_at timestamptz not null default now(),
  primary key (a, b), check (a < b), check (requester in (a, b))
);
create index if not exists social_couples_b on public.social_couples (b);
-- Lo que se comparte es sólo cuándo, cuánto y con qué intensidad. Se borra de aquí en cuanto cada quien lo tiene en su calendario.
create table if not exists public.social_private_entries (
  id uuid primary key,
  creator uuid not null references public.social_profiles(user_id) on delete cascade,
  partner uuid not null references public.social_profiles(user_id) on delete cascade,
  happened_at timestamptz,
  minutes integer check (minutes between 1 and 600),
  intensity smallint check (intensity between 1 and 3),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  check (creator <> partner)
);
create index if not exists social_private_entries_partner on public.social_private_entries (partner);
create index if not exists social_private_entries_creator on public.social_private_entries (creator);
-- Quien no quiere recibir estas solicitudes de alguien, sin tener que bloquear a la persona.
create table if not exists public.social_private_mutes (
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  other uuid not null references public.social_profiles(user_id) on delete cascade,
  primary key (user_id, other)
);
create index if not exists social_private_mutes_other on public.social_private_mutes (other);
-- Cuándo pidió algo privado y cuándo le dijeron que no. Aparte de las solicitudes, para que retirarlas, silenciar o terminar la amistad no lo borre.
create table if not exists public.social_private_limits (
  sender uuid not null references public.social_profiles(user_id) on delete cascade,
  recipient uuid not null references public.social_profiles(user_id) on delete cascade,
  asked_at timestamptz,
  refused_at timestamptz,
  primary key (sender, recipient)
);
create index if not exists social_private_limits_recipient on public.social_private_limits (recipient);

-- ---------- Fotos de progreso ----------

create table if not exists public.progress_photos (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  pose text not null check (pose in ('front', 'side', 'back')),
  path text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists progress_photos_user on public.progress_photos (user_id, day desc);

do $$
declare v_table text;
begin
  foreach v_table in array array['social_workouts', 'social_workout_members', 'social_couples', 'social_private_entries', 'social_private_mutes', 'social_private_limits', 'progress_photos'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from public, anon, authenticated', v_table);
    execute format('grant all on public.%I to service_role', v_table);
  end loop;
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('progress-photos', 'progress-photos', false, 4000000, array['image/jpeg'])
    on conflict (id) do update set public = false, file_size_limit = 4000000, allowed_mime_types = array['image/jpeg'];
  end if;
end $$;

alter table public.social_notices drop constraint if exists social_notices_kind_check;
alter table public.social_notices add constraint social_notices_kind_check check (kind in ('request', 'accepted', 'follow', 'like', 'comment', 'reply', 'comment_like', 'mention', 'story_like', 'story_mention', 'story_answer', 'message', 'cheer', 'challenge', 'challenge_joined', 'workout_accepted'));

create or replace function public.social_quiet_group(p_kind text) returns text
language sql immutable set search_path = public as $$
  select case when p_kind = 'message' then 'messages'
    when p_kind in ('like', 'comment', 'reply', 'comment_like', 'mention', 'story_like', 'story_mention', 'story_answer') then 'posts'
    when p_kind in ('cheer', 'challenge', 'challenge_joined', 'workout_accepted') then 'challenges' else 'people' end;
$$;

-- Mensaje que lleva una tarjeta creada por el servidor.
create or replace function public.social_card_message(p_user uuid, p_other uuid, p_ref jsonb, p_extra text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into public.social_messages (id, sender, recipient, body, ref) values (v_id, p_user, p_other, '', p_ref);
  perform public.social_notify(p_other, p_user, 'message', v_id, p_extra);
  return v_id;
end $$;

-- ---------- Funciones: ejercicio ----------

create or replace function public.social_workout_json(p_user uuid, p_workout uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', w.id, 'creator', w.creator, 'sport', w.sport, 'minutes', w.minutes, 'at', w.happened_at, 'together', w.together, 'score', w.score, 'status', me.status, 'outcome', me.outcome,
    'people', coalesce((select jsonb_agg(public.social_person(m.user_id) || jsonb_build_object('status', m.status, 'outcome', m.outcome) order by m.user_id <> w.creator, m.user_id)
      from public.social_workout_members m where m.workout_id = w.id and m.user_id <> p_user and not public.social_blocked(p_user, m.user_id)), '[]'::jsonb))
  from public.social_workouts w join public.social_workout_members me on me.workout_id = w.id and me.user_id = p_user where w.id = p_workout;
$$;

create or replace function public.social_share_workout(p_user uuid, p_workout jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p_workout->>'id')::uuid; v_people uuid[]; v_person uuid; v_outcome text := p_workout->>'outcome'; v_together boolean := coalesce((p_workout->>'together')::boolean, true); v_known uuid;
begin
  perform public.social_require_profile(p_user);
  select creator into v_known from public.social_workouts where id = v_id;
  -- Reintentar sin conexión no lo manda dos veces.
  if v_known = p_user then return v_id; elsif v_known is not null then raise exception 'WORKOUT_NOT_FOUND'; end if;
  select array_agg(distinct x::uuid) into v_people from jsonb_array_elements_text(p_workout->'people') x where x::uuid <> p_user;
  if coalesce(cardinality(v_people), 0) not between 1 and 9 then raise exception 'WORKOUT_NOT_FOUND'; end if;
  foreach v_person in array v_people loop
    if not public.social_are_friends(p_user, v_person) then raise exception 'CHAT_CLOSED'; end if;
  end loop;
  insert into public.social_workouts (id, creator, sport, minutes, happened_at, together, score)
  values (v_id, p_user, p_workout->>'sport', (p_workout->>'minutes')::integer, (p_workout->>'at')::timestamptz, v_together, coalesce(p_workout->>'score', ''));
  insert into public.social_workout_members (workout_id, user_id, status, outcome) values (v_id, p_user, 'accepted', v_outcome);
  foreach v_person in array v_people loop
    insert into public.social_workout_members (workout_id, user_id, outcome) values (v_id, v_person,
      -- Contra una sola persona el resultado es el contrario; contra varias, cada quien pone el suyo.
      case when v_together or v_outcome = 'draw' then v_outcome when cardinality(v_people) = 1 then case v_outcome when 'won' then 'lost' when 'lost' then 'won' end end);
    perform public.social_card_message(p_user, v_person, jsonb_build_object('type', 'workout', 'id', v_id), '#workout');
  end loop;
  return v_id;
end $$;

create or replace function public.social_answer_workout(p_user uuid, p_workout uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_creator uuid; v_status text;
begin
  select w.creator, m.status into v_creator, v_status from public.social_workouts w join public.social_workout_members m on m.workout_id = w.id and m.user_id = p_user where w.id = p_workout for update of m;
  if v_creator is null or v_creator = p_user or public.social_blocked(p_user, v_creator) then raise exception 'WORKOUT_NOT_FOUND'; end if;
  if v_status = 'invited' then
    update public.social_workout_members set status = case when p_accept then 'accepted' else 'declined' end where workout_id = p_workout and user_id = p_user;
    if p_accept then perform public.social_notify(v_creator, p_user, 'workout_accepted', p_workout, (select sport from public.social_workouts where id = p_workout)); end if;
  end if;
  return public.social_workout_json(p_user, p_workout);
end $$;

-- ---------- Funciones: privado ----------

-- Mayoría de edad según el perfil; una fecha de menor registrada en Conocer gente también cuenta.
create or replace function public.social_adult(p_user uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_birth text; v_date date;
begin
  if exists (select 1 from public.social_meet where user_id = p_user and birthday is not null and public.social_age(birthday) < 18) then return false; end if;
  select profile_data->'appSnapshot'->'profile'->>'dateOfBirth' into v_birth from public.profiles where id = p_user;
  begin v_date := left(v_birth, 10)::date; exception when others then return false; end;
  return coalesce(public.social_age(v_date) between 18 and 120, false);
end $$;

-- El mismo error para todo lo que depende de la otra persona: no se revela su edad ni lo que decidió.
create or replace function public.social_private_check(p_user uuid, p_other uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  if not public.social_adult(p_user) then raise exception 'PRIVATE_ADULTS'; end if;
  if not public.social_are_friends(p_user, p_other) or public.social_blocked(p_user, p_other) or not public.social_adult(p_other)
    or exists (select 1 from public.social_private_mutes where user_id = p_other and other = p_user) then raise exception 'PRIVATE_UNAVAILABLE'; end if;
end $$;

create or replace function public.social_private_state(p_user uuid, p_other uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('adult', public.social_adult(p_user), 'muted', exists (select 1 from public.social_private_mutes where user_id = p_user and other = p_other),
    'couple', coalesce((select case when status = 'active' then 'active' when status = 'pending' then case when requester = p_user then 'sent' else 'received' end end from public.social_couples where a = least(p_user, p_other) and b = greatest(p_user, p_other)), 'none'));
$$;

create or replace function public.social_private_json(p_user uuid, p_message uuid, p_ref jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('type', 'private', 'kind', p_ref->>'kind') || case when p_ref->>'kind' = 'couple'
    then jsonb_build_object('id', p_message, 'status', coalesce((select case status when 'active' then 'accepted' else status end from public.social_couples where message_id = p_message), 'ended'))
    else coalesce((select jsonb_build_object('id', id, 'status', status) || case when status = 'pending' then jsonb_build_object('at', happened_at, 'minutes', minutes, 'intensity', intensity) else '{}'::jsonb end
      from public.social_private_entries where id = (p_ref->>'id')::uuid and p_user in (creator, partner)), jsonb_build_object('id', p_ref->>'id', 'status', 'ended')) end;
$$;

-- Un no se respeta por un mes, sea para la pareja o para un registro. Lo que nadie contesta se puede pedir una vez al día.
create or replace function public.social_private_gate(p_user uuid, p_other uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_row public.social_private_limits;
begin
  insert into public.social_private_limits (sender, recipient) values (p_user, p_other) on conflict do nothing;
  select * into v_row from public.social_private_limits where sender = p_user and recipient = p_other for update;
  if v_row.refused_at > now() - interval '30 days' then raise exception 'PRIVATE_WAIT'; end if;
  if v_row.asked_at > now() - interval '1 day' then raise exception 'PRIVATE_SOON'; end if;
  update public.social_private_limits set asked_at = now() where sender = p_user and recipient = p_other;
  -- Quien pide deja atrás su propio no: ahora la otra persona sí puede proponer.
  update public.social_private_limits set refused_at = null where sender = p_other and recipient = p_user;
end $$;
create or replace function public.social_private_reply(p_sender uuid, p_recipient uuid, p_accept boolean) returns void
language sql security definer set search_path = public as $$
  insert into public.social_private_limits (sender, recipient, refused_at) values (p_sender, p_recipient, case when not p_accept then now() end)
  on conflict (sender, recipient) do update set asked_at = null, refused_at = excluded.refused_at;
$$;

create or replace function public.social_couple_ask(p_user uuid, p_other uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_row public.social_couples;
begin
  perform public.social_private_check(p_user, p_other);
  delete from public.social_private_mutes where user_id = p_user and other = p_other;
  insert into public.social_couples (a, b, requester) values (least(p_user, p_other), greatest(p_user, p_other), p_user) on conflict do nothing returning * into v_row;
  if v_row.a is null then
    select * into v_row from public.social_couples where a = least(p_user, p_other) and b = greatest(p_user, p_other) for update;
    if v_row.status = 'active' or (v_row.status = 'pending' and v_row.requester = p_user) then return; end if;
    -- Si las dos personas lo pidieron, ya hay acuerdo.
    if v_row.status = 'pending' then update public.social_couples set status = 'active', updated_at = now() where a = v_row.a and b = v_row.b; perform public.social_signal(p_other, 'private', '{}'::jsonb); return; end if;
  end if;
  perform public.social_private_gate(p_user, p_other);
  update public.social_couples set status = 'pending', requester = p_user, updated_at = now(), message_id = public.social_card_message(p_user, p_other, '{"type": "private", "kind": "couple"}'::jsonb, '#private')
  where a = least(p_user, p_other) and b = greatest(p_user, p_other);
end $$;

create or replace function public.social_couple_answer(p_user uuid, p_other uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_accept then perform public.social_private_check(p_user, p_other); end if;
  update public.social_couples set status = case when p_accept then 'active' else 'declined' end, updated_at = now()
  where a = least(p_user, p_other) and b = greatest(p_user, p_other) and status = 'pending' and requester = p_other;
  if not found then raise exception 'PRIVATE_GONE'; end if;
  perform public.social_private_reply(p_other, p_user, p_accept);
  perform public.social_signal(p_other, 'private', '{}'::jsonb);
end $$;

create or replace function public.social_couple_end(p_user uuid, p_other uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Sólo se termina lo activo o lo que uno mismo pidió: así un «no» no se borra para volver a insistir.
  delete from public.social_couples where a = least(p_user, p_other) and b = greatest(p_user, p_other) and (status = 'active' or (status = 'pending' and requester = p_user));
  if found then
    delete from public.social_private_entries where status = 'pending' and least(creator, partner) = least(p_user, p_other) and greatest(creator, partner) = greatest(p_user, p_other);
    perform public.social_signal(p_other, 'private', '{}'::jsonb);
  end if;
end $$;

create or replace function public.social_private_share(p_user uuid, p_other uuid, p_entry jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p_entry->>'id')::uuid; v_known uuid; v_couple boolean;
begin
  perform public.social_private_check(p_user, p_other);
  select creator into v_known from public.social_private_entries where id = v_id;
  if v_known = p_user then return; elsif v_known is not null then raise exception 'PRIVATE_GONE'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || p_other::text, 27));
  -- Con candado: si la otra persona lo está terminando en este momento, se espera a saberlo.
  perform 1 from public.social_couples where a = least(p_user, p_other) and b = greatest(p_user, p_other) and status = 'active' for share;
  v_couple := found;
  if not v_couple then
    -- De una en una.
    if exists (select 1 from public.social_private_entries where creator = p_user and partner = p_other and status = 'pending' and created_at > now() - interval '14 days') then raise exception 'PRIVATE_PENDING'; end if;
    perform public.social_private_gate(p_user, p_other);
  end if;
  delete from public.social_private_mutes where user_id = p_user and other = p_other;
  insert into public.social_private_entries (id, creator, partner, happened_at, minutes, intensity, status, answered_at)
  values (v_id, p_user, p_other, (p_entry->>'at')::timestamptz, (p_entry->>'minutes')::integer, (p_entry->>'intensity')::smallint, case when v_couple then 'accepted' else 'pending' end, case when v_couple then now() end);
  perform public.social_card_message(p_user, p_other, jsonb_build_object('type', 'private', 'kind', 'entry', 'id', v_id), '#private');
end $$;

create or replace function public.social_private_answer(p_user uuid, p_entry uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_row public.social_private_entries;
begin
  select * into v_row from public.social_private_entries where id = p_entry and partner = p_user for update;
  if v_row.id is null or v_row.status <> 'pending' then raise exception 'PRIVATE_GONE'; end if;
  if p_accept then perform public.social_private_check(p_user, v_row.creator); end if;
  update public.social_private_entries set status = case when p_accept then 'accepted' else 'declined' end, answered_at = now(),
    happened_at = case when p_accept then happened_at end, minutes = case when p_accept then minutes end, intensity = case when p_accept then intensity end where id = p_entry;
  perform public.social_private_reply(v_row.creator, p_user, p_accept);
end $$;

create or replace function public.social_private_mute(p_user uuid, p_other uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  if not p_on then delete from public.social_private_mutes where user_id = p_user and other = p_other; return; end if;
  if p_user = p_other or not exists (select 1 from public.social_profiles where user_id = p_other) then raise exception 'FRIEND_NOT_FOUND'; end if;
  insert into public.social_private_mutes (user_id, other) values (p_user, p_other) on conflict do nothing;
  update public.social_private_entries set status = 'declined', answered_at = now(), happened_at = null, minutes = null, intensity = null where creator = p_other and partner = p_user and status = 'pending';
  if found or exists (select 1 from public.social_couples where a = least(p_user, p_other) and b = greatest(p_user, p_other) and status = 'pending' and requester = p_other) then perform public.social_private_reply(p_other, p_user, false); end if;
  delete from public.social_couples where a = least(p_user, p_other) and b = greatest(p_user, p_other);
end $$;

-- Lo que falta guardar en el calendario de esta persona y con quién tiene vínculo.
create or replace function public.social_private_inbox(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  -- De todas las personas, no sólo de quien consulta: nada se queda aquí porque alguien dejó de abrir la app.
  delete from public.social_private_entries where (status = 'pending' and created_at < now() - interval '14 days') or created_at < now() - interval '90 days';
  return jsonb_build_object('adult', public.social_adult(p_user),
    'couples', coalesce((select jsonb_agg(public.social_person(case when a = p_user then b else a end)) from public.social_couples where status = 'active' and p_user in (a, b)), '[]'::jsonb),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'at', happened_at, 'minutes', minutes, 'intensity', intensity, 'person', public.social_person(creator)) order by happened_at)
      from public.social_private_entries where partner = p_user and status = 'accepted' and happened_at is not null and not public.social_blocked(p_user, creator)), '[]'::jsonb));
end $$;
create or replace function public.social_private_taken(p_user uuid, p_entries uuid[]) returns void
language sql security definer set search_path = public as $$
  update public.social_private_entries set happened_at = null, minutes = null, intensity = null where partner = p_user and status = 'accepted' and id = any(p_entries);
$$;

-- Borrar el mensaje retira la solicitud que llevaba y todavía no se contestaba.
create or replace function public.social_on_message_removed() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_row public.social_messages := old;
begin
  if tg_op = 'UPDATE' and (new.deleted_at is null or old.deleted_at is not null) then return new; end if;
  if v_row.ref->>'type' = 'private' then
    delete from public.social_private_entries where status = 'pending' and creator = v_row.sender and id = (v_row.ref->>'id')::uuid;
    delete from public.social_couples where status = 'pending' and message_id = v_row.id;
  elsif v_row.ref->>'type' = 'workout' then
    delete from public.social_workout_members where status = 'invited' and user_id = v_row.recipient and workout_id = (v_row.ref->>'id')::uuid;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists social_message_removed on public.social_messages;
create trigger social_message_removed after update of deleted_at or delete on public.social_messages for each row when (old.ref is not null) execute function public.social_on_message_removed();

-- ---------- Funciones: fotos de progreso ----------

create or replace function public.social_progress_photos(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'day', day, 'pose', pose, 'path', path) order by day desc, pose), '[]'::jsonb) from public.progress_photos where user_id = p_user;
$$;
-- Una por postura y día: la nueva reemplaza a la anterior, cuyo archivo se devuelve para borrarlo.
create or replace function public.social_progress_add(p_user uuid, p_id uuid, p_day date, p_pose text, p_path text) returns text
language plpgsql security definer set search_path = public as $$
declare v_old text;
begin
  if not public.social_adult(p_user) then raise exception 'PROGRESS_ADULTS'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 28));
  delete from public.progress_photos where user_id = p_user and day = p_day and pose = p_pose returning path into v_old;
  if (select count(*) from public.progress_photos where user_id = p_user) >= 500 then raise exception 'PROGRESS_LIMIT'; end if;
  insert into public.progress_photos (id, user_id, day, pose, path) values (p_id, p_user, p_day, p_pose, p_path);
  return v_old;
end $$;
create or replace function public.social_progress_delete(p_user uuid, p_id uuid) returns text
language sql security definer set search_path = public as $$
  delete from public.progress_photos where user_id = p_user and id = p_id returning path;
$$;

-- ---------- Lo que ya existía y ahora conoce lo nuevo ----------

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
    'private', public.social_private_state(p_user, p_other),
    'messages', coalesce((select jsonb_agg(public.social_message_json(p_user, m) order by m.created_at) from (
      select * from public.social_messages x where least(sender, recipient) = least(p_user, p_other) and greatest(sender, recipient) = greatest(p_user, p_other) and group_id is null
        and created_at > v_cleared and (p_before is null or created_at < p_before) and public.social_message_live(x) order by created_at desc limit 40) m), '[]'::jsonb));
end $$;

create or replace function public.social_on_friendship() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.social_follows where (follower = old.requester and followee = old.addressee) or (follower = old.addressee and followee = old.requester);
    delete from public.social_notices where kind in ('request', 'accepted') and ((user_id = old.addressee and actor = old.requester) or (user_id = old.requester and actor = old.addressee));
    -- Sin amistad se acaba también lo privado que compartían.
    delete from public.social_couples where a = least(old.requester, old.addressee) and b = greatest(old.requester, old.addressee);
    delete from public.social_private_entries where status = 'pending' and least(creator, partner) = least(old.requester, old.addressee) and greatest(creator, partner) = greatest(old.requester, old.addressee);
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

create or replace function public.social_story_rail(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with visible as (
    select s.*, v.viewer is not null as seen, coalesce(v.liked, false) as liked
    from public.social_stories s left join public.social_story_views v on v.story_id = s.id and v.viewer = p_user
    where s.expires_at > now() and (s.hidden_at is null or s.author = p_user)
      and (s.author = p_user or s.author in (select followee from public.social_follows where follower = p_user))
      and public.social_can_see(p_user, s.author, s.audience)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = s.id)
      -- Una publicación compartida sólo la ve quien podría ver la original, y deja de verse si su autor la quitó.
      and (not exists (select 1 from jsonb_array_elements(coalesce(s.media->'stickers', '[]'::jsonb)) k left join public.social_posts p on p.id = (k->>'postId')::uuid
        where k->>'type' = 'post' and (p.id is null or p.hidden_at is not null or not public.social_can_see(p_user, p.author, p.audience)))))
  select coalesce(jsonb_agg(jsonb_build_object('person', public.social_person(author), 'seen', all_seen, 'stories', stories) order by author = p_user desc, all_seen, latest desc), '[]'::jsonb)
  from (select author, bool_and(seen or author = p_user) as all_seen, max(created_at) as latest,
      jsonb_agg(jsonb_build_object('id', id, 'photo', photo, 'body', body, 'tone', tone, 'audience', audience, 'createdAt', created_at, 'seen', seen, 'liked', liked, 'media', case when media ? 'music' then media || jsonb_build_object('music', public.social_music_json(media->'music')) else media end)
        || case when jsonb_array_length(coalesce(media->'stickers', '[]'::jsonb)) > 0 then jsonb_build_object('results', public.social_story_results(p_user, id, author)) else '{}'::jsonb end
        || case when author = p_user then jsonb_build_object('views', (select count(*) from public.social_story_views w where w.story_id = visible.id)) else '{}'::jsonb end order by created_at) as stories
    from visible group by author) people;
$$;

create or replace function public.social_create_story(p_user uuid, p_story jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_media jsonb := nullif(p_story->'media', 'null'::jsonb); v_stickers jsonb; v_person uuid;
begin
  perform public.social_require_profile(p_user);
  if (select count(*) from public.social_stories where author = p_user and created_at > now() - interval '1 day') >= 30 then raise exception 'POST_LIMIT'; end if;
  if v_media ? 'stickers' then
    -- Sólo se lleva a una historia lo propio o lo que su autor dejó a la vista de cualquiera.
    for v_person in select (s->>'postId')::uuid from jsonb_array_elements(v_media->'stickers') s where s->>'type' = 'post' loop
      perform public.social_visible_post(p_user, v_person);
      if not exists (select 1 from public.social_posts p join public.social_profiles a on a.user_id = p.author where p.id = v_person and (p.author = p_user or p.audience = 'everyone' or (p.audience = 'followers' and a.is_open))) then raise exception 'STORY_POST'; end if;
    end loop;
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


-- ---------- Permisos ----------

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'social\_%' and proname <> 'social_can_join' loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
