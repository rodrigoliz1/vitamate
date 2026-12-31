-- Perfil privado también para reels, fichas VITACOINS, mesas de blackjack y póker, y partidas de ajedrez guardadas.
-- Se puede ejecutar más de una vez.

-- ---------- Un perfil privado es privado, también en los reels ----------
-- «Todos» sólo significa todas las personas cuando el perfil es abierto; si no, es para amistades y seguidores.
create or replace function public.social_can_see(p_viewer uuid, p_author uuid, p_audience text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_viewer = p_author or (not public.social_blocked(p_viewer, p_author) and case
    when p_audience = 'archived' then false
    when p_audience = 'close' then public.social_are_friends(p_viewer, p_author) and exists (select 1 from public.social_close_friends where owner = p_author and person = p_viewer)
    else public.social_are_friends(p_viewer, p_author) or (p_audience in ('everyone', 'followers') and (
      exists (select 1 from public.social_profiles where user_id = p_author and is_open)
      or exists (select 1 from public.social_follows where follower = p_viewer and followee = p_author)))
  end);
$$;

create or replace function public.social_post_reach() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.audience = 'everyone' and not exists (select 1 from public.social_profiles where user_id = new.author and is_open) then new.audience := 'followers'; end if;
  return new;
end $$;
drop trigger if exists social_post_reach on public.social_posts;
create trigger social_post_reach before insert or update of audience on public.social_posts for each row execute function public.social_post_reach();

create or replace function public.social_profile_reach() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.is_open and not new.is_open then update public.social_posts set audience = 'followers' where author = new.user_id and audience = 'everyone'; end if;
  return new;
end $$;
drop trigger if exists social_profile_reach on public.social_profiles;
create trigger social_profile_reach after update of is_open on public.social_profiles for each row execute function public.social_profile_reach();

update public.social_posts p set audience = 'followers' where audience = 'everyone' and not exists (select 1 from public.social_profiles where user_id = p.author and is_open);

-- Las fotos que se mandan a VITACOACH tampoco se barren mientras sigan en la conversación.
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
    and not exists (select 1 from public.coach_messages where user_id = p_user and (metadata->'voice'->>'clip' = file or metadata->'photos' ? file))
    and not exists (select 1 from public.social_stories where author = p_user and file = any(public.social_story_files(photo, media)));
$$;

-- ---------- Tablas del ajedrez ----------
create table if not exists public.chess_games (
  id uuid not null,
  user_id uuid not null references public.social_profiles (user_id) on delete cascade,
  seat smallint not null check (seat in (0, 1)),
  rival text,
  level smallint,
  outcome text not null check (outcome in ('win', 'draw', 'loss')),
  reason text not null default '',
  moves jsonb not null,
  review jsonb,
  played_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists chess_games_user_idx on public.chess_games (user_id, played_at desc);
create table if not exists public.chess_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson text not null check (lesson ~ '^[a-z0-9-]{2,40}$'),
  done_at timestamptz not null default now(),
  primary key (user_id, lesson)
);

-- ---------- VITACOINS ----------
-- Fichas que se ganan cuidándose. No se compran, no se venden y no valen dinero. Cada movimiento queda escrito una sola vez.
create table if not exists public.coin_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  amount integer not null check (amount <> 0),
  reason text not null check (reason in ('welcome', 'visit', 'meal', 'workout', 'sleep', 'weight', 'puzzle', 'week', 'streak', 'chess', 'table_in', 'table_out', 'table_back')),
  ref text not null,
  created_at timestamptz not null default now(),
  unique (user_id, reason, ref)
);
create index if not exists coin_ledger_user_idx on public.coin_ledger (user_id, id desc);

create or replace function public.coin_balance(p_user uuid) returns integer
language sql stable security definer set search_path = public as $$ select coalesce(sum(amount), 0)::integer from public.coin_ledger where user_id = p_user; $$;

/* Escribe un movimiento si no estaba. Dos teléfonos a la vez no pueden gastar las mismas fichas. */
create or replace function public.coin_move(p_user uuid, p_amount integer, p_reason text, p_ref text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_amount = 0 then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('coins:' || p_user::text, 0));
  if exists (select 1 from public.coin_ledger where user_id = p_user and reason = p_reason and ref = p_ref) then return false; end if;
  if p_amount < 0 and public.coin_balance(p_user) + p_amount < 0 then raise exception 'COINS_SHORT'; end if;
  insert into public.coin_ledger (user_id, amount, reason, ref) values (p_user, p_amount, p_reason, p_ref);
  return true;
end $$;

/* Lo que hizo una persona ese día, contado de sus propios registros. Sólo cuenta lo que se anotó en estos días: no se puede llenar el pasado. */
create or replace function public.coin_facts(p_user uuid, p_today date, p_offset integer) returns jsonb
language sql stable security definer set search_path = public as $$
  with zone as (select make_interval(mins => greatest(-840, least(840, p_offset))) as away),
  week as (select date_trunc('week', p_today)::date as start)
  select jsonb_build_object(
    'meals', (select count(distinct meal_type) from public.meal_entries, zone where user_id = p_user and (occurred_at at time zone 'utc' + away)::date = p_today),
    'workouts', (select count(*) from public.workout_sessions, zone where user_id = p_user and completed_at is not null and coalesce(duration_seconds, 0) >= 300 and (completed_at at time zone 'utc' + away)::date = p_today),
    'sleep', exists (select 1 from public.sleep_entries, zone where user_id = p_user and (ended_at at time zone 'utc' + away)::date = p_today),
    'weight', exists (select 1 from public.weight_entries, zone, week where user_id = p_user and (recorded_at at time zone 'utc' + away)::date between week.start and p_today),
    'puzzles', coalesce((select jsonb_agg(game) from public.game_solos where user_id = p_user and daily = p_today and outcome = 'win'), '[]'::jsonb),
    'lessons', coalesce((select jsonb_agg(lesson) from public.chess_progress where user_id = p_user), '[]'::jsonb),
    'activeDays', (select count(distinct left(ref, 10)) from public.coin_ledger, week where user_id = p_user and reason in ('meal', 'workout') and left(ref, 10) between week.start::text and p_today::text),
    'visits', (select count(*) from (select left(ref, 10)::date as day, row_number() over (order by ref desc) as place from public.coin_ledger where user_id = p_user and reason = 'visit' and ref <= p_today::text) v where day = p_today - (place::integer - 1)));
$$;
create or replace function public.coin_earn(p_user uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_item jsonb; v_new jsonb := '[]'::jsonb;
begin
  for v_item in select * from jsonb_array_elements(p_items) loop
    if (v_item->>'amount')::integer > 0 and v_item->>'reason' not like 'table%' and public.coin_move(p_user, (v_item->>'amount')::integer, v_item->>'reason', v_item->>'ref') then v_new := v_new || v_item; end if;
  end loop;
  return v_new;
end $$;
create or replace function public.coin_home(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('balance', public.coin_balance(p_user), 'adult', public.social_adult(p_user),
    'tables', (select count(*) filter (where reason = 'table_in') - count(*) filter (where reason = 'table_back') from public.coin_ledger where user_id = p_user and reason like 'table%' and created_at > now() - interval '24 hours'),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'amount', amount, 'reason', reason, 'ref', ref, 'at', created_at) order by id desc) from (select * from public.coin_ledger where user_id = p_user order by id desc limit 60) x), '[]'::jsonb));
$$;

-- ---------- Ajedrez: partidas guardadas y lecciones ----------
/* Se guardan las últimas cien; con menos de seis jugadas no hay nada que repasar. */
create or replace function public.chess_keep(p_user uuid, p_id uuid, p_seat integer, p_rival text, p_level integer, p_outcome text, p_reason text, p_moves jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_moves is null or jsonb_typeof(p_moves) <> 'array' or jsonb_array_length(p_moves) < 6 then return; end if;
  insert into public.chess_games (id, user_id, seat, rival, level, outcome, reason, moves) values (p_id, p_user, p_seat, p_rival, p_level, p_outcome, coalesce(p_reason, ''), p_moves) on conflict do nothing;
  delete from public.chess_games where user_id = p_user and id in (select id from public.chess_games where user_id = p_user order by played_at desc offset 100);
end $$;
create or replace function public.chess_mine(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'games', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'seat', seat, 'rival', rival, 'level', level, 'outcome', outcome, 'reason', reason, 'moves', moves, 'review', review, 'at', played_at) order by played_at desc) from (select * from public.chess_games where user_id = p_user order by played_at desc limit 40) x), '[]'::jsonb),
    'lessons', coalesce((select jsonb_agg(lesson) from public.chess_progress where user_id = p_user), '[]'::jsonb));
$$;
create or replace function public.chess_review(p_user uuid, p_id uuid, p_review jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin update public.chess_games set review = p_review where user_id = p_user and id = p_id; return found; end $$;
create or replace function public.chess_learned(p_user uuid, p_lesson text) returns void
language sql security definer set search_path = public as $$ insert into public.chess_progress (user_id, lesson) values (p_user, p_lesson) on conflict do nothing; $$;

-- ---------- Mesas con fichas ----------
do $$
declare v_table text; v_name text;
begin
  foreach v_table in array array['game_solos', 'game_matches'] loop
    for v_name in select conname from pg_constraint where conrelid = ('public.' || v_table)::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%checkers%' loop
      execute format('alter table public.%I drop constraint %I', v_table, v_name);
    end loop;
  end loop;
  alter table public.game_solos add constraint game_solos_game_check check (game in ('chess', 'checkers', 'stars', 'line', 'domino', 'cards', 'blackjack', 'poker', 'sudoku', 'crossword'));
  alter table public.game_matches add constraint game_matches_game_check check (game in ('chess', 'checkers', 'stars', 'line', 'domino', 'cards', 'blackjack', 'poker'));
end $$;
-- Con cuántas VITACOINS se sentó cada quien. Cero es una mesa de prueba.
alter table public.game_matches add column if not exists stake integer not null default 0 check (stake between 0 and 1000);

create or replace function public.game_casino(p_game text) returns boolean language sql immutable set search_path = public as $$ select p_game in ('blackjack', 'poker'); $$;
create or replace function public.game_require_adult(p_user uuid, p_game text) returns void
language plpgsql stable security definer set search_path = public as $$
begin if public.game_casino(p_game) and not public.social_adult(p_user) then raise exception 'GAME_ADULTS'; end if; end $$;

/* Pone las fichas de entrada. Hay un máximo de mesas con VITACOINS al día. */
create or replace function public.game_stake(p_user uuid, p_match uuid, p_stake integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_stake = 0 then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('coins:' || p_user::text, 0));
  if (select count(*) filter (where reason = 'table_in') - count(*) filter (where reason = 'table_back') from public.coin_ledger where user_id = p_user and reason like 'table%' and created_at > now() - interval '24 hours') >= 10 then raise exception 'COINS_TABLES'; end if;
  perform public.coin_move(p_user, -p_stake, 'table_in', p_match::text);
end $$;
/* Regresa la entrada a quienes la pusieron, si la mesa no llegó a jugarse. */
create or replace function public.game_unstake(p_match uuid, p_only uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_row record;
begin
  for v_row in select user_id, -amount as stake from public.coin_ledger where reason = 'table_in' and ref = p_match::text and (p_only is null or user_id = p_only) loop
    perform public.coin_move(v_row.user_id, v_row.stake, 'table_back', p_match::text);
  end loop;
end $$;
/* Una mesa abandonada se cierra y cada quien recupera lo que tenía, también lo que estaba apostado. */
create or replace function public.game_table_close(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches; v_seat record;
begin
  select * into v_match from public.game_matches where id = p_id and status = 'playing' and stake > 0 for update;
  if v_match.id is null then return; end if;
  for v_seat in select seat, user_id from public.game_seats where match_id = p_id and user_id is not null and status = 'joined' loop
    perform public.coin_move(v_seat.user_id, floor((v_match.state->'stacks'->>v_seat.seat)::numeric + (v_match.state->'total'->>v_seat.seat)::numeric)::integer, 'table_out', p_id::text);
  end loop;
  update public.game_matches set status = 'cancelled', ended_at = now(), version = version + 1 where id = p_id;
end $$;

create or replace function public.game_solo_start(p_user uuid, p_game text, p_level integer, p_seats integer, p_goal integer, p_seed bigint, p_language text, p_daily date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.game_solos;
begin
  perform public.social_require_profile(p_user);
  perform public.game_require_adult(p_user, p_game);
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

create or replace function public.game_solo_finish(p_user uuid, p_id uuid, p_outcome text, p_points integer, p_hints integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.game_solos; v_points integer; v_seconds integer; v_bot boolean;
begin
  select * into v_row from public.game_solos where id = p_id and user_id = p_user for update;
  if v_row.id is null then raise exception 'GAME_NOT_FOUND'; end if;
  if v_row.finished_at is null then
    v_seconds := greatest(1, floor(extract(epoch from now() - v_row.started_at)));
    v_bot := v_row.seats > 1 or public.game_casino(v_row.game);
    v_points := public.game_record(p_user, p_id, v_row.game, case when v_bot then 'bot' else 'solo' end, v_row.level, p_outcome, p_points, case when not v_bot then v_seconds end, v_row.daily);
    update public.game_solos set finished_at = now(), outcome = p_outcome, seconds = v_seconds, hints = p_hints, points = v_points where id = p_id returning * into v_row;
  end if;
  return public.game_solo_json(v_row);
end $$;

create or replace function public.game_match_json(p_user uuid, p_id uuid, p_full boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', m.id, 'game', m.game, 'goal', m.goal, 'stake', m.stake, 'status', m.status, 'version', m.version, 'turn', m.turn, 'turnAt', m.turn_at, 'createdAt', m.created_at, 'endedAt', m.ended_at, 'result', m.result, 'hosting', m.host = p_user,
      'mine', (select seat from public.game_seats where match_id = m.id and user_id = p_user),
      'seats', (select jsonb_agg(jsonb_build_object('seat', s.seat, 'person', case when s.user_id is not null then public.social_person(s.user_id) end, 'bot', case when s.user_id is null or (s.status = 'left' and not public.game_casino(m.game)) then coalesce(s.bot, 2) end, 'status', s.status, 'points', s.points,
        'here', coalesce(s.seen_at > now() - interval '25 seconds', false), 'idle', coalesce(floor(extract(epoch from now() - s.seen_at)), 999999)) order by s.seat) from public.game_seats s where s.match_id = m.id))
    || case when p_full then jsonb_build_object('state', m.state, 'seed', m.seed) else '{}'::jsonb end
  from public.game_matches m where m.id = p_id;
$$;

/* En las mesas con fichas se puede jugar sin amistades: contra la casa o con bots. */
drop function if exists public.game_match_create(uuid, uuid, text, uuid[], integer, integer, integer, bigint);
create or replace function public.game_match_create(p_user uuid, p_id uuid, p_game text, p_people uuid[], p_bots integer, p_level integer, p_goal integer, p_seed bigint, p_stake integer default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_people uuid[]; v_person uuid; v_seat integer := 0; v_total integer; v_casino boolean := public.game_casino(p_game);
begin
  perform public.social_require_profile(p_user);
  if exists (select 1 from public.game_matches where id = p_id) then
    if not exists (select 1 from public.game_matches where id = p_id and host = p_user) then raise exception 'GAME_NOT_FOUND'; end if;
    return public.game_match_json(p_user, p_id, false);
  end if;
  perform public.game_require_adult(p_user, p_game);
  select coalesce(array_agg(distinct person), '{}') into v_people from unnest(p_people) person where person <> p_user;
  v_total := 1 + cardinality(v_people) + p_bots;
  if v_total > (case when v_casino or p_game in ('domino', 'cards') then 5 else 2 end) or (cardinality(v_people) = 0 and not v_casino) or (p_game = 'poker' and v_total < 2) or (p_game = 'blackjack' and p_bots > 0) or (p_stake > 0 and not v_casino) then raise exception 'GAME_PEOPLE'; end if;
  if exists (select 1 from unnest(v_people) person where person not in (select f.person from public.game_friends(p_user) f)) then raise exception 'GAME_PEOPLE'; end if;
  if (select count(*) from public.game_matches where host = p_user and status = 'waiting') >= 10 or (select count(*) from public.game_matches where host = p_user and created_at > now() - interval '24 hours') >= 60 then raise exception 'GAME_LIMIT'; end if;
  perform public.game_stake(p_user, p_id, p_stake);
  insert into public.game_matches (id, host, game, goal, seed, stake) values (p_id, p_user, p_game, p_goal, p_seed, p_stake);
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

create or replace function public.game_match_answer(p_user uuid, p_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches; v_before text;
begin
  if p_accept then perform public.social_require_profile(p_user); end if;
  select * into v_match from public.game_matches where id = p_id for update;
  select status into v_before from public.game_seats where match_id = p_id and user_id = p_user;
  if v_match.id is null or v_match.status <> 'waiting' or v_before is null or v_before = 'left' then raise exception 'GAME_NOT_FOUND'; end if;
  if p_accept and v_before <> 'joined' then perform public.game_require_adult(p_user, v_match.game); perform public.game_stake(p_user, p_id, v_match.stake); end if;
  update public.game_seats set status = case when p_accept then 'joined' else 'left' end, seen_at = now() where match_id = p_id and user_id = p_user;
  if not p_accept then perform public.game_unstake(p_id, p_user); end if;
  -- Si quien invitó se va, o ya no queda nadie más, la mesa se levanta.
  if not p_accept and (v_match.host = p_user or (select count(*) from public.game_seats where match_id = p_id and user_id is not null and status <> 'left') < 2) then
    update public.game_matches set status = 'cancelled', ended_at = now(), version = version + 1 where id = p_id;
    perform public.game_unstake(p_id);
  end if;
  perform public.game_signal(p_id, p_user);
  return public.game_match_json(p_user, p_id, false);
end $$;

/* Guarda una jugada si nadie jugó antes. Al terminar, reparte los puntos que calculó el servidor y paga las fichas de cada quien. */
create or replace function public.game_match_save(p_id uuid, p_version integer, p_state jsonb, p_turn integer, p_result jsonb, p_points jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches; v_item jsonb; v_user uuid; v_versus text; v_other uuid;
begin
  update public.game_matches set state = p_state, turn = p_turn, turn_at = now(), version = version + 1, result = p_result, status = case when p_result is null then status else 'done' end, ended_at = case when p_result is null then null else now() end
    where id = p_id and version = p_version and status = 'playing' returning * into v_match;
  if v_match.id is null then return false; end if;
  if p_result is null then perform public.game_call_turn(p_id);
  else
    v_versus := case when (select count(*) from public.game_seats where match_id = p_id and user_id is not null) > 1 then 'friends' else 'bot' end;
    for v_item in select * from jsonb_array_elements(p_points) loop
      select user_id into v_user from public.game_seats where match_id = p_id and seat = (v_item->>'seat')::integer and status = 'joined';
      if v_user is null then continue; end if;
      if v_match.stake > 0 then perform public.coin_move(v_user, coalesce((v_item->>'chips')::integer, 0), 'table_out', p_id::text); end if;
      update public.game_seats set points = public.game_record(v_user, p_id, v_match.game, v_versus, null, v_item->>'outcome', (v_item->>'points')::integer, null, null) where match_id = p_id and user_id = v_user;
      select user_id into v_other from public.game_seats where match_id = p_id and user_id is not null and user_id <> v_user order by seen_at desc nulls last limit 1;
      if v_match.game = 'chess' then perform public.chess_keep(v_user, p_id, (v_item->>'seat')::integer, case when v_other is not null then public.social_person(v_other)->>'name' end, null, v_item->>'outcome', p_result->>'reason', p_state->'log'); end if;
      if v_other is not null and (select seen_at is null or seen_at < now() - interval '30 seconds' from public.game_seats where match_id = p_id and user_id = v_user) then
        perform public.social_notify(v_user, v_other, 'game_over', p_id, v_match.game || ':' || (v_item->>'outcome'));
      end if;
    end loop;
  end if;
  perform public.game_signal(p_id);
  return true;
end $$;

/* Alguien se levanta de una mesa con fichas: se lleva las que tiene y los demás siguen. */
create or replace function public.game_table_leave(p_id uuid, p_version integer, p_seat integer, p_state jsonb, p_turn integer, p_result jsonb, p_points jsonb, p_mine jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches; v_user uuid;
begin
  select * into v_match from public.game_matches where id = p_id and version = p_version and status = 'playing' for update;
  if v_match.id is null then return false; end if;
  update public.game_seats set status = 'left', points = (p_mine->>'points')::integer where match_id = p_id and seat = p_seat and status = 'joined' returning user_id into v_user;
  if v_user is null then return false; end if;
  if v_match.stake > 0 then perform public.coin_move(v_user, coalesce((p_mine->>'chips')::integer, 0), 'table_out', p_id::text); end if;
  perform public.game_record(v_user, p_id, v_match.game, case when (select count(*) from public.game_seats where match_id = p_id and user_id is not null) > 1 then 'friends' else 'bot' end, null, p_mine->>'outcome', (p_mine->>'points')::integer, null, null);
  if exists (select 1 from public.game_seats where match_id = p_id and user_id is not null and status = 'joined') then return public.game_match_save(p_id, p_version, p_state, p_turn, p_result, p_points); end if;
  update public.game_matches set status = 'cancelled', state = p_state, turn = -1, ended_at = now(), version = version + 1 where id = p_id;
  return true;
end $$;

create or replace function public.game_matches_mine(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  for v_id in select id from public.game_matches where status = 'waiting' and created_at < now() - interval '7 days' for update skip locked loop
    update public.game_matches set status = 'cancelled', ended_at = now(), version = version + 1 where id = v_id;
    perform public.game_unstake(v_id);
  end loop;
  -- Las fichas de una mesa olvidada no se quedan atoradas.
  for v_id in select id from public.game_matches where status = 'playing' and stake > 0 and turn_at < now() - interval '3 days' loop perform public.game_table_close(v_id); end loop;
  delete from public.game_matches where ended_at < now() - interval '30 days';
  return coalesce((select jsonb_agg(public.game_match_json(p_user, x.id, false) order by x.live desc, x.turn_at desc) from (
    select m.id, m.turn_at, m.status in ('waiting', 'playing') as live from public.game_matches m join public.game_seats s on s.match_id = m.id
    where s.user_id = p_user and s.status <> 'left' and (m.status in ('waiting', 'playing') or (m.status = 'done' and m.ended_at > now() - interval '3 days')) order by 3 desc, m.turn_at desc limit 30) x), '[]'::jsonb);
end $$;

do $$
declare v_table text; v_function regprocedure;
begin
  foreach v_table in array array['coin_ledger', 'chess_games', 'chess_progress'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from anon, authenticated', v_table);
    execute format('grant select, insert, update, delete on public.%I to service_role', v_table);
  end loop;
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'game\_%' or proname like 'coin\_%' or proname like 'chess\_%' or proname in ('social_can_see', 'social_post_reach', 'social_profile_reach', 'social_unused_files')) loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
