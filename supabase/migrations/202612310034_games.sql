-- Juegos: partidas con amistades, retos en solitario, puntos y tabla de posiciones.
-- Se puede ejecutar más de una vez.

create table if not exists public.game_solos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.social_profiles (user_id) on delete cascade,
  game text not null check (game in ('chess', 'checkers', 'stars', 'domino', 'cards', 'sudoku', 'crossword')),
  level smallint not null check (level between 1 and 3),
  seats smallint not null default 1 check (seats between 1 and 5),
  goal integer not null default 0 check (goal between 0 and 1000),
  seed bigint not null,
  language text not null default 'es' check (language in ('es', 'en')),
  daily date,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  outcome text check (outcome in ('win', 'draw', 'loss')),
  seconds integer,
  hints smallint not null default 0,
  points integer not null default 0
);
create unique index if not exists game_solos_daily_idx on public.game_solos (user_id, game, daily) where daily is not null;
create index if not exists game_solos_open_idx on public.game_solos (user_id, started_at) where finished_at is null;

create table if not exists public.game_matches (
  id uuid primary key default gen_random_uuid(),
  host uuid references public.social_profiles (user_id) on delete set null,
  game text not null check (game in ('chess', 'checkers', 'stars', 'domino', 'cards')),
  goal integer not null default 0 check (goal between 0 and 1000),
  seed bigint not null,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'done', 'cancelled')),
  state jsonb,
  result jsonb,
  turn smallint not null default -1,
  turn_at timestamptz not null default now(),
  version integer not null default 0,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create table if not exists public.game_seats (
  match_id uuid not null references public.game_matches (id) on delete cascade,
  seat smallint not null,
  user_id uuid references public.social_profiles (user_id) on delete set null,
  bot smallint check (bot between 1 and 3),
  status text not null default 'invited' check (status in ('invited', 'joined', 'left')),
  seen_at timestamptz,
  points integer,
  primary key (match_id, seat)
);
create index if not exists game_seats_user_idx on public.game_seats (user_id);

-- Cada resultado, una vez. De aquí salen puntos, rachas, premios y posiciones.
create table if not exists public.game_results (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.social_profiles (user_id) on delete cascade,
  source uuid not null,
  game text not null,
  versus text not null check (versus in ('solo', 'bot', 'friends')),
  level smallint,
  outcome text not null check (outcome in ('win', 'draw', 'loss')),
  points integer not null,
  seconds integer,
  daily date,
  created_at timestamptz not null default now(),
  unique (user_id, source)
);
create index if not exists game_results_user_idx on public.game_results (user_id, created_at desc);

alter table public.social_notices drop constraint if exists social_notices_kind_check;
alter table public.social_notices add constraint social_notices_kind_check check (kind in ('request', 'accepted', 'follow', 'like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention', 'story_like', 'story_mention', 'story_answer', 'message', 'cheer', 'challenge', 'challenge_joined', 'workout_accepted', 'missed_call', 'moment_reaction', 'game_invite', 'game_turn', 'game_over', 'live', 'shop_order', 'shop_message', 'shop_question', 'shop_answer', 'shop_review'));

create or replace function public.social_quiet_group(p_kind text) returns text
language sql immutable set search_path = public as $$
  select case when p_kind like 'shop\_%' then 'shop' when p_kind like 'game\_%' then 'games' when p_kind in ('message', 'missed_call') then 'messages'
    when p_kind in ('like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention', 'story_like', 'story_mention', 'story_answer', 'moment_reaction', 'live') then 'posts'
    when p_kind in ('cheer', 'challenge', 'challenge_joined', 'workout_accepted') then 'challenges' else 'people' end;
$$;

create or replace function public.game_friends(p_user uuid) returns table (person uuid)
language sql stable security definer set search_path = public as $$
  select case when requester = p_user then addressee else requester end from public.social_friendships where status = 'accepted' and p_user in (requester, addressee);
$$;

/* Guarda un resultado una sola vez. Después de veinte partidas contra bots en un día, jugar sigue contando pero casi no suma. */
create or replace function public.game_record(p_user uuid, p_source uuid, p_game text, p_versus text, p_level integer, p_outcome text, p_points integer, p_seconds integer, p_daily date) returns integer
language plpgsql security definer set search_path = public as $$
declare v_points integer := p_points;
begin
  if p_versus = 'bot' and (select count(*) from public.game_results where user_id = p_user and versus = 'bot' and created_at > now() - interval '24 hours') >= 20 then v_points := least(p_points, 2); end if;
  insert into public.game_results (user_id, source, game, versus, level, outcome, points, seconds, daily) values (p_user, p_source, p_game, p_versus, p_level, p_outcome, v_points, p_seconds, p_daily) on conflict do nothing;
  return v_points;
end $$;

-- ---------- En solitario o contra VITAMATE ----------

create or replace function public.game_solo_json(p_row public.game_solos) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_row.id, 'game', p_row.game, 'level', p_row.level, 'seats', p_row.seats, 'goal', p_row.goal, 'seed', p_row.seed, 'language', p_row.language, 'daily', p_row.daily,
    'startedAt', p_row.started_at, 'elapsed', floor(extract(epoch from now() - p_row.started_at)), 'outcome', p_row.outcome, 'seconds', p_row.seconds, 'points', p_row.points, 'hints', p_row.hints);
$$;

create or replace function public.game_solo_start(p_user uuid, p_game text, p_level integer, p_seats integer, p_goal integer, p_seed bigint, p_language text, p_daily date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.game_solos;
begin
  perform public.social_require_profile(p_user);
  delete from public.game_solos where user_id = p_user and finished_at is null and started_at < now() - interval '14 days';
  if p_daily is not null then
    select * into v_row from public.game_solos where user_id = p_user and game = p_game and daily = p_daily;
    if v_row.id is not null then return public.game_solo_json(v_row); end if;
  end if;
  if (select count(*) from public.game_solos where user_id = p_user and started_at > now() - interval '24 hours') >= 150 then raise exception 'GAME_LIMIT'; end if;
  insert into public.game_solos (user_id, game, level, seats, goal, seed, language, daily) values (p_user, p_game, p_level, p_seats, p_goal, p_seed, p_language, p_daily)
    on conflict (user_id, game, daily) where daily is not null do update set daily = excluded.daily returning * into v_row;
  return public.game_solo_json(v_row);
end $$;

create or replace function public.game_solo_get(p_user uuid, p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$ select public.game_solo_json(s) from public.game_solos s where id = p_id and user_id = p_user; $$;

/* El tiempo lo mide el servidor, desde que se abrió hasta que se resolvió. */
create or replace function public.game_solo_finish(p_user uuid, p_id uuid, p_outcome text, p_points integer, p_hints integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.game_solos; v_points integer; v_seconds integer;
begin
  select * into v_row from public.game_solos where id = p_id and user_id = p_user for update;
  if v_row.id is null then raise exception 'GAME_NOT_FOUND'; end if;
  if v_row.finished_at is null then
    v_seconds := greatest(1, floor(extract(epoch from now() - v_row.started_at)));
    v_points := public.game_record(p_user, p_id, v_row.game, case when v_row.seats > 1 then 'bot' else 'solo' end, v_row.level, p_outcome, p_points, case when v_row.seats = 1 then v_seconds end, v_row.daily);
    update public.game_solos set finished_at = now(), outcome = p_outcome, seconds = v_seconds, hints = p_hints, points = v_points where id = p_id returning * into v_row;
  end if;
  return public.game_solo_json(v_row);
end $$;

-- ---------- Con amistades ----------

create or replace function public.game_signal(p_match uuid, p_except uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_person uuid;
begin
  for v_person in select user_id from public.game_seats where match_id = p_match and user_id is not null and status <> 'left' and user_id is distinct from p_except loop
    perform public.social_signal(v_person, 'game', jsonb_build_object('actor', p_match));
  end loop;
end $$;

create or replace function public.game_match_json(p_user uuid, p_id uuid, p_full boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', m.id, 'game', m.game, 'goal', m.goal, 'status', m.status, 'version', m.version, 'turn', m.turn, 'turnAt', m.turn_at, 'createdAt', m.created_at, 'endedAt', m.ended_at, 'result', m.result, 'hosting', m.host = p_user,
      'mine', (select seat from public.game_seats where match_id = m.id and user_id = p_user),
      'seats', (select jsonb_agg(jsonb_build_object('seat', s.seat, 'person', case when s.user_id is not null then public.social_person(s.user_id) end, 'bot', case when s.user_id is null or s.status = 'left' then coalesce(s.bot, 2) end, 'status', s.status, 'points', s.points,
        'here', coalesce(s.seen_at > now() - interval '25 seconds', false), 'idle', coalesce(floor(extract(epoch from now() - s.seen_at)), 999999)) order by s.seat) from public.game_seats s where s.match_id = m.id))
    || case when p_full then jsonb_build_object('state', m.state, 'seed', m.seed) else '{}'::jsonb end
  from public.game_matches m where m.id = p_id;
$$;

create or replace function public.game_match_create(p_user uuid, p_id uuid, p_game text, p_people uuid[], p_bots integer, p_level integer, p_goal integer, p_seed bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_people uuid[]; v_person uuid; v_seat integer := 0; v_total integer;
begin
  perform public.social_require_profile(p_user);
  if exists (select 1 from public.game_matches where id = p_id) then
    if not exists (select 1 from public.game_matches where id = p_id and host = p_user) then raise exception 'GAME_NOT_FOUND'; end if;
    return public.game_match_json(p_user, p_id, false);
  end if;
  select array_agg(distinct person) into v_people from unnest(p_people) person where person <> p_user;
  v_total := 1 + coalesce(cardinality(v_people), 0) + p_bots;
  if v_people is null or v_total > (case when p_game in ('domino', 'cards') then 5 else 2 end) then raise exception 'GAME_PEOPLE'; end if;
  if exists (select 1 from unnest(v_people) person where person not in (select f.person from public.game_friends(p_user) f)) then raise exception 'GAME_PEOPLE'; end if;
  if (select count(*) from public.game_matches where host = p_user and status = 'waiting') >= 10 or (select count(*) from public.game_matches where host = p_user and created_at > now() - interval '24 hours') >= 60 then raise exception 'GAME_LIMIT'; end if;
  insert into public.game_matches (id, host, game, goal, seed) values (p_id, p_user, p_game, p_goal, p_seed);
  insert into public.game_seats (match_id, seat, user_id, status, seen_at) values (p_id, 0, p_user, 'joined', now());
  foreach v_person in array v_people loop
    v_seat := v_seat + 1;
    insert into public.game_seats (match_id, seat, user_id) values (p_id, v_seat, v_person);
    perform public.social_notify(v_person, p_user, 'game_invite', p_id, p_game);
  end loop;
  for v_total in 1..p_bots loop v_seat := v_seat + 1; insert into public.game_seats (match_id, seat, bot, status) values (p_id, v_seat, p_level, 'joined'); end loop;
  perform public.game_signal(p_id, p_user);
  return public.game_match_json(p_user, p_id, false);
end $$;

/* Mirar la partida deja dicho que la persona está ahí. */
create or replace function public.game_match_get(p_user uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update public.game_seats set seen_at = now() where match_id = p_id and user_id = p_user;
  if not found then raise exception 'GAME_NOT_FOUND'; end if;
  update public.social_notices set read_at = now() where user_id = p_user and entity = p_id and kind in ('game_invite', 'game_turn', 'game_over') and read_at is null;
  return public.game_match_json(p_user, p_id, true);
end $$;

create or replace function public.game_match_answer(p_user uuid, p_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches;
begin
  if p_accept then perform public.social_require_profile(p_user); end if;
  select * into v_match from public.game_matches where id = p_id for update;
  if v_match.id is null or v_match.status <> 'waiting' or not exists (select 1 from public.game_seats where match_id = p_id and user_id = p_user and status <> 'left') then raise exception 'GAME_NOT_FOUND'; end if;
  update public.game_seats set status = case when p_accept then 'joined' else 'left' end, seen_at = now() where match_id = p_id and user_id = p_user;
  -- Si quien invitó se va, o ya no queda nadie más, la mesa se levanta.
  if not p_accept and (v_match.host = p_user or (select count(*) from public.game_seats where match_id = p_id and user_id is not null and status <> 'left') < 2) then
    update public.game_matches set status = 'cancelled', ended_at = now(), version = version + 1 where id = p_id;
  end if;
  perform public.game_signal(p_id, p_user);
  return public.game_match_json(p_user, p_id, false);
end $$;

/* Reparte: sólo se quedan quienes aceptaron, con lugares seguidos desde cero. */
create or replace function public.game_match_deal(p_id uuid, p_seats integer, p_state jsonb, p_turn integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches;
begin
  select * into v_match from public.game_matches where id = p_id for update;
  if v_match.status is distinct from 'waiting' then return false; end if;
  if (select count(*) from public.game_seats where match_id = p_id and status = 'joined') <> p_seats then return false; end if;
  delete from public.game_seats where match_id = p_id and status <> 'joined';
  update public.game_seats s set seat = x.place + 100 from (select seat, row_number() over (order by seat) - 1 as place from public.game_seats where match_id = p_id) x where s.match_id = p_id and s.seat = x.seat;
  update public.game_seats set seat = seat - 100 where match_id = p_id;
  update public.game_matches set status = 'playing', state = p_state, turn = p_turn, turn_at = now(), version = version + 1 where id = p_id;
  perform public.game_call_turn(p_id);
  perform public.game_signal(p_id);
  return true;
end $$;

/* Avisa a quien le toca, sólo si no está mirando la partida y no tiene ya un aviso sin leer. */
create or replace function public.game_call_turn(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches; v_seat public.game_seats; v_actor uuid;
begin
  select * into v_match from public.game_matches where id = p_id;
  select * into v_seat from public.game_seats where match_id = p_id and seat = v_match.turn;
  if v_seat.user_id is null or v_seat.status <> 'joined' or v_seat.seen_at > now() - interval '30 seconds' then return; end if;
  if exists (select 1 from public.social_notices where user_id = v_seat.user_id and entity = p_id and kind = 'game_turn' and read_at is null) then return; end if;
  select user_id into v_actor from public.game_seats where match_id = p_id and user_id is not null and user_id <> v_seat.user_id order by seen_at desc nulls last limit 1;
  if v_actor is not null then perform public.social_notify(v_seat.user_id, v_actor, 'game_turn', p_id, v_match.game); end if;
end $$;

/* Guarda una jugada si nadie jugó antes. Al terminar, reparte los puntos que calculó el servidor. */
create or replace function public.game_match_save(p_id uuid, p_version integer, p_state jsonb, p_turn integer, p_result jsonb, p_points jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches; v_item jsonb; v_user uuid;
begin
  update public.game_matches set state = p_state, turn = p_turn, turn_at = now(), version = version + 1, result = p_result, status = case when p_result is null then status else 'done' end, ended_at = case when p_result is null then null else now() end
    where id = p_id and version = p_version and status = 'playing' returning * into v_match;
  if v_match.id is null then return false; end if;
  if p_result is null then perform public.game_call_turn(p_id);
  else
    for v_item in select * from jsonb_array_elements(p_points) loop
      select user_id into v_user from public.game_seats where match_id = p_id and seat = (v_item->>'seat')::integer and status = 'joined';
      if v_user is null then continue; end if;
      update public.game_seats set points = (v_item->>'points')::integer where match_id = p_id and user_id = v_user;
      perform public.game_record(v_user, p_id, v_match.game, 'friends', null, v_item->>'outcome', (v_item->>'points')::integer, null, null);
      if (select seen_at is null or seen_at < now() - interval '30 seconds' from public.game_seats where match_id = p_id and user_id = v_user) then
        perform public.social_notify(v_user, (select user_id from public.game_seats where match_id = p_id and user_id is not null and user_id <> v_user order by seen_at desc nulls last limit 1), 'game_over', p_id, v_match.game || ':' || (v_item->>'outcome'));
      end if;
    end loop;
  end if;
  perform public.game_signal(p_id);
  return true;
end $$;

/* Alguien deja su lugar: lo toma un bot y para esa persona cuenta como derrota. Devuelve cuántas personas siguen. */
create or replace function public.game_match_drop(p_id uuid, p_seat integer) returns integer
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches; v_user uuid;
begin
  select * into v_match from public.game_matches where id = p_id for update;
  if v_match.status is distinct from 'playing' then return 0; end if;
  update public.game_seats set status = 'left', bot = 2 where match_id = p_id and seat = p_seat and status = 'joined' returning user_id into v_user;
  if v_user is not null then perform public.game_record(v_user, p_id, v_match.game, 'friends', null, 'loss', 0, null, null); end if;
  update public.game_matches set version = version + 1 where id = p_id;
  if not exists (select 1 from public.game_seats where match_id = p_id and user_id is not null and status = 'joined') then update public.game_matches set status = 'cancelled', ended_at = now() where id = p_id; end if;
  perform public.game_signal(p_id);
  return (select count(*) from public.game_seats where match_id = p_id and user_id is not null and status = 'joined');
end $$;

create or replace function public.game_matches_mine(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update public.game_matches set status = 'cancelled', ended_at = now() where status = 'waiting' and created_at < now() - interval '7 days';
  delete from public.game_matches where ended_at < now() - interval '30 days';
  return coalesce((select jsonb_agg(public.game_match_json(p_user, x.id, false) order by x.live desc, x.turn_at desc) from (
    select m.id, m.turn_at, m.status in ('waiting', 'playing') as live from public.game_matches m join public.game_seats s on s.match_id = m.id
    where s.user_id = p_user and s.status <> 'left' and (m.status in ('waiting', 'playing') or (m.status = 'done' and m.ended_at > now() - interval '3 days')) order by 3 desc, m.turn_at desc limit 30) x), '[]'::jsonb);
end $$;

-- ---------- Premios y posiciones ----------

create or replace function public.game_stats(p_user uuid, p_today date) returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (select * from public.game_results where user_id = p_user),
  runs as (select game, count(*) as size from (select game, outcome, row_number() over (partition by game order by id) - row_number() over (partition by game, outcome order by id) as block from mine) x where outcome = 'win' group by game, block),
  days as (select distinct daily from mine where daily is not null and outcome = 'win'),
  chains as (select max(daily) as last, count(*) as size from (select daily, daily - (row_number() over (order by daily))::integer as block from days) x group by block)
  select jsonb_build_object('points', coalesce((select sum(points) from mine), 0), 'week', coalesce((select sum(points) from mine where created_at > now() - interval '7 days'), 0),
    'daily', coalesce((select size from chains where last >= p_today - 1 order by last desc limit 1), 0), 'dailyBest', coalesce((select max(size) from chains), 0),
    'today', coalesce((select jsonb_agg(jsonb_build_object('game', game, 'outcome', outcome, 'seconds', seconds)) from public.game_solos where user_id = p_user and daily = p_today and finished_at is not null), '[]'::jsonb),
    'tallies', coalesce((select jsonb_agg(jsonb_build_object('game', t.game, 'played', t.played, 'wins', t.wins, 'draws', t.draws, 'points', t.points, 'best', t.best, 'hard', t.hard, 'friends', t.friends, 'streak', coalesce((select max(size) from runs where runs.game = t.game), 0)))
      from (select game, count(*) as played, count(*) filter (where outcome = 'win') as wins, count(*) filter (where outcome = 'draw') as draws, sum(points) as points, min(seconds) filter (where outcome = 'win') as best,
        count(*) filter (where outcome = 'win' and level = 3) as hard, count(*) filter (where outcome = 'win' and versus = 'friends') as friends from mine group by game) t), '[]'::jsonb));
$$;

/* Posiciones entre una persona y sus amistades. */
create or replace function public.game_board(p_user uuid, p_game text, p_week boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('person', public.social_person(x.person), 'points', x.points, 'wins', x.wins, 'played', x.played, 'me', x.person = p_user) order by x.points desc, x.wins desc, x.played), '[]'::jsonb) from (
    select f.person, coalesce(sum(r.points), 0) as points, count(r.id) filter (where r.outcome = 'win') as wins, count(r.id) as played
    from (select person from public.game_friends(p_user) union select p_user) f left join public.game_results r on r.user_id = f.person and (p_game is null or r.game = p_game) and (not p_week or r.created_at > now() - interval '7 days')
    group by f.person having count(r.id) > 0 or f.person = p_user order by 2 desc limit 50) x;
$$;

/* Quién resolvió el reto de ese día y en cuánto tiempo. */
create or replace function public.game_daily_board(p_user uuid, p_game text, p_day date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('person', public.social_person(s.user_id), 'seconds', s.seconds, 'hints', s.hints, 'points', s.points, 'me', s.user_id = p_user) order by s.hints, s.seconds), '[]'::jsonb)
  from public.game_solos s where s.game = p_game and s.daily = p_day and s.outcome = 'win' and (s.user_id = p_user or s.user_id in (select person from public.game_friends(p_user)));
$$;

do $$
declare v_table text; v_function regprocedure;
begin
  foreach v_table in array array['game_solos', 'game_matches', 'game_seats', 'game_results'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from anon, authenticated', v_table);
    execute format('grant select, insert, update, delete on public.%I to service_role', v_table);
  end loop;
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'game\_%' or proname = 'social_quiet_group') loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
