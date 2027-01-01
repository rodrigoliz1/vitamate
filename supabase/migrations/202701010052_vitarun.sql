-- VITARUN: registro deportivo con GPS. No cambia ni borra nada de lo que ya existe; se puede ejecutar más de una vez.
--
-- Lo privado (actividades, recorridos, rutas, zonas ocultas, metas) llega ya cifrado por la API, con una llave propia derivada
-- de HEALTH_DATA_KEY. Lo que una persona decide compartir vive aparte y ya recortado: nunca incluye lo que ocultó.

-- ---------- Lo privado ----------
create table if not exists public.run_vaults (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0,
  epoch uuid not null default gen_random_uuid(),
  key_mark text,
  updated_at timestamptz not null default now()
);
create table if not exists public.run_records (
  user_id uuid not null references public.run_vaults(user_id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{43}$'),
  /* Qué es, sin decir nada de su contenido: así el servidor encuentra las zonas ocultas antes de compartir. */
  kind text not null check (kind in ('activity', 'route', 'gear', 'goal', 'event', 'plan', 'workout', 'record', 'zone', 'segment', 'settings')),
  payload text not null check (length(payload) between 20 and 200000),
  changed_at timestamptz not null,
  revision bigint not null,
  primary key (user_id, id)
);
create index if not exists run_records_revision_idx on public.run_records (user_id, revision);
create index if not exists run_records_kind_idx on public.run_records (user_id, kind);
/* Recorridos completos y fotos: pesan, así que sólo viajan cuando se abren. */
create table if not exists public.run_files (
  user_id uuid not null references public.run_vaults(user_id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{43}$'),
  parent text not null check (parent ~ '^[A-Za-z0-9_-]{43}$'),
  kind text not null check (kind in ('track', 'photo')),
  payload text not null check (length(payload) between 20 and 4000000),
  changed_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists run_files_parent_idx on public.run_files (user_id, parent);

-- ---------- Lo que se comparte a propósito ----------
/* Totales de las actividades que la persona autorizó a contar en clubes, retos y segmentos. Sin recorrido ni hora. */
create table if not exists public.run_scores (
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  activity uuid not null,
  day date not null,
  family text not null check (family in ('run', 'walk', 'ride')),
  meters real not null check (meters between 0 and 1000000),
  seconds integer not null check (seconds between 1 and 604800),
  up integer not null default 0,
  /* Huella de cuándo ocurrió, para no contar dos veces la misma. Sólo la compara el servidor. */
  span int8range not null,
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, activity)
);
create index if not exists run_scores_day_idx on public.run_scores (user_id, day);
create table if not exists public.run_segments (
  id uuid primary key,
  author uuid references public.social_profiles(user_id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  family text not null check (family in ('run', 'walk', 'ride')),
  sport text not null,
  line text not null check (length(line) between 4 and 20000),
  meters real not null check (meters between 200 and 50000),
  up real,
  south real not null, north real not null, west real not null, east real not null,
  audience text not null check (audience in ('friends', 'everyone')),
  hidden_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists run_segments_box_idx on public.run_segments (south, west);
create index if not exists run_segments_author_idx on public.run_segments (author);
create table if not exists public.run_efforts (
  id uuid primary key default gen_random_uuid(),
  segment uuid not null references public.run_segments(id) on delete cascade,
  user_id uuid not null,
  activity uuid not null,
  seconds real not null check (seconds between 1 and 604800),
  day date not null,
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (user_id, activity) references public.run_scores(user_id, activity) on delete cascade,
  unique (segment, user_id, activity)
);
create index if not exists run_efforts_board_idx on public.run_efforts (segment, seconds);
create index if not exists run_efforts_user_idx on public.run_efforts (user_id, activity);

-- ---------- Clubes ----------
create table if not exists public.run_clubs (
  id uuid primary key,
  name text not null check (char_length(trim(name)) between 1 and 50),
  about text not null default '' check (char_length(about) <= 500),
  city text not null default '' check (char_length(city) <= 60),
  family text check (family in ('run', 'walk', 'ride')),
  /* Abierto: aparece al buscar y cualquiera entra. Cerrado: sólo por invitación. */
  is_open boolean not null default false,
  /* Meta del mes entre todos, en kilómetros. */
  goal_km integer check (goal_km between 1 and 100000),
  tone smallint not null default 0 check (tone between 0 and 5),
  created_by uuid references public.social_profiles(user_id) on delete set null,
  hidden_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.run_club_members (
  club uuid not null references public.run_clubs(id) on delete cascade,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  status text not null default 'member' check (status in ('invited', 'member', 'banned')),
  joined_at timestamptz not null default now(),
  primary key (club, user_id)
);
create index if not exists run_club_members_user_idx on public.run_club_members (user_id);
create table if not exists public.run_club_events (
  id uuid primary key,
  club uuid not null references public.run_clubs(id) on delete cascade,
  created_by uuid references public.social_profiles(user_id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  at timestamptz not null,
  meters integer check (meters between 100 and 1000000),
  /* Lo escribe quien organiza. Nunca sale de la ubicación de nadie. */
  place text not null default '' check (char_length(place) <= 160),
  note text not null default '' check (char_length(note) <= 500),
  hidden_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists run_club_events_club_idx on public.run_club_events (club, at);
create table if not exists public.run_club_goers (
  event uuid not null references public.run_club_events(id) on delete cascade,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  primary key (event, user_id)
);
create index if not exists run_club_goers_user_idx on public.run_club_goers (user_id);
create table if not exists public.run_club_notes (
  id uuid primary key,
  club uuid not null references public.run_clubs(id) on delete cascade,
  author uuid not null references public.social_profiles(user_id) on delete cascade,
  body text not null default '' check (char_length(body) <= 500),
  card jsonb,
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  check (body <> '' or card is not null)
);
create index if not exists run_club_notes_club_idx on public.run_club_notes (club, created_at desc);
create index if not exists run_club_notes_author_idx on public.run_club_notes (author);

-- ---------- VITA LIVE ----------
create table if not exists public.run_lives (
  id uuid primary key,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  sport text not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  /* Última posición y trazo, cifrados. Se borran en cuanto termina. */
  payload text check (length(payload) <= 60000),
  updated_at timestamptz,
  ended_at timestamptz
);
create unique index if not exists run_lives_one_idx on public.run_lives (user_id) where ended_at is null;
create table if not exists public.run_live_viewers (
  live uuid not null references public.run_lives(id) on delete cascade,
  user_id uuid not null references public.social_profiles(user_id) on delete cascade,
  seen_at timestamptz,
  primary key (live, user_id)
);
create index if not exists run_live_viewers_user_idx on public.run_live_viewers (user_id);

do $$
declare v_table text;
begin
  -- Sin políticas a propósito: ni la persona dueña entra directo. Todo pasa por la API.
  foreach v_table in array array['run_vaults', 'run_records', 'run_files', 'run_scores', 'run_segments', 'run_efforts', 'run_clubs', 'run_club_members', 'run_club_events', 'run_club_goers', 'run_club_notes', 'run_lives', 'run_live_viewers'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', v_table);
  end loop;
end $$;

-- ---------- Guardar y traer lo privado ----------
create or replace function public.run_pull(p_user uuid, p_since bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_vault public.run_vaults; v_rows jsonb; v_last bigint;
begin
  select * into v_vault from public.run_vaults where user_id = p_user;
  if v_vault.user_id is null then return jsonb_build_object('epoch', null, 'revision', 0, 'latest', 0, 'records', '[]'::jsonb); end if;
  -- Por cantidad y por peso: una ruta larga pesa lo que muchas actividades.
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'payload', r.payload) order by r.revision), '[]'), max(r.revision) into v_rows, v_last
    from (select *, sum(length(payload)) over (order by revision) - length(payload) as before from (select id, payload, revision from public.run_records where user_id = p_user and revision > greatest(p_since, 0) order by revision limit 400) q) r
    where r.before < 2500000;
  return jsonb_build_object('epoch', v_vault.epoch, 'revision', coalesce(v_last, v_vault.revision), 'latest', v_vault.revision, 'records', v_rows);
end $$;

/* Gana lo más reciente de cada registro. Repetir el mismo envío no cambia nada. */
create or replace function public.run_push(p_user uuid, p_epoch uuid, p_records jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_vault public.run_vaults; v_item jsonb; v_at timestamptz; v_revision bigint; v_saved integer; v_new integer; v_kept jsonb := '[]';
begin
  if jsonb_typeof(p_records) <> 'array' or jsonb_array_length(p_records) not between 1 and 200 then raise exception 'RUN_INVALID'; end if;
  insert into public.run_vaults (user_id) values (p_user) on conflict do nothing;
  get diagnostics v_new = row_count;
  select * into v_vault from public.run_vaults where user_id = p_user for update;
  if v_new = 0 and v_vault.epoch is distinct from p_epoch then raise exception 'RUN_ERASED'; end if;
  v_revision := v_vault.revision;
  for v_item in select value from jsonb_array_elements(p_records) loop
    v_at := least((v_item->>'at')::timestamptz, now() + interval '5 minutes');
    v_revision := v_revision + 1;
    insert into public.run_records (user_id, id, kind, payload, changed_at, revision) values (p_user, v_item->>'id', v_item->>'kind', v_item->>'payload', v_at, v_revision)
      on conflict (user_id, id) do update set payload = excluded.payload, changed_at = excluded.changed_at, revision = excluded.revision where public.run_records.changed_at <= excluded.changed_at;
    get diagnostics v_saved = row_count;
    if v_saved = 0 then
      update public.run_records set revision = v_revision where user_id = p_user and id = v_item->>'id';
      v_kept := v_kept || jsonb_build_array(v_item->>'id');
    elsif coalesce((v_item->>'gone')::boolean, false) then
      -- Lo borrado se lleva su recorrido, sus fotos y lo que hubiera contado para otras personas.
      delete from public.run_files where user_id = p_user and parent = v_item->>'id';
      if v_item->>'activity' is not null then delete from public.run_scores where user_id = p_user and activity = (v_item->>'activity')::uuid; end if;
    end if;
  end loop;
  if (select count(*) from public.run_records where user_id = p_user) > 20000 then raise exception 'RUN_LIMIT'; end if;
  update public.run_vaults set revision = v_revision, updated_at = now() where user_id = p_user;
  return jsonb_build_object('epoch', v_vault.epoch, 'revision', v_revision, 'kept', v_kept);
end $$;

create or replace function public.run_get(p_user uuid, p_ids text[], p_kind text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'payload', payload)), '[]') from public.run_records where user_id = p_user and (id = any(p_ids) or kind = p_kind);
$$;

create or replace function public.run_file_put(p_user uuid, p_id text, p_parent text, p_kind text, p_payload text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.run_vaults (user_id) values (p_user) on conflict do nothing;
  insert into public.run_files (user_id, id, parent, kind, payload) values (p_user, p_id, p_parent, p_kind, p_payload)
    on conflict (user_id, id) do update set payload = excluded.payload, changed_at = now();
  if (select count(*) from public.run_files where user_id = p_user and kind = p_kind) > (case p_kind when 'photo' then 400 else 8000 end) then raise exception 'RUN_LIMIT'; end if;
end $$;
create or replace function public.run_file_get(p_user uuid, p_id text) returns text
language sql stable security definer set search_path = public as $$ select payload from public.run_files where user_id = p_user and id = p_id; $$;
create or replace function public.run_file_drop(p_user uuid, p_id text) returns void
language sql security definer set search_path = public as $$ delete from public.run_files where user_id = p_user and id = p_id; $$;

/* Borra todo lo de VITARUN: lo privado, lo que contaba para otras personas y cualquier ubicación compartida. */
create or replace function public.run_erase(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_epoch uuid := gen_random_uuid();
begin
  insert into public.run_vaults (user_id) values (p_user) on conflict do nothing;
  perform 1 from public.run_vaults where user_id = p_user for update;
  delete from public.run_records where user_id = p_user;
  delete from public.run_files where user_id = p_user;
  delete from public.run_scores where user_id = p_user;
  delete from public.run_segments where author = p_user;
  delete from public.run_lives where user_id = p_user;
  update public.run_vaults set epoch = v_epoch, revision = 0, updated_at = now() where user_id = p_user;
  return jsonb_build_object('epoch', v_epoch, 'revision', 0);
end $$;

-- Cambio de llave, igual que en VITACYCLE: registros y archivos, por páginas.
create or replace function public.run_rekey_page(p_user uuid, p_mark text, p_after text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when v.user_id is null or v.key_mark = p_mark then jsonb_build_object('done', true, 'rows', '[]'::jsonb)
    else jsonb_build_object('done', false, 'rows', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'payload', r.payload, 'file', r.file, 'parent', r.parent, 'at', r.at) order by r.at)
      from (select *, sum(length(payload)) over (order by at) - length(payload) as before from (
        select * from (select id, payload, false as file, null::text as parent, 'r' || id as at from public.run_records where user_id = p_user
          union all select id, payload, true, parent, 'f' || id from public.run_files where user_id = p_user) both_kinds
        where at collate "C" > p_after order by at collate "C" limit 200) q) r where r.before < 3000000), '[]')) end
  from (select 1) one left join public.run_vaults v on v.user_id = p_user;
$$;
create or replace function public.run_rekey(p_user uuid, p_mark text, p_last boolean, p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.run_vaults where user_id = p_user for update;
  update public.run_records r set id = i.id, payload = i.payload from jsonb_to_recordset(p_rows) as i(old text, id text, payload text, file boolean)
    where r.user_id = p_user and r.id = i.old and not i.file and not exists (select 1 from public.run_records o where o.user_id = p_user and o.id = i.id);
  delete from public.run_records r using jsonb_to_recordset(p_rows) as i(old text, id text, file boolean) where r.user_id = p_user and r.id = i.old and i.old <> i.id and not i.file;
  update public.run_files r set id = i.id, parent = i.parent, payload = i.payload from jsonb_to_recordset(p_rows) as i(old text, id text, parent text, payload text, file boolean)
    where r.user_id = p_user and r.id = i.old and i.file and not exists (select 1 from public.run_files o where o.user_id = p_user and o.id = i.id);
  delete from public.run_files r using jsonb_to_recordset(p_rows) as i(old text, id text, file boolean) where r.user_id = p_user and r.id = i.old and i.old <> i.id and i.file;
  if p_last then update public.run_vaults set key_mark = p_mark where user_id = p_user; end if;
end $$;
create or replace function public.run_rekey_queue(p_mark text, p_limit integer) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('left', (select count(*) from public.run_vaults where key_mark is distinct from p_mark),
    'users', coalesce((select jsonb_agg(user_id) from (select user_id from public.run_vaults where key_mark is distinct from p_mark order by user_id limit least(greatest(p_limit, 1), 50)) q), '[]'));
$$;

-- ---------- Segmentos ----------
create or replace function public.run_segment_visible(p_user uuid, p_segment public.run_segments) returns boolean
language sql stable security definer set search_path = public as $$
  select p_segment.author = p_user or (p_segment.hidden_at is null and not public.social_blocked(p_user, p_segment.author)
    and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = p_segment.id)
    and (p_segment.audience = 'everyone' or public.social_are_friends(p_user, p_segment.author)));
$$;
create or replace function public.run_segment_json(p_user uuid, s public.run_segments) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', s.id, 'name', s.name, 'sport', s.sport, 'family', s.family, 'line', s.line, 'meters', s.meters, 'up', s.up, 'audience', s.audience, 'mine', s.author = p_user, 'hidden', s.hidden_at is not null, 'author', public.social_person(s.author),
    'people', (select count(distinct e.user_id) from public.run_efforts e where e.segment = s.id and e.hidden_at is null),
    'best', (select min(e.seconds) from public.run_efforts e where e.segment = s.id and e.user_id = p_user));
$$;
create or replace function public.run_segment_save(p_user uuid, p_segment jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row public.run_segments;
begin
  perform public.social_require_profile(p_user);
  if (select count(*) from public.run_segments where author = p_user) >= 200 or (select count(*) from public.run_segments where author = p_user and created_at > now() - interval '1 day') >= 20 then raise exception 'RUN_LIMIT'; end if;
  insert into public.run_segments (id, author, name, family, sport, line, meters, up, south, north, west, east, audience)
  values ((p_segment->>'id')::uuid, p_user, trim(p_segment->>'name'), p_segment->>'family', p_segment->>'sport', p_segment->>'line', (p_segment->>'meters')::real, (p_segment->>'up')::real,
    (p_segment->>'south')::real, (p_segment->>'north')::real, (p_segment->>'west')::real, (p_segment->>'east')::real, p_segment->>'audience')
  -- El trazo no cambia: los tiempos ya marcados dejarían de tener sentido.
  on conflict (id) do update set name = excluded.name, audience = excluded.audience where public.run_segments.author = p_user
  returning * into v_row;
  if v_row.id is null then raise exception 'RUN_GONE'; end if;
  return public.run_segment_json(p_user, v_row);
end $$;
create or replace function public.run_segment_drop(p_user uuid, p_segment uuid) returns void
language sql security definer set search_path = public as $$ delete from public.run_segments where id = p_segment and author = p_user; $$;
create or replace function public.run_segments_near(p_user uuid, p_south real, p_north real, p_west real, p_east real, p_family text, p_most integer) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.run_segment_json(p_user, s)), '[]') from (
    select * from public.run_segments s where s.south <= p_north and s.north >= p_south and s.west <= p_east and s.east >= p_west and (p_family is null or s.family = p_family) and public.run_segment_visible(p_user, s)
    order by (s.south - (p_south + p_north) / 2) ^ 2 + (s.west - (p_west + p_east) / 2) ^ 2 limit least(greatest(p_most, 1), 200)) s;
$$;
/* Quién puede salir en una clasificación, según a quién se mira. */
create or replace function public.run_board(p_user uuid, p_segment uuid, p_scope text, p_club uuid, p_since date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_segment public.run_segments; v_rows jsonb; v_people integer; v_mine jsonb;
begin
  select * into v_segment from public.run_segments s where s.id = p_segment and public.run_segment_visible(p_user, s);
  if v_segment.id is null then raise exception 'RUN_GONE'; end if;
  if p_scope = 'club' and public.run_club_role(p_user, p_club) is null then raise exception 'RUN_GONE'; end if;
  with best as (
    select distinct on (e.user_id) e.id, e.user_id, e.seconds, e.day from public.run_efforts e
    where e.segment = p_segment and (e.hidden_at is null or e.user_id = p_user) and (p_since is null or e.day >= p_since)
      and not public.social_blocked(p_user, e.user_id)
      and case p_scope when 'me' then e.user_id = p_user when 'friends' then e.user_id = p_user or public.social_are_friends(p_user, e.user_id)
        when 'club' then exists (select 1 from public.run_club_members m where m.club = p_club and m.user_id = e.user_id and m.status = 'member') else true end
    order by e.user_id, e.seconds, e.day
  ), ranked as (select *, rank() over (order by seconds) as place from best)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'person', public.social_person(user_id), 'mine', user_id = p_user, 'seconds', seconds, 'day', day, 'place', place) order by place, day) filter (where place <= 50), '[]'), count(*),
    (jsonb_agg(jsonb_build_object('id', id, 'seconds', seconds, 'day', day, 'place', place)) filter (where user_id = p_user))->0 into v_rows, v_people, v_mine from ranked;
  return jsonb_build_object('segment', public.run_segment_json(p_user, v_segment), 'people', v_people, 'me', v_mine,
    -- Con muy poca gente, una clasificación general señalaría a alguien por su barrio.
    'few', p_scope = 'all' and v_people < 5, 'rows', case when p_scope = 'all' and v_people < 5 then '[]'::jsonb else v_rows end,
    'efforts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'seconds', seconds, 'day', day, 'activity', activity) order by seconds) from (select * from public.run_efforts where segment = p_segment and user_id = p_user order by seconds limit 30) mine), '[]'));
end $$;

/* Autoriza que una actividad cuente. Los tiempos los calculó la API con el recorrido guardado, no el teléfono. */
create or replace function public.run_count(p_user uuid, p_score jsonb, p_efforts jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_activity uuid := (p_score->>'activity')::uuid; v_span int8range := int8range((p_score->>'from')::bigint, (p_score->>'to')::bigint, '[]');
begin
  perform public.social_require_profile(p_user);
  perform pg_advisory_xact_lock(hashtextextended('run_count' || p_user, 0));
  if exists (select 1 from public.run_scores where user_id = p_user and activity <> v_activity and span && v_span) then raise exception 'RUN_TWICE'; end if;
  insert into public.run_scores (user_id, activity, day, family, meters, seconds, up, span)
  values (p_user, v_activity, (p_score->>'day')::date, p_score->>'family', (p_score->>'meters')::real, (p_score->>'seconds')::integer, coalesce((p_score->>'up')::integer, 0), v_span)
  on conflict (user_id, activity) do update set day = excluded.day, family = excluded.family, meters = excluded.meters, seconds = excluded.seconds, up = excluded.up, span = excluded.span;
  -- Se conserva el renglón de cada esfuerzo: si alguien lo reportó, volver a contar no lo limpia.
  delete from public.run_efforts e where e.user_id = p_user and e.activity = v_activity and not exists (select 1 from jsonb_array_elements(p_efforts) i where (i->>'segment')::uuid = e.segment);
  insert into public.run_efforts (segment, user_id, activity, seconds, day)
    select s.id, p_user, v_activity, (i->>'seconds')::real, (p_score->>'day')::date from jsonb_array_elements(p_efforts) i join public.run_segments s on s.id = (i->>'segment')::uuid and public.run_segment_visible(p_user, s)
    on conflict (segment, user_id, activity) do update set seconds = excluded.seconds, day = excluded.day;
end $$;
create or replace function public.run_uncount(p_user uuid, p_activity uuid) returns void
language sql security definer set search_path = public as $$ delete from public.run_scores where user_id = p_user and (p_activity is null or activity = p_activity); $$;

-- ---------- Clubes ----------
create or replace function public.run_club_role(p_user uuid, p_club uuid) returns text
language sql stable security definer set search_path = public as $$ select m.role from public.run_club_members m join public.run_clubs c on c.id = m.club where m.club = p_club and m.user_id = p_user and m.status = 'member' and (c.hidden_at is null or m.role = 'owner'); $$;
create or replace function public.run_club_lead(p_user uuid, p_club uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin if coalesce(public.run_club_role(p_user, p_club), '') not in ('owner', 'admin') then raise exception 'RUN_CLUB_ADMIN'; end if; end $$;
create or replace function public.run_club_json(p_user uuid, c public.run_clubs) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', c.id, 'name', c.name, 'about', c.about, 'city', c.city, 'family', c.family, 'open', c.is_open, 'goalKm', c.goal_km, 'tone', c.tone, 'hidden', c.hidden_at is not null,
    'people', (select count(*) from public.run_club_members where club = c.id and status = 'member'),
    'role', (select role from public.run_club_members where club = c.id and user_id = p_user and status = 'member'),
    'invited', exists (select 1 from public.run_club_members where club = c.id and user_id = p_user and status = 'invited'));
$$;
create or replace function public.run_club_save(p_user uuid, p_club jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p_club->>'id')::uuid; v_row public.run_clubs;
begin
  perform public.social_require_profile(p_user);
  if exists (select 1 from public.run_clubs where id = v_id) then
    perform public.run_club_lead(p_user, v_id);
    update public.run_clubs set name = trim(p_club->>'name'), about = p_club->>'about', city = p_club->>'city', family = p_club->>'family', is_open = (p_club->>'open')::boolean, goal_km = (p_club->>'goalKm')::integer, tone = (p_club->>'tone')::smallint where id = v_id returning * into v_row;
  else
    if (select count(*) from public.run_club_members where user_id = p_user and role = 'owner') >= 10 then raise exception 'RUN_LIMIT'; end if;
    insert into public.run_clubs (id, name, about, city, family, is_open, goal_km, tone, created_by) values (v_id, trim(p_club->>'name'), p_club->>'about', p_club->>'city', p_club->>'family', (p_club->>'open')::boolean, (p_club->>'goalKm')::integer, (p_club->>'tone')::smallint, p_user) returning * into v_row;
    insert into public.run_club_members (club, user_id, role) values (v_id, p_user, 'owner');
  end if;
  return public.run_club_json(p_user, v_row);
end $$;
create or replace function public.run_club_list(p_user uuid, p_search text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'mine', coalesce((select jsonb_agg(public.run_club_json(p_user, c) order by c.name) from public.run_clubs c join public.run_club_members m on m.club = c.id and m.user_id = p_user and m.status in ('member', 'invited') where c.hidden_at is null or m.role = 'owner'), '[]'),
    'found', coalesce((select jsonb_agg(public.run_club_json(p_user, c)) from (select * from public.run_clubs c where c.is_open and c.hidden_at is null
      and not exists (select 1 from public.run_club_members m where m.club = c.id and m.user_id = p_user) and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = c.id)
      and (c.created_by is null or not public.social_blocked(p_user, c.created_by))
      and (p_search = '' or strpos(lower(c.name || ' ' || c.city), lower(p_search)) > 0) order by c.created_at desc limit 30) c), '[]'));
$$;
create or replace function public.run_club_open(p_user uuid, p_club uuid, p_week date, p_month date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_club public.run_clubs; v_role text := public.run_club_role(p_user, p_club);
begin
  select * into v_club from public.run_clubs c where c.id = p_club and (v_role is not null or (c.hidden_at is null and (c.is_open or exists (select 1 from public.run_club_members m where m.club = c.id and m.user_id = p_user and m.status = 'invited'))));
  if v_club.id is null then raise exception 'RUN_GONE'; end if;
  -- Desde fuera sólo se ve de qué trata: ni quién está ni cuándo se reúnen.
  if v_role is null then return jsonb_build_object('club', public.run_club_json(p_user, v_club)); end if;
  return jsonb_build_object('club', public.run_club_json(p_user, v_club),
    'monthKm', (select floor(coalesce(sum(s.meters), 0) / 1000) from public.run_scores s join public.run_club_members m on m.club = p_club and m.user_id = s.user_id and m.status = 'member' where s.day >= p_month and s.hidden_at is null and (v_club.family is null or s.family = v_club.family)),
    'members', coalesce((select jsonb_agg(public.social_person(m.user_id) || jsonb_build_object('role', m.role, 'status', m.status, 'mine', m.user_id = p_user, 'meters', coalesce(t.meters, 0), 'seconds', coalesce(t.seconds, 0), 'count', coalesce(t.n, 0), 'monthMeters', coalesce(t.month, 0)) order by coalesce(t.meters, 0) desc, m.joined_at)
      from public.run_club_members m left join lateral (select sum(s.meters) filter (where s.day >= p_week) as meters, sum(s.seconds) filter (where s.day >= p_week) as seconds, count(*) filter (where s.day >= p_week) as n, sum(s.meters) filter (where s.day >= p_month) as month from public.run_scores s where s.user_id = m.user_id and s.day >= least(p_week, p_month) and s.hidden_at is null and (v_club.family is null or s.family = v_club.family)) t on true
      where m.club = p_club and m.status <> 'banned' and (m.status = 'member' or v_role <> 'member') and not public.social_blocked(p_user, m.user_id)), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'at', e.at, 'meters', e.meters, 'place', e.place, 'note', e.note, 'mine', e.created_by = p_user, 'by', public.social_person(e.created_by), 'going', exists (select 1 from public.run_club_goers g where g.event = e.id and g.user_id = p_user),
        'goers', coalesce((select jsonb_agg(public.social_person(g.user_id)) from public.run_club_goers g where g.event = e.id and not public.social_blocked(p_user, g.user_id)), '[]')) order by e.at)
      from public.run_club_events e where e.club = p_club and e.hidden_at is null and e.at > now() - interval '12 hours' and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = e.id)), '[]'),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'body', n.body, 'card', n.card, 'at', n.created_at, 'mine', n.author = p_user, 'author', public.social_person(n.author)) order by n.created_at desc)
      from (select * from public.run_club_notes n where n.club = p_club and n.hidden_at is null and not public.social_blocked(p_user, n.author) and not exists (select 1 from public.social_hidden h where h.user_id = p_user and h.content_id = n.id) order by n.created_at desc limit 40) n), '[]'));
end $$;
create or replace function public.run_club_join(p_user uuid, p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_club public.run_clubs; v_status text;
begin
  perform public.social_require_profile(p_user);
  select * into v_club from public.run_clubs where id = p_club and hidden_at is null for update;
  select status into v_status from public.run_club_members where club = p_club and user_id = p_user;
  if v_club.id is null or v_status = 'banned' or (not v_club.is_open and v_status is null) then raise exception 'RUN_GONE'; end if;
  if (select count(*) from public.run_club_members where club = p_club and status = 'member') >= 500 or (select count(*) from public.run_club_members where user_id = p_user and status = 'member') >= 50 then raise exception 'RUN_LIMIT'; end if;
  insert into public.run_club_members (club, user_id) values (p_club, p_user) on conflict (club, user_id) do update set status = 'member', joined_at = now() where public.run_club_members.status = 'invited';
end $$;
create or replace function public.run_club_leave(p_user uuid, p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_role text; v_next uuid;
begin
  perform 1 from public.run_clubs where id = p_club for update;
  delete from public.run_club_members where club = p_club and user_id = p_user and status <> 'banned' returning role into v_role;
  delete from public.run_club_goers g using public.run_club_events e where e.id = g.event and e.club = p_club and g.user_id = p_user;
  if v_role = 'owner' then
    select user_id into v_next from public.run_club_members where club = p_club and status = 'member' order by (role = 'admin') desc, joined_at limit 1;
    if v_next is null then delete from public.run_clubs where id = p_club; else update public.run_club_members set role = 'owner' where club = p_club and user_id = v_next; end if;
  end if;
end $$;
create or replace function public.run_club_invite(p_user uuid, p_club uuid, p_people uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_person uuid; v_name text; v_sent uuid[] := '{}'; v_new integer;
begin
  perform public.run_club_lead(p_user, p_club);
  select name into v_name from public.run_clubs where id = p_club;
  if (select count(*) from public.run_club_members where club = p_club and status = 'invited') + cardinality(p_people) > 200 then raise exception 'RUN_LIMIT'; end if;
  foreach v_person in array p_people loop
    if public.social_are_friends(p_user, v_person) and not public.social_blocked(p_user, v_person) then
      insert into public.run_club_members (club, user_id, status) values (p_club, v_person, 'invited') on conflict do nothing;
      get diagnostics v_new = row_count;
      if v_new > 0 then v_sent := v_sent || v_person; perform public.social_notify(v_person, p_user, 'run_club', p_club, v_name); end if;
    end if;
  end loop;
  return to_jsonb(v_sent);
end $$;
/* `p_role`: admin, member, banned (fuera y sin poder volver) o nulo (sólo quitar). */
create or replace function public.run_club_member(p_user uuid, p_club uuid, p_person uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare v_mine text := public.run_club_role(p_user, p_club); v_theirs text;
begin
  perform public.run_club_lead(p_user, p_club);
  select role into v_theirs from public.run_club_members where club = p_club and user_id = p_person;
  if p_person = p_user or v_theirs is null or v_theirs = 'owner' or (v_theirs = 'admin' and v_mine <> 'owner') or (p_role = 'admin' and v_mine <> 'owner') then raise exception 'RUN_CLUB_ADMIN'; end if;
  if p_role is null then delete from public.run_club_members where club = p_club and user_id = p_person;
  elsif p_role = 'banned' then update public.run_club_members set status = 'banned', role = 'member' where club = p_club and user_id = p_person;
  else update public.run_club_members set role = p_role where club = p_club and user_id = p_person and status = 'member'; end if;
  if p_role is null or p_role = 'banned' then delete from public.run_club_goers g using public.run_club_events e where e.id = g.event and e.club = p_club and g.user_id = p_person; end if;
end $$;
create or replace function public.run_club_drop(p_user uuid, p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
begin if public.run_club_role(p_user, p_club) is distinct from 'owner' then raise exception 'RUN_CLUB_ADMIN'; end if; delete from public.run_clubs where id = p_club; end $$;
create or replace function public.run_club_event(p_user uuid, p_club uuid, p_event jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_people uuid[]; v_new boolean; v_id uuid := (p_event->>'id')::uuid;
begin
  perform public.run_club_lead(p_user, p_club);
  v_new := not exists (select 1 from public.run_club_events where id = v_id);
  if v_new and (select count(*) from public.run_club_events where club = p_club and created_at > now() - interval '1 day') >= 10 then raise exception 'RUN_LIMIT'; end if;
  insert into public.run_club_events (id, club, created_by, name, at, meters, place, note) values (v_id, p_club, p_user, trim(p_event->>'name'), (p_event->>'at')::timestamptz, (p_event->>'meters')::integer, p_event->>'place', p_event->>'note')
    on conflict (id) do update set name = excluded.name, at = excluded.at, meters = excluded.meters, place = excluded.place, note = excluded.note where public.run_club_events.club = p_club;
  if not v_new then return '[]'; end if;
  select coalesce(array_agg(user_id), '{}') into v_people from public.run_club_members where club = p_club and status = 'member' and user_id <> p_user;
  perform public.social_notify(person, p_user, 'run_event', p_club, left(trim(p_event->>'name'), 80)) from unnest(v_people) person;
  return to_jsonb(v_people);
end $$;
create or replace function public.run_club_event_drop(p_user uuid, p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_club uuid; begin select club into v_club from public.run_club_events where id = p_event; perform public.run_club_lead(p_user, v_club); delete from public.run_club_events where id = p_event; end $$;
create or replace function public.run_club_go(p_user uuid, p_event uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.run_club_events e where e.id = p_event and e.hidden_at is null and public.run_club_role(p_user, e.club) is not null) then raise exception 'RUN_GONE'; end if;
  if p_on then insert into public.run_club_goers (event, user_id) values (p_event, p_user) on conflict do nothing; else delete from public.run_club_goers where event = p_event and user_id = p_user; end if;
end $$;
create or replace function public.run_club_note(p_user uuid, p_club uuid, p_id uuid, p_body text, p_card jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  if public.run_club_role(p_user, p_club) is null then raise exception 'RUN_GONE'; end if;
  if (select count(*) from public.run_club_notes where author = p_user and created_at > now() - interval '1 day') >= 40 then raise exception 'RUN_LIMIT'; end if;
  insert into public.run_club_notes (id, club, author, body, card) values (p_id, p_club, p_user, p_body, p_card) on conflict do nothing;
end $$;
create or replace function public.run_club_note_drop(p_user uuid, p_note uuid) returns void
language sql security definer set search_path = public as $$ delete from public.run_club_notes n where n.id = p_note and (n.author = p_user or public.run_club_role(p_user, n.club) in ('owner', 'admin')); $$;

-- ---------- VITA LIVE ----------
/* Sólo amistades elegidas una por una. Abrir otra sesión cierra la anterior. */
create or replace function public.run_live_people(p_user uuid, p_live uuid, p_people uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_person uuid; v_new integer; v_sent uuid[] := '{}'; v_sport text;
begin
  if cardinality(p_people) > 20 then raise exception 'RUN_LIMIT'; end if;
  select sport into v_sport from public.run_lives where id = p_live and user_id = p_user and ended_at is null and expires_at > now() for update;
  if v_sport is null then raise exception 'RUN_GONE'; end if;
  delete from public.run_live_viewers where live = p_live and not (user_id = any(p_people));
  foreach v_person in array p_people loop
    if public.social_are_friends(p_user, v_person) and not public.social_blocked(p_user, v_person) then
      insert into public.run_live_viewers (live, user_id) values (p_live, v_person) on conflict do nothing;
      get diagnostics v_new = row_count;
      if v_new > 0 then v_sent := v_sent || v_person; perform public.social_notify(v_person, p_user, 'run_live', p_live, null); end if;
    end if;
  end loop;
  return to_jsonb(v_sent);
end $$;
create or replace function public.run_live_start(p_user uuid, p_live uuid, p_sport text, p_hours integer, p_people uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  update public.run_lives set ended_at = now(), payload = null where user_id = p_user and ended_at is null and id <> p_live;
  update public.run_lives set ended_at = expires_at, payload = null where ended_at is null and expires_at < now();
  delete from public.run_lives where user_id = p_user and ended_at < now() - interval '2 days';
  insert into public.run_lives (id, user_id, sport, expires_at) values (p_live, p_user, p_sport, now() + make_interval(hours => least(greatest(p_hours, 1), 12))) on conflict (id) do nothing;
  return public.run_live_people(p_user, p_live, p_people);
end $$;
create or replace function public.run_live_update(p_user uuid, p_live uuid, p_payload text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.run_lives set payload = p_payload, updated_at = now() where id = p_live and user_id = p_user and ended_at is null and expires_at > now();
  return found;
end $$;
create or replace function public.run_live_end(p_user uuid, p_live uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.run_lives set ended_at = now(), payload = null where user_id = p_user and ended_at is null and (p_live is null or id = p_live);
  delete from public.social_notices where kind = 'run_live' and actor = p_user and (p_live is null or entity = p_live);
end $$;
/* La vista exige, cada vez, que siga abierta, que se haya elegido a esa persona y que sigan siendo amistades. */
create or replace function public.run_live_get(p_user uuid, p_live uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_rows jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'user', l.user_id, 'person', public.social_person(l.user_id), 'sport', l.sport, 'startedAt', l.started_at, 'updatedAt', l.updated_at, 'expiresAt', l.expires_at, 'payload', case when p_live is not null then l.payload end) order by l.started_at desc), '[]') into v_rows
    from public.run_lives l join public.run_live_viewers v on v.live = l.id and v.user_id = p_user
    where l.ended_at is null and l.expires_at > now() and (p_live is null or l.id = p_live) and public.social_are_friends(p_user, l.user_id) and not public.social_blocked(p_user, l.user_id);
  if p_live is not null then update public.run_live_viewers set seen_at = now() where live = p_live and user_id = p_user; end if;
  return v_rows;
end $$;
create or replace function public.run_live_mine(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', l.id, 'startedAt', l.started_at, 'updatedAt', l.updated_at, 'expiresAt', l.expires_at, 'people', coalesce((select jsonb_agg(public.social_person(v.user_id) || jsonb_build_object('seenAt', v.seen_at)) from public.run_live_viewers v where v.live = l.id), '[]'))
  from public.run_lives l where l.user_id = p_user and l.ended_at is null and l.expires_at > now();
$$;

-- ---------- Avisos, retos y moderación que ya existían ----------
alter table public.social_notices drop constraint if exists social_notices_kind_check;
alter table public.social_notices add constraint social_notices_kind_check check (kind in ('request', 'accepted', 'follow', 'like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention', 'tag', 'story_like', 'story_mention', 'story_repost', 'story_answer', 'message', 'cheer', 'challenge', 'challenge_joined', 'workout_accepted', 'missed_call', 'moment_reaction', 'game_invite', 'game_turn', 'game_over', 'live', 'shop_order', 'shop_message', 'shop_question', 'shop_answer', 'shop_review', 'shop_saved', 'run_live', 'run_club', 'run_event'));

alter table public.social_challenges drop constraint if exists social_challenges_metric_check;
alter table public.social_challenges add constraint social_challenges_metric_check check (metric in ('sessions', 'minutes', 'active_days', 'meal_days', 'plan', 'run_km', 'run_days'));

create or replace function public.social_quiet_group(p_kind text) returns text
language sql immutable set search_path = public as $$
  select case when p_kind like 'shop\_%' then 'shop' when p_kind like 'game\_%' then 'games' when p_kind in ('message', 'missed_call') then 'messages'
    when p_kind in ('like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention', 'tag', 'story_repost', 'story_like', 'story_mention', 'story_answer', 'moment_reaction', 'live') then 'posts'
    when p_kind in ('cheer', 'challenge', 'challenge_joined', 'workout_accepted', 'run_club', 'run_event') then 'challenges' else 'people' end;
$$;

create or replace function public.social_score(p_user uuid, p_metric text, p_from date, p_to date, p_weekly_target integer) returns integer
language sql stable security definer set search_path = public as $$
  select case when p_metric like 'run\_%' then (
    -- Con tope diario: un reto no debe premiar correr de más. Las bicis no cuentan en kilómetros a pie.
    select case when p_metric = 'run_km' then floor(coalesce(sum(least(meters, 20000)), 0) / 1000)::integer else count(*)::integer end
    from (select day, sum(meters) as meters from public.run_scores where user_id = p_user and day between p_from and p_to and hidden_at is null and (p_metric = 'run_days' or family <> 'ride') group by day) d)
  else case p_metric
    when 'sessions' then coalesce(sum(least(sessions, 2)), 0)::integer
    when 'minutes' then coalesce(sum(least(minutes, 120)), 0)::integer
    when 'active_days' then count(*) filter (where active)::integer
    when 'meal_days' then count(*) filter (where meals > 0)::integer
    else least(100, round(100.0 * coalesce(sum(least(sessions, 2)), 0) / greatest(1, round(p_weekly_target * (p_to - p_from + 1) / 7.0))))::integer
  end end
  from public.social_days where user_id = p_user and day between p_from and p_to;
$$;

create or replace function public.social_report(p_user uuid, p_type text, p_id uuid, p_reason text, p_evidence jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_text text; v_evidence jsonb;
begin
  if not exists (select 1 from public.social_profiles where user_id = p_user) then raise exception 'USERNAME_REQUIRED'; end if;
  if p_type = 'post' then select author, body into v_author, v_text from public.social_posts where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'comment' then select c.author, c.body into v_author, v_text from public.social_comments c join public.social_posts p on p.id = c.post_id where c.id = p_id and public.social_can_see(p_user, p.author, p.audience);
  elsif p_type = 'story' then select author, body into v_author, v_text from public.social_stories s where id = p_id and (public.social_can_see(p_user, author, audience) or public.social_story_names(p_user, s));
  elsif p_type = 'moment' then select author, body into v_author, v_text from public.social_moments where id = p_id and public.social_can_see(p_user, author, audience);
  elsif p_type = 'message' then
    -- Sólo se conoce lo que quien reporta decidió mandar de ese mensaje.
    select sender, body into v_author, v_text from public.social_messages m where id = p_id and event is null and (recipient = p_user or exists (select 1 from public.social_group_members g where g.group_id = m.group_id and g.user_id = p_user and m.created_at >= g.joined_at));
    v_evidence := p_evidence; v_text := coalesce(nullif(p_evidence->>'text', ''), v_text);
  elsif p_type = 'person' then select user_id, about into v_author, v_text from public.social_meet where user_id = p_id and active and hidden_at is null;
  elsif p_type = 'live' then select host, title into v_author, v_text from public.live_rooms where id = p_id and public.social_can_see(p_user, host, audience);
  elsif p_type = 'run_segment' then select author, name into v_author, v_text from public.run_segments s where id = p_id and public.run_segment_visible(p_user, s);
  elsif p_type = 'run_effort' then select e.user_id, s.name || ' · ' || e.seconds || ' s' into v_author, v_text from public.run_efforts e join public.run_segments s on s.id = e.segment where e.id = p_id and public.run_segment_visible(p_user, s);
  elsif p_type = 'run_club' then select created_by, name || E'\n' || about into v_author, v_text from public.run_clubs where id = p_id and (is_open or public.run_club_role(p_user, id) is not null);
  elsif p_type = 'run_event' then select e.created_by, e.name || E'\n' || e.place || E'\n' || e.note into v_author, v_text from public.run_club_events e where e.id = p_id and public.run_club_role(p_user, e.club) is not null;
  elsif p_type = 'run_note' then select author, body into v_author, v_text from public.run_club_notes n where n.id = p_id and public.run_club_role(p_user, n.club) is not null;
  end if;
  if v_author is null or v_author = p_user then raise exception 'POST_NOT_FOUND'; end if;
  if not exists (select 1 from public.social_reports where reporter = p_user and content_id = p_id) then
    insert into public.social_reports (reporter, reported, reported_username, reason, content_type, content_id, excerpt, evidence)
    values (p_user, v_author, (select username from public.social_profiles where user_id = v_author), p_reason, p_type, p_id, left(v_text, case when p_type = 'message' then 2000 else 300 end), v_evidence);
  end if;
  insert into public.social_hidden (user_id, content_id) values (p_user, p_id) on conflict do nothing;
  -- Tres personas distintas lo sacan de la vista mientras se revisa.
  if (select count(distinct reporter) from public.social_reports where content_id = p_id and closed_at is null) >= 3 then
    update public.social_posts set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.social_comments set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.social_moments set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.social_stories set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.live_rooms set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.run_segments set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.run_efforts set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.run_clubs set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.run_club_events set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    update public.run_club_notes set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    if p_type = 'person' then update public.social_meet set hidden_at = coalesce(hidden_at, now()) where user_id = p_id; end if;
  end if;
end $$;

create or replace function public.social_staff_content(p_type text, p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case p_type
    when 'post' then (select jsonb_build_object('body', body, 'photos', to_jsonb(photos), 'video', video, 'hidden', hidden_at is not null) from public.social_posts where id = p_id)
    when 'comment' then (select jsonb_build_object('body', body, 'hidden', hidden_at is not null) from public.social_comments where id = p_id)
    when 'story' then (select jsonb_build_object('body', body, 'photos', to_jsonb(array_remove(array[photo, media->>'overlay'], null)), 'video', media->>'video', 'hidden', hidden_at is not null) from public.social_stories where id = p_id)
    when 'moment' then (select jsonb_build_object('body', body, 'photos', to_jsonb(array_remove(array[photo, front], null)), 'hidden', hidden_at is not null) from public.social_moments where id = p_id)
    when 'person' then (select jsonb_build_object('body', about, 'hidden', hidden_at is not null) from public.social_meet where user_id = p_id)
    when 'product' then (select jsonb_build_object('body', title || E'\n' || body, 'photos', to_jsonb(photos), 'hidden', hidden_at is not null) from public.shop_products where id = p_id and deleted_at is null)
    when 'question' then (select jsonb_build_object('body', body, 'hidden', hidden_at is not null) from public.shop_questions where id = p_id)
    when 'ad' then (select jsonb_build_object('body', headline || E'\n' || body, 'hidden', hidden_at is not null) from public.ad_campaigns where id = p_id and deleted_at is null)
    when 'live' then (select jsonb_build_object('body', title || E'\n' || coalesce((select string_agg('@' || a.username || ': ' || c.body, E'\n' order by c.n) from (select * from public.live_comments where room = p_id and kind = 'text' order by n desc limit 20) c join public.social_profiles a on a.user_id = c.author), ''), 'hidden', hidden_at is not null) from public.live_rooms where id = p_id)
    when 'run_segment' then (select jsonb_build_object('body', name, 'hidden', hidden_at is not null) from public.run_segments where id = p_id)
    when 'run_effort' then (select jsonb_build_object('body', s.name || E'\n' || e.seconds || ' s · ' || round(s.meters) || ' m · ' || e.day, 'hidden', e.hidden_at is not null) from public.run_efforts e join public.run_segments s on s.id = e.segment where e.id = p_id)
    when 'run_club' then (select jsonb_build_object('body', name || E'\n' || about, 'hidden', hidden_at is not null) from public.run_clubs where id = p_id)
    when 'run_event' then (select jsonb_build_object('body', name || E'\n' || place || E'\n' || note, 'hidden', hidden_at is not null) from public.run_club_events where id = p_id)
    when 'run_note' then (select jsonb_build_object('body', body, 'hidden', hidden_at is not null) from public.run_club_notes where id = p_id) end;
$$;

create or replace function public.social_staff_close(p_user uuid, p_type text, p_id uuid, p_remove boolean) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_files text[] := '{}'; v_author uuid;
begin
  if not public.social_is_staff(p_user) then raise exception 'STAFF_ONLY'; end if;
  select reported into v_author from public.social_reports where coalesce(content_id, reported) = p_id limit 1;
  if p_remove then
    if p_type = 'post' then select author into v_author from public.social_posts where id = p_id; if found then v_files := public.social_delete_post(v_author, p_id); end if;
    elsif p_type = 'story' then select author into v_author from public.social_stories where id = p_id; if found then v_files := public.social_delete_story(v_author, p_id); end if;
    elsif p_type = 'moment' then select author into v_author from public.social_moments where id = p_id; if found then v_files := public.social_delete_moment(v_author, p_id); end if;
    elsif p_type = 'comment' then delete from public.social_comments where id = p_id;
    elsif p_type = 'message' then select sender into v_author from public.social_messages where id = p_id and deleted_at is null; if found then v_files := public.social_delete_message(v_author, p_id); end if;
    elsif p_type = 'person' then update public.social_meet set hidden_at = coalesce(hidden_at, now()) where user_id = p_id;
    elsif p_type = 'product' then update public.shop_products set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'question' then update public.shop_questions set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'live' then update public.live_rooms set hidden_at = coalesce(hidden_at, now()), ended_at = coalesce(ended_at, now()) where id = p_id;
    elsif p_type = 'ad' then update public.ad_campaigns set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'run_segment' then update public.run_segments set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'run_effort' then update public.run_efforts set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'run_club' then update public.run_clubs set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'run_event' then update public.run_club_events set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'run_note' then update public.run_club_notes set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    end if;
  else
    update public.social_posts set hidden_at = null where id = p_id; update public.social_comments set hidden_at = null where id = p_id;
    update public.social_stories set hidden_at = null where id = p_id; update public.social_moments set hidden_at = null where id = p_id;
    update public.live_rooms set hidden_at = null where id = p_id;
    update public.shop_products set hidden_at = null where id = p_id; update public.shop_questions set hidden_at = null where id = p_id; update public.ad_campaigns set hidden_at = null where id = p_id;
    update public.run_segments set hidden_at = null where id = p_id;
    update public.run_efforts set hidden_at = null where id = p_id;
    update public.run_clubs set hidden_at = null where id = p_id;
    update public.run_club_events set hidden_at = null where id = p_id;
    update public.run_club_notes set hidden_at = null where id = p_id;
    if p_type = 'person' then update public.social_meet set hidden_at = null where user_id = p_id; end if;
  end if;
  -- Las copias de un chat se borran en cuanto se decide.
  select v_files || coalesce(array_agg(file), '{}') into v_files from public.social_reports r, jsonb_array_elements_text(coalesce(r.evidence->'photos', '[]'::jsonb)) file where coalesce(r.content_id, r.reported) = p_id;
  update public.social_reports set closed_at = now(), outcome = case when p_remove then 'removed' else 'kept' end, evidence = null, excerpt = case when content_type = 'message' then null else excerpt end where coalesce(content_id, reported) = p_id and closed_at is null;
  insert into public.social_staff_log (staff, action, content_type, content_id, person) values (p_user, case when p_remove then 'remove' else 'keep' end, p_type, p_id, v_author);
  return v_files;
end $$;

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'run\_%' or proname in ('social_quiet_group', 'social_score', 'social_report', 'social_staff_content', 'social_staff_close')) loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
