-- Respuestas que no dependen de la persona (explicar una lección, estimar «dos tacos al pastor»):
-- se piden una vez al modelo y se reutilizan. La llave es un resumen irreversible; no se guarda quién preguntó.
create table if not exists public.ai_shared_answers (
  key text primary key check (char_length(key) = 64),
  kind text not null check (char_length(kind) between 2 and 40),
  value jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.ai_shared_answers enable row level security;
revoke all on public.ai_shared_answers from anon, authenticated;
