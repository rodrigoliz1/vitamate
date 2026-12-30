-- Correcciones de la auditoría: minutos de llamada, devoluciones, avisos de cobro, edad en Conocer gente y consultas lentas.

-- 1. Llamadas con VITACOACH -------------------------------------------------
-- Una llamada abandonada se cobra hasta el último latido más un margen corto, nunca de más.
create or replace function public.voice_finalize_stale(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_call public.voice_call_sessions%rowtype; v_used integer; v_monthly integer; v_extra integer;
begin
  select * into v_call from public.voice_call_sessions
  where user_id = p_user_id and status in ('reserved', 'active') for update;
  if not found then return; end if;
  if v_call.status = 'reserved' and v_call.expires_at <= now() then
    update public.voice_call_sessions set status = 'canceled', ended_at = now() where id = v_call.id;
  elsif v_call.status = 'active' and coalesce(v_call.last_heartbeat_at, v_call.started_at) < now() - interval '90 seconds' then
    v_used := least(v_call.reserved_seconds, greatest(0, extract(epoch from (coalesce(v_call.last_heartbeat_at, v_call.started_at) + interval '30 seconds' - v_call.started_at))::integer));
    select monthly_seconds, extra_seconds into v_monthly, v_extra from public.voice_consume_seconds(p_user_id, v_used);
    update public.voice_call_sessions set status = 'completed', consumed_seconds = v_monthly + v_extra,
      monthly_consumed_seconds = v_monthly, extra_consumed_seconds = v_extra,
      ended_at = coalesce(v_call.last_heartbeat_at, now()) where id = v_call.id;
  end if;
end;
$$;

-- Colgar tarde (sin red, teléfono apagado) no cobra el tiempo en que ya no había llamada.
create or replace function public.complete_voice_call(p_user_id uuid, p_call_id uuid)
returns table(consumed_seconds integer, monthly_consumed_seconds integer, extra_consumed_seconds integer)
language plpgsql security definer set search_path = public as $$
declare v_call public.voice_call_sessions%rowtype; v_used integer; v_monthly integer := 0; v_extra integer := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 7341));
  select * into v_call from public.voice_call_sessions where id = p_call_id and user_id = p_user_id for update;
  if not found then raise exception using errcode = 'P0001', message = 'VOICE_CALL_NOT_FOUND'; end if;
  if v_call.status in ('completed', 'canceled') then
    return query select v_call.consumed_seconds, v_call.monthly_consumed_seconds, v_call.extra_consumed_seconds; return;
  end if;
  if v_call.status = 'active' then
    v_used := least(v_call.reserved_seconds, greatest(0, extract(epoch from (least(now(), coalesce(v_call.last_heartbeat_at, v_call.started_at) + interval '90 seconds') - v_call.started_at))::integer));
    select monthly_seconds, extra_seconds into v_monthly, v_extra from public.voice_consume_seconds(p_user_id, v_used);
  end if;
  update public.voice_call_sessions set status = case when v_call.status = 'active' then 'completed' else 'canceled' end,
    consumed_seconds = v_monthly + v_extra, monthly_consumed_seconds = v_monthly,
    extra_consumed_seconds = v_extra, ended_at = now(), last_heartbeat_at = coalesce(last_heartbeat_at, now())
  where id = p_call_id;
  return query select v_monthly + v_extra, v_monthly, v_extra;
end;
$$;

-- Cada permiso de llamada sirve aunque el teléfono diga que no conectó: los intentos sin consumo tienen tope diario.
create or replace function public.reserve_voice_call(p_user_id uuid)
returns table(call_session_id uuid, max_duration_seconds integer)
language plpgsql security definer set search_path = public as $$
declare v_available integer; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 7341));
  perform public.voice_rollover_account(p_user_id);
  perform public.voice_finalize_stale(p_user_id);
  if exists (select 1 from public.voice_call_sessions where user_id = p_user_id and status in ('reserved', 'active')) then
    raise exception using errcode = 'P0001', message = 'VOICE_CALL_ALREADY_OPEN';
  end if;
  if (select count(*) from public.voice_call_sessions c where c.user_id = p_user_id and c.created_at > now() - interval '24 hours' and c.consumed_seconds < 45) >= 8 then
    raise exception using errcode = 'P0001', message = 'VOICE_TOO_MANY_ATTEMPTS';
  end if;
  select greatest(monthly_allowance_seconds - monthly_used_seconds, 0) + extra_balance_seconds
    into v_available from public.voice_credit_accounts where user_id = p_user_id for update;
  if coalesce(v_available, 0) <= 0 then
    raise exception using errcode = 'P0001', message = 'VOICE_CREDITS_EXHAUSTED';
  end if;
  insert into public.voice_call_sessions (user_id, reserved_seconds)
  values (p_user_id, v_available) returning id into v_id;
  return query select v_id, v_available;
end;
$$;

-- Un paquete devuelto se descuenta una sola vez y nunca deja saldo negativo.
alter table public.voice_credit_purchases add column if not exists refunded_at timestamptz;
create or replace function public.revoke_voice_credit(p_provider text, p_reference text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_seconds integer;
begin
  update public.voice_credit_purchases set refunded_at = now()
  where provider = p_provider and provider_reference = p_reference and refunded_at is null returning user_id, seconds into v_user, v_seconds;
  if not found then return false; end if;
  update public.voice_credit_accounts set extra_balance_seconds = greatest(0, extra_balance_seconds - v_seconds), updated_at = now() where user_id = v_user;
  return true;
end;
$$;
revoke all on function public.revoke_voice_credit(text, text) from public, anon, authenticated;
grant execute on function public.revoke_voice_credit(text, text) to service_role;

-- 2. Avisos de cobro: sólo cuentan como atendidos al terminar ----------------
alter table public.stripe_webhook_events add column if not exists done_at timestamptz;
alter table public.apple_webhook_events add column if not exists done_at timestamptz;
update public.stripe_webhook_events set done_at = processed_at where done_at is null and processed_at < now() - interval '1 hour';
update public.apple_webhook_events set done_at = processed_at where done_at is null and processed_at < now() - interval '1 hour';

-- 3. Consultas que crecían con toda la base ----------------------------------
create index if not exists social_messages_sender_idx on public.social_messages (sender, created_at desc);
-- [generado]
CREATE OR REPLACE FUNCTION public.social_chats(p_user uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with pairs as (
    -- Dos búsquedas por índice en vez de revisar los mensajes de todo el mundo.
    select other, max(normal) as normal from (
      select x.recipient as other, max(x.created_at) filter (where not x.temporary) as normal from public.social_messages x where x.sender = p_user and x.group_id is null group by 1
      union all
      select x.sender, max(x.created_at) filter (where not x.temporary) from public.social_messages x where x.recipient = p_user and x.group_id is null group by 1) sides
    group by 1),
  known as (
    select p.other, p.normal, s, public.social_fleeting(p_user, p.other) as fleeting,
      (select m.id from public.social_messages m where least(m.sender, m.recipient) = least(p_user, p.other) and greatest(m.sender, m.recipient) = greatest(p_user, p.other) and m.group_id is null
        and not m.temporary and m.created_at > coalesce(s.cleared_at, 'epoch') order by m.created_at desc limit 1) as last
    from pairs p left join public.social_chat_state s on s.user_id = p_user and s.other = p.other where not public.social_blocked(p_user, p.other)),
  people as (
    -- Lo temporal no se cuela en la lista: sólo se dice cuántos esperan.
    select greatest(m.created_at, (k.fleeting->>'at')::timestamptz) as at, jsonb_build_object('person', public.social_person(k.other), 'muted', coalesce((k.s).muted, false), 'fleeting', k.fleeting, 'streak', public.social_streak(p_user, k.other),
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
$function$;

CREATE OR REPLACE FUNCTION public.social_feed(p_user uuid, p_author uuid, p_before timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(public.social_post_json(p_user, id) order by created_at desc, id desc), '[]'::jsonb)
  from (select p.id, p.created_at from public.social_posts p
    where p.audience <> 'archived' and (p.hidden_at is null or p.author = p_user) and (p_before is null or p.created_at < p_before)
      and p.author = any (case when p_author is not null then array[p_author]
        else array(select followee from public.social_follows where follower = p_user) || p_user end)
      and public.social_can_see(p_user, p.author, p.audience)
      and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = p.id)
    order by p.created_at desc, p.id desc limit 20) page;
$function$;

-- 4. Conocer gente es sólo para mayores de edad ------------------------------
create or replace function public.social_profile_birthday(p_user uuid) returns date language plpgsql stable security definer set search_path = public as $$
begin
  return (select left(profile_data->'appSnapshot'->'profile'->>'dateOfBirth', 10)::date from public.profiles where id = p_user);
exception when others then return null; -- Una fecha mal escrita no es una fecha.
end $$;
revoke all on function public.social_profile_birthday(uuid) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.social_meet_save(p_user uuid, p_changes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_birthday date := coalesce((select birthday from public.social_meet where user_id = p_user), (p_changes->>'birthday')::date);
  v_old public.social_meet; v_lat numeric := round((p_changes->'zone'->>'lat')::numeric, 1); v_lng numeric := round((p_changes->'zone'->>'lng')::numeric, 1); v_moves integer;
  v_told date := public.social_profile_birthday(p_user);
begin
  perform public.social_require_profile(p_user);
  if v_birthday is null or v_birthday < current_date - interval '110 years' or v_birthday > current_date then raise exception 'MEET_ADULTS'; end if;
  -- La fecha del cuestionario también cuenta: no se entra declarando otra.
  if v_told is not null and public.social_age(v_told) < 18 then v_birthday := greatest(v_birthday, v_told); end if;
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
end $function$;

-- Quien ya estaba dentro con otra fecha deja de aparecer.
update public.social_meet m set active = false where m.active and public.social_profile_birthday(m.user_id) > current_date - interval '18 years';
