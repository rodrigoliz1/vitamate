-- VitaLingo 2, motor: resúmenes del avance, interruptor por curso, exámenes, diplomas y reportes.
-- No cambia ni borra nada existente, no abre ningún curso y se puede ejecutar más de una vez.

-- El avance se calcula en el orden en que se estudió, no en el que llegó. Los textos ISO ordenan igual que su hora.
create index if not exists lingo_events_order_idx on public.lingo_events (user_id, ((payload->>'at') collate "C"), id);

create or replace function public.lingo_log(p_user uuid, p_at text default null, p_id uuid default null, p_limit integer default 1000) returns setof jsonb
language sql stable security definer set search_path = public as $$
  select e.payload from public.lingo_events e
  where e.user_id = p_user and (p_at is null or ((e.payload->>'at') collate "C", e.id) > (p_at collate "C", p_id))
  order by (e.payload->>'at') collate "C", e.id limit least(greatest(p_limit, 1), 1000);
$$;

-- Hasta qué punto está calculado el avance de cada persona. Se puede borrar: se vuelve a hacer solo.
create table if not exists public.lingo_summaries (
  user_id uuid primary key references auth.users(id) on delete cascade,
  points jsonb not null default '[]'::jsonb check (jsonb_typeof(points) = 'array'),
  updated_at timestamptz not null default now()
);

-- Interruptor de la edición 2, por curso. Sin renglón o con open = false, nadie la ve salvo quien esté en testers.
create table if not exists public.lingo_editions (
  course text primary key check (course ~ '^[a-z]{2}-[a-z]{2}$'),
  open boolean not null default false,
  testers uuid[] not null default '{}',
  packs jsonb not null default '[]'::jsonb check (jsonb_typeof(packs) = 'array'),
  updated_at timestamptz not null default now()
);

-- Cada versión de un examen. `key` lleva las respuestas y nunca sale del servidor.
create table if not exists public.lingo_exam_papers (
  exam text not null check (exam ~ '^[a-z]{2}2\.e\d{3}$'),
  version smallint not null check (version > 0),
  paper jsonb not null,
  key jsonb not null,
  primary key (exam, version)
);
create table if not exists public.lingo_exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course text not null,
  exam text not null,
  version smallint not null,
  items text[] not null default '{}',
  skip text[] not null default '{}' check (skip <@ array['read', 'listen', 'speak', 'write']),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  answers jsonb check (pg_column_size(answers) < 60000),
  result jsonb,
  passed boolean
);
create index if not exists lingo_exams_user_idx on public.lingo_exams (user_id, exam, started_at desc);
create table if not exists public.lingo_diplomas (
  user_id uuid not null references auth.users(id) on delete cascade,
  course text not null,
  attempt uuid not null references public.lingo_exams(id) on delete cascade,
  skills jsonb not null,
  issued_at timestamptz not null default now(),
  primary key (user_id, course)
);
-- «Mi respuesta también es correcta»: cola de correcciones del contenido.
create table if not exists public.lingo_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course text not null,
  item text not null check (length(item) <= 40),
  answer text not null check (length(answer) between 1 and 300),
  state text not null default 'new' check (state in ('new', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  unique (user_id, course, item, answer)
);
create index if not exists lingo_reports_new_idx on public.lingo_reports (course, item) where state = 'new';

-- Borrar el avance de idiomas quita todo de una vez o nada.
create or replace function public.lingo_erase(p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.lingo_events where user_id = p_user;
  delete from public.lingo_summaries where user_id = p_user;
  delete from public.lingo_diplomas where user_id = p_user;
  delete from public.lingo_exams where user_id = p_user;
  delete from public.lingo_reports where user_id = p_user;
  delete from public.lingo_profiles where user_id = p_user;
$$;

alter table public.lingo_summaries enable row level security;
alter table public.lingo_editions enable row level security;
alter table public.lingo_exam_papers enable row level security;
alter table public.lingo_exams enable row level security;
alter table public.lingo_diplomas enable row level security;
alter table public.lingo_reports enable row level security;
-- Sin políticas a propósito: todo pasa por la API.
revoke all on public.lingo_summaries, public.lingo_editions, public.lingo_exam_papers, public.lingo_exams, public.lingo_diplomas, public.lingo_reports from anon, authenticated;
grant select, insert, update, delete on public.lingo_summaries, public.lingo_editions, public.lingo_exam_papers, public.lingo_exams, public.lingo_diplomas, public.lingo_reports to service_role;
revoke all on function public.lingo_log(uuid, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.lingo_erase(uuid) from public, anon, authenticated;
grant execute on function public.lingo_log(uuid, text, uuid, integer) to service_role;
grant execute on function public.lingo_erase(uuid) to service_role;
