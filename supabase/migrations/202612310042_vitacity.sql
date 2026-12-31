-- VITACITY: salas con código, ficha y «listo» por lugar, y estadísticas propias.
-- No borra nada y se puede ejecutar más de una vez.

do $$
declare v_table text; v_name text;
begin
  foreach v_table in array array['game_solos', 'game_matches'] loop
    for v_name in select conname from pg_constraint where conrelid = ('public.' || v_table)::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%checkers%' loop
      execute format('alter table public.%I drop constraint %I', v_table, v_name);
    end loop;
  end loop;
  alter table public.game_solos add constraint game_solos_game_check check (game in ('chess', 'checkers', 'stars', 'line', 'domino', 'cards', 'blackjack', 'poker', 'city', 'sudoku', 'crossword'));
  alter table public.game_matches add constraint game_matches_game_check check (game in ('chess', 'checkers', 'stars', 'line', 'domino', 'cards', 'blackjack', 'poker', 'city'));
end $$;

alter table public.game_matches add column if not exists code text check (code ~ '^[A-Z2-9]{6}$');
create unique index if not exists game_matches_code_idx on public.game_matches (code) where status = 'waiting' and code is not null;
alter table public.game_seats add column if not exists look text check (char_length(look) <= 20);
alter table public.game_seats add column if not exists ready boolean not null default false;

-- Lo que hizo cada persona en cada partida de VITACITY, una sola vez.
create table if not exists public.game_city_results (
  user_id uuid not null references public.social_profiles (user_id) on delete cascade,
  source uuid not null,
  rounds smallint not null,
  seats smallint not null,
  outcome text not null check (outcome in ('win', 'draw', 'loss')),
  surrendered boolean not null default false,
  bought integer not null default 0,
  worth integer not null default 0,
  trades integer not null default 0,
  pots integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, source)
);

create or replace function public.game_city_keep(p_user uuid, p_source uuid, p_city jsonb, p_outcome text) returns void
language sql security definer set search_path = public as $$
  insert into public.game_city_results (user_id, source, rounds, seats, outcome, surrendered, bought, worth, trades, pots)
  select p_user, p_source, (p_city->>'rounds')::smallint, (p_city->>'seats')::smallint, p_outcome, coalesce((p_city->>'surrendered')::boolean, false), (p_city->>'bought')::integer, (p_city->>'worth')::integer, (p_city->>'trades')::integer, (p_city->>'pots')::integer
  where p_city is not null on conflict do nothing;
$$;
create or replace function public.game_city_stats(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('played', count(*), 'won', count(*) filter (where outcome = 'win'), 'surrendered', count(*) filter (where surrendered), 'completed', count(*) filter (where not surrendered),
    'express', count(*) filter (where outcome = 'win' and rounds = 12), 'classic', count(*) filter (where outcome = 'win' and rounds = 24),
    'bought', coalesce(sum(bought), 0), 'worth', coalesce(max(worth), 0), 'trades', coalesce(sum(trades), 0), 'pots', coalesce(sum(pots), 0),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('at', r.created_at, 'rounds', r.rounds, 'seats', r.seats, 'outcome', r.outcome, 'surrendered', r.surrendered, 'worth', r.worth) order by r.created_at desc) from (select * from public.game_city_results where user_id = p_user order by created_at desc limit 10) r), '[]'::jsonb))
  from public.game_city_results where user_id = p_user;
$$;

/* En las mesas con fichas y en VITACITY, un lugar que se deja se queda vacío; en los demás lo toma un bot. */
create or replace function public.game_match_json(p_user uuid, p_id uuid, p_full boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', m.id, 'game', m.game, 'goal', m.goal, 'stake', m.stake, 'status', m.status, 'version', m.version, 'turn', m.turn, 'turnAt', m.turn_at, 'createdAt', m.created_at, 'endedAt', m.ended_at, 'result', m.result, 'hosting', m.host = p_user,
      'code', case when m.status = 'waiting' then m.code end,
      'mine', (select seat from public.game_seats where match_id = m.id and user_id = p_user),
      'seats', (select jsonb_agg(jsonb_build_object('seat', s.seat, 'person', case when s.user_id is not null then public.social_person(s.user_id) end, 'bot', case when s.user_id is null or (s.status = 'left' and not public.game_casino(m.game) and m.game <> 'city') then coalesce(s.bot, 2) end, 'status', s.status, 'points', s.points, 'look', s.look, 'ready', s.ready,
        'here', coalesce(s.seen_at > now() - interval '25 seconds', false), 'idle', coalesce(floor(extract(epoch from now() - s.seen_at)), 999999)) order by s.seat) from public.game_seats s where s.match_id = m.id))
    || case when p_full then jsonb_build_object('state', m.state, 'seed', m.seed) else '{}'::jsonb end
  from public.game_matches m where m.id = p_id;
$$;

/* Sienta bots en los lugares libres; `p_bots` trae el nivel de cada uno. */
create or replace function public.game_room_bots(p_id uuid, p_bots integer[]) returns void
language plpgsql security definer set search_path = public as $$
declare v_level integer; v_next integer;
begin
  if exists (select 1 from unnest(p_bots) level where level not between 1 and 3) then raise exception 'GAME_PEOPLE'; end if;
  delete from public.game_seats where match_id = p_id and user_id is null;
  if (select count(*) from public.game_seats where match_id = p_id and status <> 'left') + cardinality(p_bots) > 4 then raise exception 'GAME_FULL'; end if;
  select coalesce(max(seat), -1) into v_next from public.game_seats where match_id = p_id;
  foreach v_level in array p_bots loop v_next := v_next + 1; insert into public.game_seats (match_id, seat, bot, status, ready) values (p_id, v_next, v_level, 'joined', true); end loop;
end $$;
/* Guarda un lugar para una amistad. Si la sala está llena de bots, se quita uno. */
create or replace function public.game_room_seat(p_id uuid, p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.game_seats where match_id = p_id and user_id = p_user and status <> 'left') then return; end if;
  if (select count(*) from public.game_seats where match_id = p_id and status <> 'left') >= 4 then
    delete from public.game_seats where match_id = p_id and seat = (select max(seat) from public.game_seats where match_id = p_id and user_id is null);
    if not found then raise exception 'GAME_FULL'; end if;
  end if;
  update public.game_seats set status = p_status, ready = false, seen_at = case when p_status = 'joined' then now() end where match_id = p_id and user_id = p_user;
  if not found then insert into public.game_seats (match_id, seat, user_id, status, seen_at) values (p_id, (select coalesce(max(seat), -1) + 1 from public.game_seats where match_id = p_id), p_user, p_status, case when p_status = 'joined' then now() end); end if;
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
  foreach v_person in array p_people loop perform public.game_room_seat(p_id, v_person, 'invited'); perform public.social_notify(v_person, p_user, 'game_invite', p_id, 'city'); end loop;
  perform public.game_room_bots(p_id, p_bots);
  perform public.game_signal(p_id, p_user);
  return public.game_match_json(p_user, p_id, false);
end $$;

/* Entrar con el código. La misma cuenta nunca ocupa dos lugares. */
create or replace function public.game_room_join(p_user uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches;
begin
  perform public.social_require_profile(p_user);
  select * into v_match from public.game_matches where code = p_code and status = 'waiting' for update;
  if v_match.id is null or exists (select 1 from public.game_seats where match_id = v_match.id and user_id is not null and status = 'joined' and public.social_blocked(user_id, p_user)) then raise exception 'GAME_CODE'; end if;
  perform public.game_room_seat(v_match.id, p_user, 'joined');
  update public.game_seats set status = 'joined', seen_at = now() where match_id = v_match.id and user_id = p_user;
  update public.game_matches set version = version + 1 where id = v_match.id;
  perform public.game_signal(v_match.id, p_user);
  return public.game_match_json(p_user, v_match.id, false);
end $$;

/* Cambios en la sala de espera. Cada quien elige su ficha y avisa si está listo; lo demás lo decide quien la abrió. */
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
        perform public.social_notify(v_person, p_user, 'game_invite', p_id, 'city');
      end if;
    end if;
  end if;
  update public.game_matches set version = version + 1 where id = p_id;
  perform public.game_signal(p_id, p_user);
  return public.game_match_json(p_user, p_id, false);
end $$;

/* Igual que antes; en VITACITY la sala sigue abierta aunque alguien no pueda, mientras esté quien la abrió. */
create or replace function public.game_match_answer(p_user uuid, p_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches; v_before text;
begin
  if p_accept then perform public.social_require_profile(p_user); end if;
  select * into v_match from public.game_matches where id = p_id for update;
  select status into v_before from public.game_seats where match_id = p_id and user_id = p_user;
  if v_match.id is null or v_match.status <> 'waiting' or v_before is null or v_before = 'left' then raise exception 'GAME_NOT_FOUND'; end if;
  if p_accept and v_before <> 'joined' then perform public.game_require_adult(p_user, case when v_match.stake > 0 then 'poker' else v_match.game end); perform public.game_stake(p_user, p_id, v_match.stake); end if;
  update public.game_seats set status = case when p_accept then 'joined' else 'left' end, ready = ready and p_accept, seen_at = now() where match_id = p_id and user_id = p_user;
  if not p_accept then perform public.game_unstake(p_id, p_user); end if;
  -- Si quien invitó se va, o ya no queda nadie más, la mesa se levanta.
  if not p_accept and (v_match.host = p_user or (v_match.game <> 'city' and (select count(*) from public.game_seats where match_id = p_id and user_id is not null and status <> 'left') < 2)) then
    update public.game_matches set status = 'cancelled', ended_at = now(), version = version + 1 where id = p_id;
    perform public.game_unstake(p_id);
  end if;
  perform public.game_signal(p_id, p_user);
  return public.game_match_json(p_user, p_id, false);
end $$;

/* Igual que antes; además guarda lo que hizo cada quien en VITACITY. */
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
      perform public.game_city_keep(v_user, p_id, v_item->'city', v_item->>'outcome');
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

/* Alguien deja su lugar en una mesa con fichas o en VITACITY: en las mesas se lleva las que tiene. Los demás siguen. */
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
  perform public.game_city_keep(v_user, p_id, p_mine->'city', p_mine->>'outcome');
  if exists (select 1 from public.game_seats where match_id = p_id and user_id is not null and status = 'joined') then return public.game_match_save(p_id, p_version, p_state, p_turn, p_result, p_points); end if;
  update public.game_matches set status = 'cancelled', state = p_state, turn = -1, ended_at = now(), version = version + 1 where id = p_id;
  return true;
end $$;

alter table public.game_city_results enable row level security;
revoke all on public.game_city_results from anon, authenticated;
grant select, insert, update, delete on public.game_city_results to service_role;
do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'game\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
