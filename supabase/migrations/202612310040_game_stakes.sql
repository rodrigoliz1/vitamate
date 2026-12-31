-- Apostar VITACOINS entre amistades en cualquier juego, y mesas de póker de hasta siete lugares.
-- Se puede ejecutar más de una vez.

do $$
declare v_name text;
begin
  for v_name in select conname from pg_constraint where conrelid = 'public.game_solos'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%seats%' loop
    execute format('alter table public.game_solos drop constraint %I', v_name);
  end loop;
  alter table public.game_solos add constraint game_solos_seats_check check (seats between 1 and 7);
end $$;

/* Fuera de las mesas con fichas, todas las personas ponen lo mismo y quien gana se lleva el bote. Con apuesta no juegan bots. */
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
  if p_accept and v_before <> 'joined' then perform public.game_require_adult(p_user, case when v_match.stake > 0 then 'poker' else v_match.game end); perform public.game_stake(p_user, p_id, v_match.stake); end if;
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

/*
 * Una mesa abandonada se cierra. En blackjack y póker cada quien recupera lo que tenía, también lo que estaba apostado.
 * En los demás juegos el bote se reparte entre quienes no dejaron esperando.
 */
create or replace function public.game_table_close(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_match public.game_matches; v_seat record; v_pot integer; v_takers uuid[]; v_index integer;
begin
  select * into v_match from public.game_matches where id = p_id and status = 'playing' and stake > 0 for update;
  if v_match.id is null then return; end if;
  if public.game_casino(v_match.game) then
    for v_seat in select seat, user_id from public.game_seats where match_id = p_id and user_id is not null and status = 'joined' loop
      perform public.coin_move(v_seat.user_id, floor((v_match.state->'stacks'->>v_seat.seat)::numeric + (v_match.state->'total'->>v_seat.seat)::numeric)::integer, 'table_out', p_id::text);
    end loop;
  else
    select count(*) * v_match.stake into v_pot from public.game_seats where match_id = p_id and user_id is not null;
    v_takers := array(select user_id from public.game_seats where match_id = p_id and user_id is not null and status = 'joined' and seat <> v_match.turn order by seat);
    if cardinality(v_takers) = 0 then v_takers := array(select user_id from public.game_seats where match_id = p_id and user_id is not null and status = 'joined' order by seat); end if;
    for v_index in 1..cardinality(v_takers) loop
      perform public.coin_move(v_takers[v_index], v_pot / cardinality(v_takers) + case when v_index <= v_pot % cardinality(v_takers) then 1 else 0 end, 'table_out', p_id::text);
    end loop;
  end if;
  update public.game_matches set status = 'cancelled', ended_at = now(), version = version + 1 where id = p_id;
end $$;

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in ('game_match_create', 'game_match_answer', 'game_table_close') loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
