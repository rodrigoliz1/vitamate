-- VITALEARN: sucesos de estudio, resumen para la liga, certificados y contenido publicado.
-- No cambia ni borra nada existente y se puede ejecutar más de una vez.
-- Nada de aquí toca salud: sólo lo que la persona respondió en las lecciones.

create table if not exists public.learn_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  /* Lo crea el dispositivo: repetir un envío no suma dos veces. */
  id uuid not null,
  seq bigint generated always as identity,
  day date not null,
  payload jsonb not null check (pg_column_size(payload) < 20000),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists learn_events_seq_idx on public.learn_events (user_id, seq);
create index if not exists learn_events_day_idx on public.learn_events (user_id, day);

create table if not exists public.learn_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 4000),
  ranked boolean not null default false,
  week date,
  week_xp integer not null default 0 check (week_xp >= 0),
  total_xp integer not null default 0 check (total_xp >= 0),
  tier smallint not null default 0 check (tier between 0 and 5),
  updated_at timestamptz not null default now()
);

create table if not exists public.learn_certificates (
  user_id uuid not null references auth.users(id) on delete cascade,
  course text not null check (length(course) <= 40),
  code text not null unique,
  version integer not null,
  day date not null,
  score numeric not null check (score between 0 and 1),
  created_at timestamptz not null default now(),
  primary key (user_id, course)
);

/* Cursos publicados o corregidos sin actualizar la app. */
create table if not exists public.learn_content (
  course text not null check (course ~ '^[a-z0-9-]{3,40}$'),
  version integer not null check (version >= 1),
  status text not null check (status in ('draft', 'review', 'specialist_review', 'published', 'beta', 'unpublished')),
  source text not null check (length(source) <= 200000),
  reviewer text not null default '',
  updated_at timestamptz not null default now(),
  primary key (course, version)
);

/* Liga: la persona y sus amistades que también eligieron aparecer. Sólo nombre de usuario, XP y liga. */
create or replace function public.learn_board(p_user uuid, p_week date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('username', s.username, 'xp', case when l.week = p_week then l.week_xp else 0 end, 'total', l.total_xp, 'tier', l.tier, 'me', l.user_id = p_user)
    order by case when l.week = p_week then l.week_xp else 0 end desc, s.username), '[]'::jsonb)
  from public.learn_profiles l join public.social_profiles s on s.user_id = l.user_id
  where l.ranked and (l.user_id = p_user or (public.social_are_friends(p_user, l.user_id)
    and not exists (select 1 from public.social_blocks b where (b.blocker = p_user and b.blocked = l.user_id) or (b.blocker = l.user_id and b.blocked = p_user))))
    and exists (select 1 from public.learn_profiles me where me.user_id = p_user and me.ranked);
$$;

alter table public.learn_events enable row level security;
alter table public.learn_profiles enable row level security;
alter table public.learn_certificates enable row level security;
alter table public.learn_content enable row level security;
-- Sin políticas a propósito: todo pasa por la API, que vuelve a calificar cada respuesta.
revoke all on public.learn_events, public.learn_profiles, public.learn_certificates, public.learn_content from anon, authenticated;
grant select, insert, update, delete on public.learn_events, public.learn_profiles, public.learn_certificates, public.learn_content to service_role;
revoke all on function public.learn_board(uuid, date) from public, anon, authenticated;
grant execute on function public.learn_board(uuid, date) to service_role;
