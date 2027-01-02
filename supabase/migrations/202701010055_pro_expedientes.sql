-- VITAMATE PRO: el expediente es responsabilidad de quien lo lleva. Puede exportarlo, respaldarlo, restaurarlo y borrarlo.
-- Sólo agrega una tabla y funciones, y amplía pro_file_ok. Nada existente se borra al aplicarla.
--
-- Reglas:
--   · Al terminar la relación, el profesional deja de ver lo que la persona compartía, pero conserva lo que él escribió.
--   · Borrar expedientes necesita la palabra de confirmación, también aquí: no basta con que la pantalla la pida.
--   · Lo restaurado vive aparte (pro_archive) y sólo lo ve su dueño; no crea relaciones ni permisos con nadie.

create table if not exists public.pro_archive (
  pro uuid not null references public.pro_profiles (user_id) on delete cascade, source uuid not null,
  /** «case» es el expediente; «plan:versión» cada plan. Van separados porque juntos no caben en una respuesta. */
  part text not null check (char_length(part) <= 60), label text not null default '', payload text not null, created_at timestamptz not null default now(),
  primary key (pro, source, part)
);
alter table public.pro_archive enable row level security;
revoke all on public.pro_archive from public, anon, authenticated;

/** Una relación de este profesional, activa o terminada. Las solicitudes sin aceptar no tienen expediente. */
create or replace function public.pro_own_link(p_user uuid, p_link uuid) returns public.pro_links
language plpgsql stable security definer set search_path = public as $$
declare v public.pro_links;
begin
  perform public.pro_need(p_user);
  select * into v from public.pro_links where id = p_link and pro = p_user and started_at is not null and state <> 'requested';
  return v;
end $$;

/** Todos los expedientes que lleva: de relaciones activas, terminadas y restaurados de un respaldo. */
create or replace function public.pro_cases(p_user uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.pro_need(p_user);
  return jsonb_build_object(
    'cases', coalesce((select jsonb_agg(to_jsonb(x) order by x.state, x.name) from (
      select l.id, public.pro_name(l.patient) "name", l.state, l.kinds, l.started_at "since", l.ended_at "endedAt",
        (select count(*) from public.pro_records r where r.link_id = l.id) "records", (select count(*) from public.pro_plans a where a.link_id = l.id and (a.version > 0 or a.draft is not null)) "plans", (select count(*) from public.pro_forms f where f.link_id = l.id) "forms"
      from public.pro_links l where l.pro = p_user and l.started_at is not null and l.state <> 'requested') x where x.state = 'active' or x.records + x.plans + x.forms > 0), '[]'),
    'restored', coalesce((select jsonb_agg(jsonb_build_object('id', a.source, 'label', a.label, 'at', a.created_at, 'plans', (select count(*) from public.pro_archive b where b.pro = p_user and b.source = a.source and b.part <> 'case')) order by a.created_at desc) from public.pro_archive a where a.pro = p_user and a.part = 'case'), '[]'));
end $$;

/** Un expediente completo, sin el contenido de los planes. Queda en la bitácora que la persona puede consultar. */
create or replace function public.pro_case(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_links := public.pro_own_link(p_user, (p->>'id')::uuid); v_old public.pro_archive;
begin
  if v.id is null then
    select * into v_old from public.pro_archive where pro = p_user and source = (p->>'id')::uuid and part = 'case';
    if v_old.source is null then raise exception 'PRO_LINK'; end if;
    return jsonb_build_object('restored', jsonb_build_object('payload', v_old.payload, 'at', v_old.created_at));
  end if;
  perform public.pro_log(p_user, v.patient, 'case_export', v.id);
  return jsonb_build_object('case', jsonb_build_object('id', v.id, 'name', public.pro_name(v.patient), 'state', v.state, 'kinds', v.kinds, 'since', v.started_at, 'endedAt', v.ended_at),
    'pro', (select jsonb_build_object('name', a.card->>'name', 'org', (select name from public.pro_orgs where id = v.org_id), 'licensed', a.licensed, 'place', a.card->>'place', 'city', a.card->>'city', 'phone', a.card->>'phone', 'email', a.card->>'email',
      'credentials', coalesce((select jsonb_agg(jsonb_build_object('kind', c.kind, 'area', c.area, 'title', c.title, 'institution', c.institution, 'number', c.number) order by c.kind desc) from public.pro_credentials c where c.user_id = p_user and c.state = 'valid'), '[]')) from public.pro_profiles a where a.user_id = p_user),
    'records', coalesce((select jsonb_agg(to_jsonb(r) - 'patient' - 'author' - 'link_id' - 'team' order by r.day desc, r.created_at desc) from public.pro_records r where r.link_id = v.id), '[]'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'title', a.title, 'state', a.state, 'version', a.version, 'draft', a.draft is not null,
      'versions', coalesce((select jsonb_agg(jsonb_build_object('version', n.version, 'title', n.title, 'starts', n.starts, 'ends', n.ends, 'publishedAt', n.published_at) order by n.version desc) from public.pro_plan_versions n where n.plan_id = a.id), '[]')) order by a.created_at desc) from public.pro_plans a where a.link_id = v.id and (a.version > 0 or a.draft is not null)), '[]'),
    'forms', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'every', f.every, 'starts', f.starts, 'active', f.active, 'payload', f.payload) order by f.created_at) from public.pro_forms f where f.link_id = v.id), '[]'),
    'answers', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'form', n.form_id, 'day', n.day, 'payload', n.payload) order by n.day) from public.pro_answers n where n.link_id = v.id), '[]'),
    'appointments', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'starts', c.starts, 'ends', c.ends, 'timezone', c.timezone, 'modality', c.modality, 'state', c.state, 'payload', c.payload) order by c.starts desc) from public.pro_appointments c where c.link_id = v.id), '[]'),
    'consents', coalesce((select jsonb_agg(jsonb_build_object('scope', c.scope, 'granted', c.granted, 'version', c.version, 'at', c.at) order by c.at, c.id) from public.pro_consents c where c.link_id = v.id), '[]'));
end $$;

/** El contenido de una versión de un plan; la versión 0 es el borrador. */
create or replace function public.pro_case_plan(p_user uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v public.pro_links := public.pro_own_link(p_user, (p->>'id')::uuid); v_version integer := (p->>'version')::integer; v_plan public.pro_plans; v_payload text;
begin
  if v.id is null then
    select payload into v_payload from public.pro_archive where pro = p_user and source = (p->>'id')::uuid and part = (p->>'plan') || ':' || v_version;
    if v_payload is null then raise exception 'PRO_PLAN'; end if;
    return jsonb_build_object('restored', v_payload);
  end if;
  select * into v_plan from public.pro_plans where id = (p->>'plan')::uuid and link_id = v.id;
  v_payload := case when v_version = 0 then v_plan.draft else (select payload from public.pro_plan_versions where plan_id = v_plan.id and version = v_version) end;
  if v_payload is null then raise exception 'PRO_PLAN'; end if;
  return jsonb_build_object('kind', v_plan.kind, 'title', v_plan.title, 'payload', v_payload);
end $$;

/** Borra expedientes para siempre. Una relación activa termina primero, con su aviso. La conversación y la constancia de lo autorizado se quedan: son también de la persona. */
create or replace function public.pro_erase(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v public.pro_links; v_tell jsonb := '[]'; v_files jsonb := '[]'; v_old jsonb := '[]'; v_count integer := 0;
begin
  perform public.pro_need(p_user);
  if p->>'word' is distinct from 'BORRAR' then raise exception 'PRO_CONFIRM'; end if;
  foreach v_id in array public.pro_texts(p->'ids')::uuid[] loop
    v := public.pro_own_link(p_user, v_id);
    if v.id is not null then
      if v.state = 'active' then v_tell := v_tell || (public.pro_unlink(p_user, jsonb_build_object('id', v.id))->'tell'); end if;
      v_files := v_files || coalesce((select jsonb_agg(jsonb_build_object('link', r.link_id, 'id', r.id, 'payload', r.payload)) from public.pro_records r where r.link_id = v.id and r.kind = 'document'), '[]');
      delete from public.pro_records where link_id = v.id;
      delete from public.pro_plans where link_id = v.id;
      delete from public.pro_forms where link_id = v.id;
      delete from public.pro_proposals where link_id = v.id;
      update public.pro_appointments set payload = null, updated_at = now() where link_id = v.id;
      perform public.pro_log(p_user, v.patient, 'case_erase', v.id); v_count := v_count + 1;
    elsif exists (select 1 from public.pro_archive where pro = p_user and source = v_id) then
      v_old := v_old || coalesce((select jsonb_agg(jsonb_build_object('source', source, 'payload', payload)) from public.pro_archive where pro = p_user and source = v_id and part = 'case'), '[]');
      delete from public.pro_archive where pro = p_user and source = v_id;
      perform public.pro_log(p_user, null, 'case_erase', v_id); v_count := v_count + 1;
    end if;
  end loop;
  return jsonb_build_object('erased', v_count, 'files', v_files, 'restored', v_old, 'tell', v_tell);
end $$;

/** Guarda una parte de un respaldo. Repetirlo no duplica, y lo que todavía está vivo en la cuenta no se toca. */
create or replace function public.pro_restore(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.pro_need(p_user);
  if p ? 'template' then
    if exists (select 1 from public.pro_templates where pro = p_user and id in ((p->>'template')::uuid, (p->>'id')::uuid)) then return jsonb_build_object('skipped', true); end if;
    if (select count(*) from public.pro_templates where pro = p_user) >= 1000 then raise exception 'PRO_TEMPLATES'; end if;
    insert into public.pro_templates (id, pro, kind, title, payload) values ((p->>'id')::uuid, p_user, p->>'kind', p->>'title', p->>'payload') on conflict (id) do nothing;
    return jsonb_build_object('skipped', false);
  end if;
  if exists (select 1 from public.pro_links l where l.id = (p->>'source')::uuid and l.pro = p_user and (exists (select 1 from public.pro_records where link_id = l.id) or exists (select 1 from public.pro_plans where link_id = l.id))) then return jsonb_build_object('skipped', true); end if;
  if (select count(*) from public.pro_archive where pro = p_user) >= 20000 then raise exception 'PRO_LIMIT'; end if;
  insert into public.pro_archive (pro, source, part, label, payload) values (p_user, (p->>'source')::uuid, p->>'part', coalesce(p->>'label', ''), p->>'payload')
  on conflict (pro, source, part) do update set label = excluded.label, payload = excluded.payload;
  if p->>'part' = 'case' then perform public.pro_log(p_user, null, 'case_restore', (p->>'source')::uuid); end if;
  return jsonb_build_object('skipped', false);
end $$;

/** Pasa registros restaurados a una relación activa. Nada queda visible para la persona hasta que el profesional lo decida con un registro nuevo. */
create or replace function public.pro_adopt(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_links := public.pro_need_link(p_user, (p->>'link')::uuid); v_me public.pro_profiles := public.pro_need(p_user); v_one jsonb; v_done integer := 0; v_left integer := 0; v_rows integer;
begin
  if not exists (select 1 from public.pro_archive where pro = p_user and source = (p->>'id')::uuid and part = 'case') then raise exception 'PRO_LINK'; end if;
  for v_one in select * from jsonb_array_elements(p->'records') loop
    if not (v_one->>'area' = any (v.kinds) and v_one->>'area' = any (v_me.approved)) or (v_one->>'kind' = 'history' and v_one->>'area' = 'nutrition' and not v_me.licensed) then v_left := v_left + 1; continue; end if;
    insert into public.pro_records (id, link_id, patient, author, area, kind, replaces, day, payload, created_at)
    values ((v_one->>'id')::uuid, v.id, v.patient, p_user, v_one->>'area', v_one->>'kind', (v_one->>'replaces')::uuid, (v_one->>'day')::date, v_one->>'payload', least((v_one->>'at')::timestamptz, now())) on conflict (id) do nothing;
    get diagnostics v_rows = row_count; v_done := v_done + v_rows;
  end loop;
  perform public.pro_log(p_user, v.patient, 'case_adopt', v.id);
  return jsonb_build_object('added', v_done, 'left', v_left);
end $$;

/** Qué queda de alguien en VITAMATE PRO, para avisarle antes de borrar su cuenta y para quitar después sus archivos. */
create or replace function public.pro_traces(p_user uuid, p jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cases', (select count(*) from public.pro_links l where l.pro = p_user and l.started_at is not null and (l.state = 'active' or exists (select 1 from public.pro_records where link_id = l.id) or exists (select 1 from public.pro_plans where link_id = l.id) or exists (select 1 from public.pro_forms where link_id = l.id)))
      + (select count(*) from public.pro_archive where pro = p_user and part = 'case'),
    'links', coalesce((select jsonb_agg(id) from public.pro_links where pro = p_user or patient = p_user), '[]')); $$;

/** Como antes, más: el profesional sigue leyendo los archivos de sus expedientes terminados, y los suyos restaurados. */
create or replace function public.pro_file_ok(p_user uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_folder text := split_part(p->>'path', '/', 1); v_id uuid := split_part(p->>'path', '/', 2)::uuid; v_write boolean := coalesce((p->>'write')::boolean, false); v public.pro_links;
begin
  if v_folder = 'credential' then return jsonb_build_object('ok', v_id = p_user or (not v_write and exists (select 1 from public.social_staff where user_id = p_user and owner))); end if;
  if v_folder = 'photo' then return jsonb_build_object('ok', v_id = p_user or (not v_write and exists (select 1 from public.pro_profiles where user_id = v_id and state = 'verified'))); end if;
  if v_folder = 'archive' then perform public.pro_need(p_user); return jsonb_build_object('ok', v_id = p_user and p->>'mfa' is distinct from 'false'); end if;
  if v_folder <> 'link' then return jsonb_build_object('ok', false); end if;
  if not v_write and p->>'mfa' is distinct from 'false' and (public.pro_own_link(p_user, v_id)).state = 'ended' then return jsonb_build_object('ok', true); end if;
  v := public.pro_side(p_user, v_id, v_write, p->>'mfa');
  return jsonb_build_object('ok', true);
exception when others then
  -- Quien no es profesional llega aquí por pro_own_link: todavía puede ser la persona de esa relación.
  if v_folder = 'link' then begin v := public.pro_side(p_user, v_id, v_write, p->>'mfa'); return jsonb_build_object('ok', true); exception when others then null; end; end if;
  return jsonb_build_object('ok', false);
end $$;

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in ('pro_own_link', 'pro_cases', 'pro_case', 'pro_case_plan', 'pro_erase', 'pro_restore', 'pro_adopt', 'pro_traces', 'pro_file_ok') loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
grant select, insert, update, delete on public.pro_archive to service_role;
