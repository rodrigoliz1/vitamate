-- Licencias de Premium por tiempo, de un solo pago. Van aparte de la suscripción: no renuevan y no la pisan.
create table if not exists public.premium_licenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (char_length(plan) between 3 and 40),
  months integer not null check (months between 1 and 24),
  amount integer not null check (amount > 0),
  currency text not null check (char_length(currency) = 3),
  stripe_session text not null unique,
  stripe_payment text unique,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists premium_licenses_user_idx on public.premium_licenses (user_id, ends_at desc);
alter table public.premium_licenses enable row level security;
revoke all on public.premium_licenses from anon, authenticated;
grant all on public.premium_licenses to service_role;

-- Suma el tiempo pagado. Empieza cuando termina lo que la persona ya tiene, para que no pierda días.
-- Repetir el mismo pago no suma otra vez.
create or replace function public.premium_license_grant(p_user uuid, p_plan text, p_months integer, p_amount integer, p_currency text, p_session text, p_payment text default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  starts timestamptz; ends timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('premium_license:' || p_user::text, 0));
  select ends_at into ends from public.premium_licenses where stripe_session = p_session;
  if found then return ends; end if;
  select greatest(now(),
    (select max(l.ends_at) from public.premium_licenses l where l.user_id = p_user and l.revoked_at is null),
    (select e.current_period_end from public.subscription_entitlements e where e.user_id = p_user and e.plan = 'premium' and e.status in ('trialing', 'active'))) into starts;
  ends := starts + make_interval(months => p_months);
  insert into public.premium_licenses (user_id, plan, months, amount, currency, stripe_session, stripe_payment, starts_at, ends_at)
  values (p_user, p_plan, p_months, p_amount, lower(p_currency), p_session, p_payment, starts, ends);
  return ends;
end $$;

-- Una devolución completa quita sólo ese tiempo; lo comprado después se recorre para no dejar huecos.
create or replace function public.premium_license_revoke(p_payment text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  one public.premium_licenses%rowtype; unused interval;
begin
  select * into one from public.premium_licenses where stripe_payment = p_payment;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('premium_license:' || one.user_id::text, 0));
  update public.premium_licenses set revoked_at = now() where id = one.id and revoked_at is null;
  if not found then return true; end if;
  unused := greatest(one.ends_at - greatest(one.starts_at, now()), interval '0');
  update public.premium_licenses set starts_at = starts_at - unused, ends_at = ends_at - unused
  where user_id = one.user_id and revoked_at is null and starts_at >= one.ends_at;
  return true;
end $$;

create or replace function public.premium_active(p_user uuid, p_now timestamptz default now()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.subscription_entitlements e where e.user_id = p_user and e.plan = 'premium' and e.status in ('trialing', 'active') and (e.current_period_end is null or e.current_period_end > p_now))
      or exists (select 1 from public.premium_licenses l where l.user_id = p_user and l.revoked_at is null and l.starts_at <= p_now and l.ends_at > p_now);
$$;

revoke all on function public.premium_license_grant(uuid, text, integer, integer, text, text, text) from public, anon, authenticated;
revoke all on function public.premium_license_revoke(text) from public, anon, authenticated;
revoke all on function public.premium_active(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.premium_license_grant(uuid, text, integer, integer, text, text, text) to service_role;
grant execute on function public.premium_license_revoke(text) to service_role;
grant execute on function public.premium_active(uuid, timestamptz) to service_role;

-- VITACOACH también le escribe a quien tiene licencia. Igual que en la 0050, salvo esa condición.
create or replace function public.coach_followups_due(p_now timestamptz default now()) returns jsonb
language sql security definer set search_path = public as $$
  with phones as (
    select distinct on (d.user_id) d.user_id, coalesce(z.name, 'America/Mexico_City') as zone, d.locale, d.last_seen_at, min(d.created_at) over (partition by d.user_id) as since
    from public.notification_devices d left join pg_timezone_names z on z.name = d.timezone
    where d.platform = 'ios' and d.active and d.coach order by d.user_id, d.last_seen_at desc),
  quiet as (
    select f.*, greatest(f.since, t.last_message_at, (select max(m.created_at) from public.coach_messages m where m.user_id = f.user_id and m.role = 'user')) as talked
    from phones f left join public.coach_threads t on t.user_id = f.user_id
    where public.premium_active(f.user_id, p_now)),
  turn as (
    select q.*, case when s.sent_at > q.talked then s.step else 0 end as step, s.sent_at, floor(extract(epoch from p_now - q.last_seen_at) / 86400)::int as away
    from quiet q left join public.coach_followups s on s.user_id = q.user_id),
  due as (
    select * from turn where step < 4 and p_now - talked >= make_interval(days => (array[4, 9, 18, 28])[step + 1]) and (sent_at is null or p_now - sent_at > interval '100 hours')
      and extract(hour from p_now at time zone zone) between 9 and 20
      -- Esos días el teléfono ya manda su propio recordatorio.
      and away <> all (array[3, 5, 7, 10, 14, 21, 30]) order by talked desc limit 200),
  taken as (
    insert into public.coach_followups (user_id, step, sent_at) select user_id, step + 1, p_now from due
    on conflict (user_id) do update set step = excluded.step, sent_at = excluded.sent_at where coach_followups.sent_at < p_now - interval '20 hours' returning user_id, step)
  select coalesce(jsonb_agg(jsonb_build_object('user', d.user_id, 'step', k.step, 'away', d.away,
    'locale', coalesce((select p.locale from public.profiles p where p.id = d.user_id), d.locale), 'name', (select nullif(trim(p.preferred_name), '') from public.profiles p where p.id = d.user_id))), '[]'::jsonb) from due d join taken k on k.user_id = d.user_id;
$$;
revoke all on function public.coach_followups_due(timestamptz) from public, anon, authenticated;
grant execute on function public.coach_followups_due(timestamptz) to service_role;
