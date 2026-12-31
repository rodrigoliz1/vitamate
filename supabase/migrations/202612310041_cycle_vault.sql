-- VITACYCLE: salud menstrual y reproductiva. Vive aparte de la copia general de la cuenta.
-- `payload` llega ya cifrado por la API (AES-256-GCM); la base nunca ve de qué día ni de qué trata.
-- No agrega ni cambia nada en las tablas existentes. Se puede ejecutar más de una vez.

create table if not exists public.cycle_vaults (
  user_id uuid primary key references auth.users(id) on delete cascade,
  /* Sube con cada cambio: así un segundo dispositivo pide sólo lo nuevo. */
  revision bigint not null default 0,
  /* Cambia al borrarlo todo: un teléfono con copia vieja se vacía en vez de volver a subirla. */
  epoch uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);
create table if not exists public.cycle_records (
  user_id uuid not null references public.cycle_vaults(user_id) on delete cascade,
  /* Huella del tipo y la fecha; sin la llave del servidor no se puede revertir. */
  id text not null check (id ~ '^[A-Za-z0-9_-]{43}$'),
  payload text not null check (length(payload) between 20 and 24000),
  changed_at timestamptz not null,
  revision bigint not null,
  primary key (user_id, id)
);
create index if not exists cycle_records_revision_idx on public.cycle_records (user_id, revision);
/* Qué se autorizó o se retiró, y cuándo. */
create table if not exists public.cycle_consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null check (scope in ('storage', 'health_read', 'health_write', 'coach_status', 'coach_symptoms', 'coach_mood', 'coach_pregnancy')),
  granted boolean not null,
  version integer not null check (version between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists cycle_consents_user_idx on public.cycle_consents (user_id, id desc);

alter table public.cycle_vaults enable row level security;
alter table public.cycle_records enable row level security;
alter table public.cycle_consents enable row level security;
-- Sin políticas a propósito: ni la persona dueña entra directo. Todo pasa por la API, que es quien tiene la llave.
revoke all on public.cycle_vaults, public.cycle_records, public.cycle_consents from public, anon, authenticated, service_role;

create or replace function public.cycle_pull(p_user uuid, p_since bigint, p_limit integer default 500) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_vault public.cycle_vaults; v_rows jsonb; v_last bigint;
begin
  -- Consultar no deja rastro: quien no usa VITACYCLE no tiene ni un renglón aquí.
  select * into v_vault from public.cycle_vaults where user_id = p_user;
  if v_vault.user_id is null then return jsonb_build_object('epoch', null, 'revision', 0, 'latest', 0, 'records', '[]'::jsonb); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'payload', r.payload) order by r.revision, r.id), '[]'), max(r.revision) into v_rows, v_last
    from (select id, payload, revision from public.cycle_records where user_id = p_user and revision > greatest(p_since, 0) order by revision, id limit least(greatest(p_limit, 1), 500)) r;
  return jsonb_build_object('epoch', v_vault.epoch, 'revision', coalesce(v_last, v_vault.revision), 'latest', v_vault.revision, 'records', v_rows);
end $$;

/* Gana lo más reciente de cada registro. Lo que ya estaba más nuevo se queda, y llega al siguiente pull. */
create or replace function public.cycle_push(p_user uuid, p_epoch uuid, p_records jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_vault public.cycle_vaults; v_item jsonb; v_at timestamptz; v_revision bigint; v_saved integer; v_new integer; v_kept jsonb := '[]';
begin
  if jsonb_typeof(p_records) <> 'array' or jsonb_array_length(p_records) not between 1 and 200 then raise exception 'CYCLE_INVALID'; end if;
  insert into public.cycle_vaults (user_id) values (p_user) on conflict do nothing;
  get diagnostics v_new = row_count;
  -- Con el renglón tomado, dos dispositivos a la vez se forman.
  select * into v_vault from public.cycle_vaults where user_id = p_user for update;
  if v_new = 0 and v_vault.epoch is distinct from p_epoch then raise exception 'CYCLE_ERASED'; end if;
  v_revision := v_vault.revision;
  for v_item in select value from jsonb_array_elements(p_records) loop
    -- Un reloj adelantado no puede ganar para siempre.
    v_at := least((v_item->>'at')::timestamptz, now() + interval '5 minutes');
    v_revision := v_revision + 1;
    insert into public.cycle_records (user_id, id, payload, changed_at, revision) values (p_user, v_item->>'id', v_item->>'payload', v_at, v_revision)
      on conflict (user_id, id) do update set payload = excluded.payload, changed_at = excluded.changed_at, revision = excluded.revision where public.cycle_records.changed_at <= excluded.changed_at;
    get diagnostics v_saved = row_count;
    if v_saved = 0 then
      update public.cycle_records set revision = v_revision where user_id = p_user and id = v_item->>'id';
      v_kept := v_kept || jsonb_build_array(v_item->>'id');
    end if;
  end loop;
  if (select count(*) from public.cycle_records where user_id = p_user) > 12000 then raise exception 'CYCLE_LIMIT'; end if;
  update public.cycle_vaults set revision = v_revision, updated_at = now() where user_id = p_user;
  return jsonb_build_object('epoch', v_vault.epoch, 'revision', v_revision, 'kept', v_kept);
end $$;

create or replace function public.cycle_erase(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_epoch uuid := gen_random_uuid();
begin
  insert into public.cycle_vaults (user_id) values (p_user) on conflict do nothing;
  perform 1 from public.cycle_vaults where user_id = p_user for update;
  delete from public.cycle_records where user_id = p_user;
  delete from public.cycle_consents where user_id = p_user;
  update public.cycle_vaults set epoch = v_epoch, revision = 0, updated_at = now() where user_id = p_user;
  return jsonb_build_object('epoch', v_epoch, 'revision', 0);
end $$;

create or replace function public.cycle_consent(p_user uuid, p_scope text, p_granted boolean, p_version integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.cycle_consents where user_id = p_user) >= 500 then raise exception 'CYCLE_LIMIT'; end if;
  insert into public.cycle_consents (user_id, scope, granted, version) values (p_user, p_scope, p_granted, p_version);
end $$;

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in ('cycle_pull', 'cycle_push', 'cycle_erase', 'cycle_consent') loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
