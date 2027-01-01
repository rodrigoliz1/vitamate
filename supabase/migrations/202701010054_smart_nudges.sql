-- Avisos inteligentes: cada hora se elige, para cada persona, el mensaje que más le sirve y se manda a su teléfono.
-- No cambia ni borra nada existente y se puede ejecutar más de una vez.

-- 0 apagados, 1 suave, 2 activo, 3 constante. Lo elige cada quien en Ajustes y lo manda el teléfono.
-- Nace en 0: una versión de la app que todavía no permite apagarlos no los recibe.
alter table public.notification_devices add column if not exists nudges smallint not null default 0 check (nudges between 0 and 3);

-- Qué se mandó y si se abrió: así no se repite un texto y se baja el ritmo de lo que nadie abre. Se borra a los 90 días.
create table if not exists public.nudges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z_]{2,20}$'),
  variant smallint not null default 0,
  sent_at timestamptz not null default now(),
  opened_at timestamptz
);
create index if not exists nudges_user_idx on public.nudges (user_id, sent_at desc);
alter table public.nudges enable row level security;

-- Llave con la que la base llama a la API. Nace aquí y no sale de aquí.
create table if not exists public.nudge_keys (id boolean primary key default true check (id), key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));
alter table public.nudge_keys enable row level security;
insert into public.nudge_keys default values on conflict (id) do nothing;
create or replace function public.nudge_key_ok(p_key text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.nudge_keys where key = p_key and length(p_key) = 64);
$$;

/** Días seguidos hasta el último, de una lista de días. */
create or replace function public.nudge_streak(p_days date[]) returns integer language sql immutable set search_path = public as $$
  select count(*)::int from (select d, row_number() over (order by d desc) as n from (select distinct unnest(p_days) as d) x) y where d = (select max(z) from unnest(p_days) z) - (n - 1)::int;
$$;

/** A quién se le puede escribir en este momento y lo que hace falta para decidir. Nunca trae salud, mensajes ni nombres de otras personas. */
create or replace function public.nudge_people(p_now timestamptz default now(), p_limit integer default 300) returns jsonb
language sql stable security definer set search_path = public as $$
  with phones as (
    select distinct on (d.user_id) d.user_id, coalesce(z.name, 'America/Mexico_City') as zone, d.locale, d.nudges as level, d.last_seen_at
    from public.notification_devices d left join pg_timezone_names z on z.name = d.timezone
    where d.platform = 'ios' and d.active order by d.user_id, d.last_seen_at desc),
  awake as (
    select p.*, p_now at time zone p.zone as here, (p_now at time zone p.zone)::date as today,
      (select count(*) from public.nudges n where n.user_id = p.user_id and (n.sent_at at time zone p.zone)::date = (p_now at time zone p.zone)::date) as sent_today,
      greatest((select max(n.sent_at) from public.nudges n where n.user_id = p.user_id), (select c.sent_at from public.coach_followups c where c.user_id = p.user_id)) as last_sent
    from phones p where p.level > 0 and extract(hour from p_now at time zone p.zone) between 9 and 21 and p.last_seen_at > p_now - interval '120 days'),
  due as (
    select * from awake where sent_today < (array[1, 3, 5])[level] and (last_sent is null or last_sent < p_now - interval '150 minutes')
    order by last_sent nulls first, user_id limit p_limit)
  select coalesce(jsonb_agg(jsonb_build_object(
    'user', d.user_id, 'level', d.level, 'today', d.today, 'hour', extract(hour from d.here)::int,
    'locale', coalesce(p.locale, d.locale), 'name', nullif(trim(p.preferred_name), ''),
    'away', d.today - (d.last_seen_at at time zone d.zone)::date, 'seenHour', extract(hour from d.last_seen_at at time zone d.zone)::int, 'seenAgo', floor(extract(epoch from p_now - d.last_seen_at) / 3600)::int,
    'lingo', (select jsonb_build_object('away', d.today - max(e.day), 'streak', public.nudge_streak(array_agg(e.day)),
        'hour', (select extract(hour from l.created_at at time zone d.zone)::int from public.lingo_events l where l.user_id = d.user_id order by l.seq desc limit 1),
        'reminder', coalesce((select lp.data->>'reminder' from public.lingo_profiles lp where lp.user_id = d.user_id), '') <> '',
        'league', coalesce((select lp.ranked and lp.week_xp > 0 and lp.week = date_trunc('week', d.today)::date from public.lingo_profiles lp where lp.user_id = d.user_id), false))
      from public.lingo_events e where e.user_id = d.user_id and e.day > d.today - 400 and coalesce(e.payload->>'done', 'true') = 'true' having count(*) > 0),
    'learn', (select jsonb_build_object('away', d.today - max(e.day), 'streak', public.nudge_streak(array_agg(e.day)),
        'hour', (select extract(hour from l.created_at at time zone d.zone)::int from public.learn_events l where l.user_id = d.user_id order by l.seq desc limit 1),
        'reminder', coalesce((select lp.data->>'reminder' from public.learn_profiles lp where lp.user_id = d.user_id), '') <> '', 'league', false)
      from public.learn_events e where e.user_id = d.user_id and e.day > d.today - 400 having count(*) > 0),
    'turn', (select floor(extract(epoch from p_now - min(m.turn_at)) / 3600)::int from public.game_seats s join public.game_matches m on m.id = s.match_id
      where s.user_id = d.user_id and s.status = 'joined' and m.status = 'playing' and m.turn = s.seat and m.turn_at between p_now - interval '4 days' and p_now),
    'stories', (select count(*) from (select 1 from public.social_stories s where s.author <> d.user_id and s.created_at > p_now - interval '24 hours'
        and public.social_are_friends(d.user_id, s.author) and public.social_story_visible(d.user_id, s)
        and not exists (select 1 from public.social_story_views v where v.story_id = s.id and v.viewer = d.user_id) limit 20) x),
    'played', exists (select 1 from public.game_results g where g.user_id = d.user_id) or exists (select 1 from public.game_solos g where g.user_id = d.user_id),
    'ran', exists (select 1 from public.run_records r where r.user_id = d.user_id),
    'social', exists (select 1 from public.social_friendships f where d.user_id in (f.requester, f.addressee) and f.status = 'accepted'),
    'sent', (select coalesce(jsonb_agg(jsonb_build_object('kind', n.kind, 'variant', n.variant, 'days', d.today - (n.sent_at at time zone d.zone)::date, 'opened', n.opened_at is not null) order by n.sent_at desc), '[]'::jsonb)
      from (select * from public.nudges n where n.user_id = d.user_id and n.sent_at > p_now - interval '60 days' order by n.sent_at desc limit 80) n)
  )), '[]'::jsonb)
  from due d left join public.profiles p on p.id = d.user_id;
$$;

/** Aparta el aviso antes de mandarlo: aunque la tarea corra dos veces, sale uno. Regresa su identificador, o nada si ya hubo otro. */
create or replace function public.nudge_take(p_user uuid, p_kind text, p_variant integer, p_now timestamptz default now()) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('nudge:' || p_user, 0));
  if exists (select 1 from public.nudges where user_id = p_user and sent_at > p_now - interval '150 minutes') then return null; end if;
  insert into public.nudges (user_id, kind, variant, sent_at) values (p_user, p_kind, p_variant, p_now) returning id into v_id;
  return v_id;
end $$;
create or replace function public.nudge_opened(p_user uuid, p_id uuid) returns void language sql security definer set search_path = public as $$
  update public.nudges set opened_at = now() where id = p_id and user_id = p_user and opened_at is null;
$$;
create or replace function public.nudge_drop(p_id uuid) returns void language sql security definer set search_path = public as $$ delete from public.nudges where id = p_id; $$;
create or replace function public.nudge_clean() returns void language sql security definer set search_path = public as $$ delete from public.nudges where sent_at < now() - interval '90 days'; $$;

do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'nudge\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke all on public.nudges, public.nudge_keys from anon, authenticated;
grant select, insert, update, delete on public.nudges to service_role;

-- Cada hora, a los 7 minutos. La hora que cuenta es la de cada teléfono, y eso lo decide la función.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('vitamate-avisos', '7 * * * *', $job$select net.http_get(url := 'https://api.vitamate.mx/v1/notifications/tick', headers := jsonb_build_object('x-nudge-key', (select key from public.nudge_keys)), timeout_milliseconds := 55000)$job$);
  end if;
end $$;
