-- VitaLingo: sucesos de estudio de idiomas y resumen para la liga entre amistades.
-- No cambia ni borra nada existente y se puede ejecutar más de una vez.

create table if not exists public.lingo_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  seq bigint generated always as identity,
  day date not null,
  payload jsonb not null check (pg_column_size(payload) < 12000),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists lingo_events_seq_idx on public.lingo_events (user_id, seq);

create table if not exists public.lingo_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 2000),
  ranked boolean not null default false,
  week date,
  week_xp integer not null default 0 check (week_xp >= 0),
  total_xp integer not null default 0 check (total_xp >= 0),
  tier smallint not null default 0 check (tier between 0 and 9),
  updated_at timestamptz not null default now()
);

create or replace function public.lingo_board(p_user uuid, p_week date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('username', s.username, 'xp', case when l.week = p_week then l.week_xp else 0 end, 'total', l.total_xp, 'tier', l.tier, 'me', l.user_id = p_user)
    order by case when l.week = p_week then l.week_xp else 0 end desc, s.username), '[]'::jsonb)
  from public.lingo_profiles l join public.social_profiles s on s.user_id = l.user_id
  where l.ranked and (l.user_id = p_user or (public.social_are_friends(p_user, l.user_id)
    and not exists (select 1 from public.social_blocks b where (b.blocker = p_user and b.blocked = l.user_id) or (b.blocker = l.user_id and b.blocked = p_user))))
    and exists (select 1 from public.lingo_profiles me where me.user_id = p_user and me.ranked);
$$;

alter table public.lingo_events enable row level security;
alter table public.lingo_profiles enable row level security;
-- Sin políticas a propósito: todo pasa por la API.
revoke all on public.lingo_events, public.lingo_profiles from anon, authenticated;
grant select, insert, update, delete on public.lingo_events, public.lingo_profiles to service_role;
revoke all on function public.lingo_board(uuid, date) from public, anon, authenticated;
grant execute on function public.lingo_board(uuid, date) to service_role;
