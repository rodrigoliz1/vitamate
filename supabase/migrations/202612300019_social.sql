-- Amigos, retos y ánimos.
-- Los clientes no leen ni escriben estas tablas: sólo la API, con funciones que
-- comprueban amistad, bloqueos y límites. Nunca se guarda aquí peso, calorías,
-- alimentos ni datos de salud.

create table if not exists public.social_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z][a-z0-9_]{2,19}$'),
  username_changed_at timestamptz,
  sharing boolean not null default true,
  streak integer not null default 0 check (streak between 0 and 100000),
  streak_until date,
  level integer not null default 1 check (level between 1 and 1000),
  weekly_target integer not null default 3 check (weekly_target between 1 and 7),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.social_days (
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  day date not null,
  sessions smallint not null default 0 check (sessions between 0 and 20),
  minutes smallint not null default 0 check (minutes between 0 and 1440),
  meals smallint not null default 0 check (meals between 0 and 100),
  active boolean not null default false,
  primary key (user_id, day)
);

create table if not exists public.social_friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.social_profiles(user_id) on delete cascade,
  addressee uuid not null references public.social_profiles(user_id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  check (requester <> addressee)
);
create unique index if not exists social_friendships_pair_idx
  on public.social_friendships (least(requester, addressee), greatest(requester, addressee));
create index if not exists social_friendships_requester_idx on public.social_friendships (requester);
create index if not exists social_friendships_addressee_idx on public.social_friendships (addressee);

create table if not exists public.social_blocks (
  blocker uuid not null references public.social_profiles(user_id) on delete cascade,
  blocked uuid not null references public.social_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);
create index if not exists social_blocks_blocked_idx on public.social_blocks (blocked);

create table if not exists public.social_reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references auth.users(id) on delete set null,
  reported uuid references auth.users(id) on delete set null,
  reported_username text not null,
  reason text not null check (reason in ('username', 'harassment', 'other')),
  created_at timestamptz not null default now()
);

create table if not exists public.social_challenges (
  id uuid primary key default gen_random_uuid(),
  creator uuid references public.social_profiles(user_id) on delete set null,
  mode text not null check (mode in ('together', 'versus')),
  metric text not null check (metric in ('sessions', 'minutes', 'active_days', 'meal_days', 'plan')),
  target integer check (target between 1 and 100000),
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  check (ends_on > starts_on),
  check (mode = 'versus' or metric = 'plan' or target is not null)
);

create table if not exists public.social_challenge_members (
  challenge_id uuid not null references public.social_challenges(id) on delete cascade,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'joined')),
  -- Se fija al entrar: bajar la meta semanal a medio reto no sube el puntaje.
  weekly_target integer not null default 3 check (weekly_target between 1 and 7),
  invited_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists social_challenge_members_user_idx on public.social_challenge_members (user_id);

create table if not exists public.social_cheers (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references public.social_profiles(user_id) on delete cascade,
  recipient uuid not null references public.social_profiles(user_id) on delete cascade,
  kind text not null check (kind in ('great', 'streak', 'train', 'steady', 'congrats', 'rest')),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists social_cheers_recipient_idx on public.social_cheers (recipient, created_at desc);
create index if not exists social_cheers_sender_idx on public.social_cheers (sender, recipient, created_at desc);

do $$
declare v_table text;
begin
  foreach v_table in array array['social_profiles', 'social_days', 'social_friendships', 'social_blocks', 'social_reports', 'social_challenges', 'social_challenge_members', 'social_cheers'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from anon, authenticated', v_table);
    execute format('grant select, insert, update, delete on public.%I to service_role', v_table);
  end loop;
end $$;

-- ---------- Funciones ----------

create or replace function public.social_username_allowed(p_username text) returns boolean
language sql immutable set search_path = public as $$
  select p_username ~ '^[a-z][a-z0-9_]{2,19}$'
    and p_username !~ '(vitamate|vitacoach|admin|soporte|support|moderador|moderator|oficial|official)'
    and p_username !~ '(puta|puto|pendej|verga|culer|chinga|joto|maricon|nazi|hitler|fuck|shit|bitch|nigg|faggot|rapist|cunt|whore)'
    and p_username not in ('root', 'help', 'ayuda', 'null', 'undefined', 'sistema', 'system', 'yo', 'me');
$$;

create or replace function public.social_username_available(p_username text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.social_username_allowed(p_username)
    and not exists (select 1 from public.social_profiles where username = p_username);
$$;

create or replace function public.social_require_profile(p_user uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.social_profiles where user_id = p_user) then
    raise exception 'USERNAME_REQUIRED';
  end if;
end $$;

create or replace function public.social_are_friends(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.social_friendships
    where status = 'accepted' and least(requester, addressee) = least(p_a, p_b) and greatest(requester, addressee) = greatest(p_a, p_b)
  );
$$;

create or replace function public.social_set_username(p_user uuid, p_username text) returns void
language plpgsql security definer set search_path = public as $$
declare v_current public.social_profiles;
begin
  if not public.social_username_allowed(p_username) then raise exception 'USERNAME_INVALID'; end if;
  select * into v_current from public.social_profiles where user_id = p_user for update;
  if v_current.username = p_username then return; end if;
  if v_current.username_changed_at > now() - interval '14 days' then raise exception 'USERNAME_COOLDOWN'; end if;
  begin
    insert into public.social_profiles (user_id, username) values (p_user, p_username)
    on conflict (user_id) do update set username = excluded.username, username_changed_at = now(), updated_at = now();
  exception when unique_violation then raise exception 'USERNAME_TAKEN';
  end;
end $$;

create or replace function public.social_set_sharing(p_user uuid, p_sharing boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  update public.social_profiles set sharing = p_sharing, updated_at = now() where user_id = p_user;
end $$;

-- Reemplaza el resumen de los días enviados: así también baja lo que se borró.
create or replace function public.social_publish(p_user uuid, p_activity jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_from date := (p_activity->>'from')::date; v_to date := (p_activity->>'to')::date;
begin
  perform public.social_require_profile(p_user);
  if v_from is null or v_to is null or v_to < v_from or v_to - v_from > 45 or v_to > current_date + 1 then raise exception 'ACTIVITY_INVALID'; end if;
  update public.social_profiles set
    streak = (p_activity->>'streak')::integer,
    streak_until = (p_activity->>'streakUntil')::date,
    level = (p_activity->>'level')::integer,
    weekly_target = (p_activity->>'weeklyTarget')::integer,
    updated_at = now()
  where user_id = p_user;
  delete from public.social_days where user_id = p_user and day between v_from and v_to;
  insert into public.social_days (user_id, day, sessions, minutes, meals, active)
  select distinct on (item.day) p_user, item.day, item.sessions, item.minutes, item.meals, item.active
  from jsonb_to_recordset(coalesce(p_activity->'days', '[]'::jsonb)) as item(day date, sessions smallint, minutes smallint, meals smallint, active boolean)
  where item.day between v_from and v_to
  order by item.day;
  delete from public.social_days where user_id = p_user and day < current_date - 120;
end $$;

create or replace function public.social_request_friend(p_user uuid, p_username text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_other uuid; v_row public.social_friendships;
begin
  perform public.social_require_profile(p_user);
  select user_id into v_other from public.social_profiles where username = p_username;
  if v_other = p_user then raise exception 'FRIEND_SELF'; end if;
  -- Un bloqueo se responde igual que un username inexistente.
  if v_other is null or exists (select 1 from public.social_blocks where (blocker = v_other and blocked = p_user) or (blocker = p_user and blocked = v_other)) then
    raise exception 'FRIEND_NOT_FOUND';
  end if;
  select * into v_row from public.social_friendships
  where least(requester, addressee) = least(p_user, v_other) and greatest(requester, addressee) = greatest(p_user, v_other) for update;
  if v_row.status = 'accepted' then return jsonb_build_object('status', 'accepted', 'userId', v_other, 'isNew', false); end if;
  if v_row.requester = p_user then return jsonb_build_object('status', 'pending', 'userId', v_other, 'isNew', false); end if;
  if (select count(*) from public.social_friendships where status = 'accepted' and p_user in (requester, addressee)) >= 100 then raise exception 'FRIEND_LIMIT'; end if;
  if v_row.id is not null then
    update public.social_friendships set status = 'accepted', accepted_at = now() where id = v_row.id;
    return jsonb_build_object('status', 'accepted', 'userId', v_other, 'isNew', true);
  end if;
  if (select count(*) from public.social_friendships where status = 'pending' and requester = p_user) >= 20 then raise exception 'REQUEST_LIMIT'; end if;
  insert into public.social_friendships (requester, addressee) values (p_user, v_other) on conflict do nothing;
  return jsonb_build_object('status', 'pending', 'userId', v_other, 'isNew', true);
end $$;

create or replace function public.social_accept_friend(p_user uuid, p_other uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.social_friendships where status = 'accepted' and p_user in (requester, addressee)) >= 100 then raise exception 'FRIEND_LIMIT'; end if;
  update public.social_friendships set status = 'accepted', accepted_at = now()
  where requester = p_other and addressee = p_user and status = 'pending';
  if not found then raise exception 'REQUEST_NOT_FOUND'; end if;
end $$;

-- Rechazar, cancelar o eliminar: en los tres casos deja de haber relación.
create or replace function public.social_remove_friend(p_user uuid, p_other uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.social_friendships
  where least(requester, addressee) = least(p_user, p_other) and greatest(requester, addressee) = greatest(p_user, p_other);
$$;

create or replace function public.social_block(p_user uuid, p_other uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_username text;
begin
  perform public.social_require_profile(p_user);
  select username into v_username from public.social_profiles where user_id = p_other;
  if v_username is null or p_user = p_other then raise exception 'FRIEND_NOT_FOUND'; end if;
  -- Sólo se puede bloquear a quien ya tuvo contacto contigo.
  if not exists (select 1 from public.social_friendships where p_user in (requester, addressee) and p_other in (requester, addressee))
    and not exists (select 1 from public.social_challenge_members a join public.social_challenge_members b using (challenge_id) where a.user_id = p_user and b.user_id = p_other)
    and not exists (select 1 from public.social_cheers where sender = p_other and recipient = p_user) then
    raise exception 'FRIEND_NOT_FOUND';
  end if;
  insert into public.social_blocks (blocker, blocked) values (p_user, p_other) on conflict do nothing;
  if p_reason is not null then
    insert into public.social_reports (reporter, reported, reported_username, reason) values (p_user, p_other, v_username, p_reason);
  end if;
  perform public.social_remove_friend(p_user, p_other);
  delete from public.social_cheers where sender = p_other and recipient = p_user;
  delete from public.social_challenge_members mine
  where mine.user_id = p_user and exists (select 1 from public.social_challenge_members theirs where theirs.challenge_id = mine.challenge_id and theirs.user_id = p_other);
end $$;

create or replace function public.social_unblock(p_user uuid, p_other uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.social_blocks where blocker = p_user and blocked = p_other;
$$;

create or replace function public.social_cheer(p_user uuid, p_other uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.social_are_friends(p_user, p_other) then raise exception 'FRIEND_NOT_FOUND'; end if;
  if (select count(*) from public.social_cheers where sender = p_user and recipient = p_other and created_at > now() - interval '1 day') >= 5 then
    raise exception 'CHEER_LIMIT';
  end if;
  insert into public.social_cheers (sender, recipient, kind) values (p_user, p_other, p_kind);
  delete from public.social_cheers where recipient = p_other and created_at < now() - interval '60 days';
end $$;

create or replace function public.social_read_cheers(p_user uuid) returns void
language sql security definer set search_path = public as $$
  update public.social_cheers set read_at = now() where recipient = p_user and read_at is null;
$$;

create or replace function public.social_create_challenge(p_user uuid, p_challenge jsonb, p_today date) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_days integer := (p_challenge->>'days')::integer; v_friends uuid[];
begin
  perform public.social_require_profile(p_user);
  select array_agg(distinct value::uuid) into v_friends from jsonb_array_elements_text(p_challenge->'friendIds');
  if coalesce(cardinality(v_friends), 0) not between 1 and 9 then raise exception 'CHALLENGE_INVALID'; end if;
  if exists (select 1 from unnest(v_friends) friend where not public.social_are_friends(p_user, friend)) then raise exception 'FRIEND_NOT_FOUND'; end if;
  if (select count(*) from public.social_challenge_members m join public.social_challenges c on c.id = m.challenge_id where m.user_id = p_user and m.status = 'joined' and c.ends_on >= p_today) >= 10 then
    raise exception 'CHALLENGE_LIMIT';
  end if;
  insert into public.social_challenges (creator, mode, metric, target, starts_on, ends_on)
  values (p_user, p_challenge->>'mode', p_challenge->>'metric', nullif(p_challenge->>'target', '')::integer, p_today, p_today + v_days - 1)
  returning id into v_id;
  insert into public.social_challenge_members (challenge_id, user_id, status, weekly_target)
  select v_id, user_id, case when user_id = p_user then 'joined' else 'invited' end, weekly_target
  from public.social_profiles where user_id = p_user or user_id = any(v_friends);
  return v_id;
end $$;

create or replace function public.social_join_challenge(p_user uuid, p_challenge uuid, p_today date) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.social_challenge_members m
  set status = 'joined', weekly_target = p.weekly_target
  from public.social_profiles p, public.social_challenges c
  where m.challenge_id = p_challenge and m.user_id = p_user and m.status = 'invited'
    and p.user_id = p_user and c.id = m.challenge_id and c.ends_on >= p_today;
  if not found then raise exception 'CHALLENGE_NOT_FOUND'; end if;
end $$;

create or replace function public.social_leave_challenge(p_user uuid, p_challenge uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.social_challenge_members where challenge_id = p_challenge and user_id = p_user;
  delete from public.social_challenges c where c.id = p_challenge
    and not exists (select 1 from public.social_challenge_members m where m.challenge_id = c.id and m.status = 'joined');
end $$;

-- Topes diarios: competir no debe premiar entrenar de más.
create or replace function public.social_score(p_user uuid, p_metric text, p_from date, p_to date, p_weekly_target integer) returns integer
language sql stable security definer set search_path = public as $$
  select case p_metric
    when 'sessions' then coalesce(sum(least(sessions, 2)), 0)::integer
    when 'minutes' then coalesce(sum(least(minutes, 120)), 0)::integer
    when 'active_days' then count(*) filter (where active)::integer
    when 'meal_days' then count(*) filter (where meals > 0)::integer
    else least(100, round(100.0 * coalesce(sum(least(sessions, 2)), 0) / greatest(1, round(p_weekly_target * (p_to - p_from + 1) / 7.0))))::integer
  end
  from public.social_days where user_id = p_user and day between p_from and p_to;
$$;

create or replace function public.social_person(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', s.user_id, 'username', s.username, 'name', coalesce(nullif(trim(p.preferred_name), ''), s.username))
  from public.social_profiles s left join public.profiles p on p.id = s.user_id where s.user_id = p_user;
$$;

create or replace function public.social_activity(p_user uuid, p_today date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'streak', case when s.streak_until >= p_today then s.streak else 0 end,
    'level', s.level, 'weeklyTarget', s.weekly_target,
    'sessions', coalesce(sum(least(d.sessions, 2)), 0), 'activeDays', count(*) filter (where d.active),
    'activeToday', coalesce(bool_or(d.active and d.day = p_today), false))
  from public.social_profiles s
  left join public.social_days d on d.user_id = s.user_id and d.day between date_trunc('week', p_today)::date and p_today
  where s.user_id = p_user group by s.user_id;
$$;

create or replace function public.social_overview(p_user uuid, p_today date) returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (select * from public.social_profiles where user_id = p_user),
  relations as (
    select f.status, f.requester, f.created_at, case when f.requester = p_user then f.addressee else f.requester end as other
    from public.social_friendships f where p_user in (f.requester, f.addressee)
  ),
  mine as (
    select c.*, m.status as my_status from public.social_challenge_members m join public.social_challenges c on c.id = m.challenge_id
    where m.user_id = p_user and (c.ends_on >= p_today or (m.status = 'joined' and c.ends_on >= p_today - 7))
      and exists (select 1 from public.social_challenge_members someone where someone.challenge_id = c.id and someone.status = 'joined')
  )
  select jsonb_build_object(
    'me', (select public.social_person(user_id) || public.social_activity(user_id, p_today) || jsonb_build_object('sharing', sharing) from me),
    'friends', coalesce((select jsonb_agg(public.social_person(r.other) || jsonb_build_object('sharing', s.sharing) || case when s.sharing then public.social_activity(r.other, p_today) else '{}'::jsonb end)
      from relations r join public.social_profiles s on s.user_id = r.other where r.status = 'accepted'), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(public.social_person(other) order by created_at desc) from relations where status = 'pending' and requester <> p_user), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(public.social_person(other) order by created_at desc) from relations where status = 'pending' and requester = p_user), '[]'::jsonb),
    'blocked', coalesce((select jsonb_agg(public.social_person(blocked)) from public.social_blocks where blocker = p_user), '[]'::jsonb),
    'cheers', coalesce((select jsonb_agg(item order by item->>'createdAt' desc) from (
      select jsonb_build_object('id', c.id, 'kind', c.kind, 'createdAt', c.created_at, 'read', c.read_at is not null, 'from', public.social_person(c.sender)) as item
      from public.social_cheers c where c.recipient = p_user and c.created_at > now() - interval '14 days' order by c.created_at desc limit 20) latest), '[]'::jsonb),
    'challenges', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'mode', c.mode, 'metric', c.metric, 'target', c.target, 'startsOn', c.starts_on, 'endsOn', c.ends_on,
        'status', c.my_status, 'finished', c.ends_on < p_today, 'creator', case when c.creator is null then null else public.social_person(c.creator) end,
        'members', (select jsonb_agg(public.social_person(m.user_id) || jsonb_build_object('status', m.status,
            -- Quien sólo está invitado ve quién participa, no cuánto lleva cada quien.
            'score', case when m.status = 'joined' and c.my_status = 'joined' then public.social_score(m.user_id, c.metric, c.starts_on, c.ends_on, m.weekly_target) end))
          from public.social_challenge_members m where m.challenge_id = c.id)
      ) order by c.ends_on, c.created_at) from mine c), '[]'::jsonb)
  );
$$;

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'social\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
