-- VITAMATE PRO: profesionales, pacientes, consentimiento, planes, seguimiento, agenda, mensajes y equipos.
-- Sólo agrega tablas y funciones. Nada existente cambia ni se borra.
--
-- Reglas que viven aquí y no en la pantalla:
--   · Ser profesional lo decide una persona del equipo de VITAMATE que revisó los documentos, nunca el cliente.
--   · Un profesional sólo ve a quien tiene una relación activa con él, y de esa persona sólo lo que ella autorizó.
--   · El contenido sensible llega ya cifrado por la API (payload); la base guarda lo mínimo para ordenar y avisar.
--   · Expediente, consentimientos, versiones publicadas y bitácora no se editan: se agrega otro renglón.

create table if not exists public.pro_limits (
  plan text primary key check (plan in ('free', 'individual', 'advanced', 'clinic', 'enterprise')),
  patients integer, members integer not null, templates integer, rank integer not null
);
-- Sin precios: esos dependen de una decisión comercial pendiente.
insert into public.pro_limits (plan, patients, members, templates, rank) values
  ('free', 5, 1, 20, 0), ('individual', 40, 1, 200, 1), ('advanced', 150, 3, null, 2), ('clinic', 600, 20, null, 3), ('enterprise', null, 200, null, 4)
on conflict (plan) do nothing;

/** Interruptores de VITAMATE PRO. «secondary_use» sigue apagado hasta tener revisión jurídica, técnica y de privacidad. */
create table if not exists public.pro_switches (key text primary key, enabled boolean not null default false, note text, updated_at timestamptz not null default now());
insert into public.pro_switches (key, enabled, note) values ('secondary_use', false, 'Uso de plantillas o indicadores para mejorar la planeación. Requiere revisión jurídica, técnica y de privacidad.') on conflict (key) do nothing;

create table if not exists public.pro_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  kinds text[] not null default '{}' check (kinds <@ array['nutrition', 'training']),
  /** Lo que el equipo de VITAMATE comprobó; puede ser menos de lo que la persona pidió. */
  approved text[] not null default '{}' check (approved <@ array['nutrition', 'training']),
  /** Sólo con cédula comprobada: un certificado deportivo no convierte a nadie en profesional de la salud. */
  licensed boolean not null default false,
  state text not null default 'draft' check (state in ('draft', 'pending', 'review', 'verified', 'rejected', 'suspended')),
  card jsonb not null default '{}'::jsonb,
  code text not null unique default lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  open_code boolean not null default false,
  listed boolean not null default false,
  plan text not null default 'free' references public.pro_limits (plan),
  terms_version integer, terms_at timestamptz,
  submitted_at timestamptz, reviewed_at timestamptz, reviewed_by uuid references auth.users (id) on delete set null, reason text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (state <> 'verified' or cardinality(approved) > 0)
);
create table if not exists public.pro_credentials (
  id uuid primary key, user_id uuid not null references public.pro_profiles (user_id) on delete cascade,
  kind text not null check (kind in ('license', 'degree', 'certificate')), area text not null check (area in ('nutrition', 'training')),
  title text not null, institution text not null default '', number text, year integer, file text,
  state text not null default 'pending' check (state in ('pending', 'valid', 'rejected')), reviewed_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists pro_credentials_user_idx on public.pro_credentials (user_id);

create table if not exists public.pro_orgs (
  id uuid primary key default gen_random_uuid(), name text not null check (char_length(name) between 2 and 80), kind text not null check (kind in ('clinic', 'gym')),
  logo text, created_by uuid references auth.users (id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.pro_members (
  org_id uuid not null references public.pro_orgs (id) on delete cascade, user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'professional', 'assistant')), state text not null default 'invited' check (state in ('invited', 'active')),
  created_at timestamptz not null default now(), primary key (org_id, user_id)
);
create index if not exists pro_members_user_idx on public.pro_members (user_id);

create table if not exists public.pro_invites (
  id uuid primary key, pro uuid not null references public.pro_profiles (user_id) on delete cascade, org_id uuid references public.pro_orgs (id) on delete set null,
  /** Sólo la huella: quien lea la base no puede usar la invitación. */
  token_hash text not null unique, kinds text[] not null, scopes text[] not null, payload text,
  expires_at timestamptz not null, used_at timestamptz, used_by uuid references auth.users (id) on delete set null, revoked_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists pro_invites_pro_idx on public.pro_invites (pro, created_at desc);

create table if not exists public.pro_links (
  id uuid primary key default gen_random_uuid(), pro uuid not null references public.pro_profiles (user_id) on delete cascade, patient uuid not null references auth.users (id) on delete cascade,
  org_id uuid references public.pro_orgs (id) on delete set null, kinds text[] not null check (cardinality(kinds) > 0 and kinds <@ array['nutrition', 'training']),
  state text not null check (state in ('requested', 'active', 'ended')), invite uuid references public.pro_invites (id) on delete set null,
  created_at timestamptz not null default now(), started_at timestamptz, ended_at timestamptz, ended_by uuid, check (pro <> patient)
);
create unique index if not exists pro_links_pair_idx on public.pro_links (pro, patient) where state <> 'ended';
create index if not exists pro_links_patient_idx on public.pro_links (patient, state);
create index if not exists pro_links_org_idx on public.pro_links (org_id) where org_id is not null;

create table if not exists public.pro_grants (link_id uuid not null references public.pro_links (id) on delete cascade, scope text not null, since timestamptz not null default now(), primary key (link_id, scope));
create table if not exists public.pro_consents (
  id bigint generated always as identity primary key, link_id uuid not null references public.pro_links (id) on delete cascade, patient uuid not null references auth.users (id) on delete cascade,
  scope text not null, granted boolean not null, version integer not null, at timestamptz not null default now()
);
create index if not exists pro_consents_link_idx on public.pro_consents (link_id, at);

create table if not exists public.pro_records (
  id uuid primary key, link_id uuid not null references public.pro_links (id) on delete cascade, patient uuid not null references auth.users (id) on delete cascade, author uuid not null references auth.users (id) on delete cascade,
  /** El expediente de salud y el seguimiento deportivo se llevan aparte. */
  area text not null check (area in ('nutrition', 'training')), kind text not null check (kind in ('history', 'assessment', 'measurement', 'note', 'document', 'goal', 'summary')),
  /** Corregir es agregar otro renglón que dice a cuál sustituye. */
  replaces uuid references public.pro_records (id) on delete cascade, shared boolean not null default false, team boolean not null default false,
  day date not null, payload text not null, created_at timestamptz not null default now()
);
create index if not exists pro_records_link_idx on public.pro_records (link_id, day desc);
create index if not exists pro_records_patient_idx on public.pro_records (patient, kind, day desc);

create table if not exists public.pro_plans (
  id uuid primary key, link_id uuid not null references public.pro_links (id) on delete cascade, patient uuid not null references auth.users (id) on delete cascade, pro uuid not null references public.pro_profiles (user_id) on delete cascade,
  kind text not null check (kind in ('nutrition', 'training')), title text not null check (char_length(title) between 1 and 120),
  state text not null default 'draft' check (state in ('draft', 'offered', 'active', 'paused', 'ended')), version integer not null default 0,
  starts date, ends date, review_on date, draft text, rev integer not null default 1,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check (ends is null or starts is null or ends >= starts)
);
create unique index if not exists pro_plans_active_idx on public.pro_plans (patient, kind) where state = 'active';
create index if not exists pro_plans_link_idx on public.pro_plans (link_id, updated_at desc);
create table if not exists public.pro_plan_versions (
  plan_id uuid not null references public.pro_plans (id) on delete cascade, version integer not null, title text not null, payload text not null, starts date not null, ends date, review_on date,
  published_by uuid not null, published_at timestamptz not null default now(), primary key (plan_id, version)
);

create table if not exists public.pro_templates (
  id uuid primary key, pro uuid not null references public.pro_profiles (user_id) on delete cascade, org_id uuid references public.pro_orgs (id) on delete cascade,
  kind text not null check (kind in ('meal', 'training', 'recipe', 'food', 'exercise', 'checkin')), title text not null check (char_length(title) between 1 and 120), payload text not null, updated_at timestamptz not null default now()
);
create index if not exists pro_templates_pro_idx on public.pro_templates (pro, kind);
create index if not exists pro_templates_org_idx on public.pro_templates (org_id) where org_id is not null;

create table if not exists public.pro_forms (
  id uuid primary key, link_id uuid not null references public.pro_links (id) on delete cascade, patient uuid not null references auth.users (id) on delete cascade, title text not null,
  every text not null check (every in ('once', 'daily', 'weekly', 'biweekly', 'monthly')), starts date not null, active boolean not null default true, payload text not null, created_at timestamptz not null default now()
);
create index if not exists pro_forms_link_idx on public.pro_forms (link_id) where active;
create table if not exists public.pro_answers (
  id uuid primary key, form_id uuid not null references public.pro_forms (id) on delete cascade, link_id uuid not null references public.pro_links (id) on delete cascade, patient uuid not null references auth.users (id) on delete cascade,
  day date not null, payload text not null, created_at timestamptz not null default now(), seen_at timestamptz, unique (form_id, day)
);

create table if not exists public.pro_messages (
  id uuid primary key, link_id uuid not null references public.pro_links (id) on delete cascade, sender uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('text', 'file', 'request', 'help')), plan_id uuid references public.pro_plans (id) on delete set null,
  state text check (state in ('open', 'accepted', 'declined')), payload text not null, created_at timestamptz not null default now(), read_at timestamptz
);
create index if not exists pro_messages_link_idx on public.pro_messages (link_id, created_at desc);

create table if not exists public.pro_appointments (
  id uuid primary key, link_id uuid not null references public.pro_links (id) on delete cascade, pro uuid not null references public.pro_profiles (user_id) on delete cascade, patient uuid not null references auth.users (id) on delete cascade,
  starts timestamptz not null, ends timestamptz not null, timezone text not null, modality text not null check (modality in ('in_person', 'remote')),
  state text not null check (state in ('requested', 'proposed', 'confirmed', 'cancelled', 'done', 'missed')), made_by uuid not null, payload text, reminded_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check (ends > starts and ends <= starts + interval '8 hours')
);
create index if not exists pro_appointments_pro_idx on public.pro_appointments (pro, starts);
create index if not exists pro_appointments_patient_idx on public.pro_appointments (patient, starts);

create table if not exists public.pro_proposals (
  id uuid primary key, link_id uuid not null references public.pro_links (id) on delete cascade, patient uuid not null references auth.users (id) on delete cascade, kind text not null check (kind in ('nutrition', 'training')),
  state text not null default 'open' check (state in ('open', 'approved', 'rejected')), payload text not null, created_at timestamptz not null default now(), decided_at timestamptz
);
create index if not exists pro_proposals_link_idx on public.pro_proposals (link_id, state);

/** Plantillas que un profesional ofrece por su voluntad. Nadie las usa mientras «secondary_use» esté apagado. */
create table if not exists public.pro_contributions (
  id uuid primary key, pro uuid not null references public.pro_profiles (user_id) on delete cascade, template_id uuid references public.pro_templates (id) on delete set null,
  version integer not null, payload text not null, created_at timestamptz not null default now(), revoked_at timestamptz
);

create table if not exists public.pro_notices (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade, side text not null check (side in ('pro', 'patient')), kind text not null,
  link_id uuid references public.pro_links (id) on delete cascade, created_at timestamptz not null default now(), seen_at timestamptz, pushed_at timestamptz
);
create index if not exists pro_notices_user_idx on public.pro_notices (user_id, created_at desc);

create table if not exists public.pro_audit (
  id bigint generated always as identity primary key, actor uuid, patient uuid, action text not null, target uuid, at timestamptz not null default now()
);
create index if not exists pro_audit_patient_idx on public.pro_audit (patient, at desc);

do $$
declare v_table text;
begin
  foreach v_table in array array['pro_limits', 'pro_switches', 'pro_profiles', 'pro_credentials', 'pro_orgs', 'pro_members', 'pro_invites', 'pro_links', 'pro_grants', 'pro_consents', 'pro_records', 'pro_plans', 'pro_plan_versions', 'pro_templates', 'pro_forms', 'pro_answers', 'pro_messages', 'pro_appointments', 'pro_proposals', 'pro_contributions', 'pro_notices', 'pro_audit'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from public, anon, authenticated', v_table);
  end loop;
end $$;

/** Lo que ya quedó escrito no cambia. Borrar sólo ocurre al eliminar la cuenta o la relación. */
create or replace function public.pro_no_edit() returns trigger language plpgsql set search_path = public as $$ begin raise exception 'PRO_HISTORY'; end $$;
create or replace trigger pro_records_fixed before update on public.pro_records for each row execute function public.pro_no_edit();
create or replace trigger pro_consents_fixed before update on public.pro_consents for each row execute function public.pro_no_edit();
create or replace trigger pro_versions_fixed before update on public.pro_plan_versions for each row execute function public.pro_no_edit();
create or replace trigger pro_audit_fixed before update on public.pro_audit for each row execute function public.pro_no_edit();

-- ───────────── Piezas comunes ─────────────

create or replace function public.pro_log(p_actor uuid, p_patient uuid, p_action text, p_target uuid default null) returns void
language sql security definer set search_path = public as $$ insert into public.pro_audit (actor, patient, action, target) values (p_actor, p_patient, p_action, p_target); $$;

create or replace function public.pro_tell(p_to uuid, p_side text, p_kind text, p_link uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Varios avisos iguales sin abrir se juntan en uno.
  if exists (select 1 from public.pro_notices where user_id = p_to and side = p_side and kind = p_kind and link_id is not distinct from p_link and seen_at is null and created_at > now() - interval '10 minutes') then return; end if;
  insert into public.pro_notices (user_id, side, kind, link_id) values (p_to, p_side, p_kind, p_link);
end $$;

create or replace function public.pro_texts(p jsonb) returns text[]
language sql immutable set search_path = public as $$ select coalesce(array_agg(distinct x order by x), '{}') from jsonb_array_elements_text(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) x; $$;

/** Un profesional comprobado y en regla. Con `p_kind`, además autorizado para esa área. */
create or replace function public.pro_need(p_user uuid, p_kind text default null) returns public.pro_profiles
language plpgsql stable security definer set search_path = public as $$
declare v public.pro_profiles;
begin
  select * into v from public.pro_profiles where user_id = p_user;
  if v.user_id is null then raise exception 'PRO_ONLY'; end if;
  if v.state = 'suspended' then raise exception 'PRO_SUSPENDED'; end if;
  if v.state <> 'verified' then raise exception 'PRO_UNVERIFIED'; end if;
  if p_kind is not null and not (p_kind = any (v.approved)) then raise exception 'PRO_KIND'; end if;
  return v;
end $$;

/** La relación activa de este profesional. Cualquier otro motivo responde igual: no se revela si la persona existe. */
create or replace function public.pro_need_link(p_user uuid, p_link uuid, p_kind text default null, p_scope text default null) returns public.pro_links
language plpgsql stable security definer set search_path = public as $$
declare v public.pro_links;
begin
  perform public.pro_need(p_user, p_kind);
  select * into v from public.pro_links where id = p_link and pro = p_user and state = 'active';
  if v.id is null then raise exception 'PRO_LINK'; end if;
  if p_kind is not null and not (p_kind = any (v.kinds)) then raise exception 'PRO_KIND'; end if;
  if p_scope is not null and not exists (select 1 from public.pro_grants where link_id = v.id and scope = p_scope) then raise exception 'PRO_SCOPE'; end if;
  return v;
end $$;

/** La relación vista por cualquiera de los dos lados. Terminada, sólo la persona puede seguir leyendo. */
create or replace function public.pro_side(p_user uuid, p_link uuid, p_write boolean default true, p_mfa text default null) returns public.pro_links
language plpgsql stable security definer set search_path = public as $$
declare v public.pro_links;
begin
  select * into v from public.pro_links where id = p_link and (pro = p_user or patient = p_user);
  if v.id is null or (v.state <> 'active' and (p_write or v.pro = p_user or v.state = 'requested')) then raise exception 'PRO_LINK'; end if;
  if v.pro = p_user then
    perform public.pro_need(p_user);
    -- El lado profesional exige el segundo paso también en lo que comparten los dos lados.
    if p_mfa = 'false' then raise exception 'PRO_MFA'; end if;
  end if;
  return v;
end $$;

create or replace function public.pro_birth(p_user uuid) returns date
language plpgsql stable security definer set search_path = public as $$
begin return (select nullif(profile_data #>> '{appSnapshot,profile,dateOfBirth}', '')::date from public.profiles where id = p_user); exception when others then return null; end $$;

create or replace function public.pro_name(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(profile_data #>> '{appSnapshot,profile,fullName}'), ''), preferred_name) from public.profiles where id = p_user; $$;

/** Lo que cualquiera puede ver de un profesional. Sin correo, teléfono ni motivo de revisión. */
create or replace function public.pro_card(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', v.user_id, 'card', v.card - 'phone' - 'email' - 'autoReply', 'kinds', v.approved, 'licensed', v.licensed, 'verified', v.state = 'verified', 'verifiedAt', v.reviewed_at, 'openCode', v.open_code, 'code', v.code,
    'credentials', coalesce((select jsonb_agg(jsonb_build_object('kind', c.kind, 'area', c.area, 'title', c.title, 'institution', c.institution, 'number', case when c.kind = 'license' then c.number end, 'year', c.year) order by c.kind desc, c.year desc) from public.pro_credentials c where c.user_id = v.user_id and c.state = 'valid'), '[]'))
  from public.pro_profiles v where v.user_id = p_user; $$;

-- ───────────── Alta y verificación ─────────────

create or replace function public.pro_me(p_user uuid, p jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'profile', (select to_jsonb(v) - 'reviewed_by' from public.pro_profiles v where v.user_id = p_user),
    'credentials', coalesce((select jsonb_agg(to_jsonb(c) - 'user_id' order by c.created_at) from public.pro_credentials c where c.user_id = p_user), '[]'),
    'limits', (select to_jsonb(l) from public.pro_limits l join public.pro_profiles v on v.plan = l.plan where v.user_id = p_user),
    'patients', (select count(*) from public.pro_links where pro = p_user and state = 'active'),
    'orgs', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'logo', o.logo, 'role', m.role, 'state', m.state) order by o.created_at) from public.pro_members m join public.pro_orgs o on o.id = m.org_id where m.user_id = p_user), '[]'),
    'owner', exists (select 1 from public.social_staff where user_id = p_user and owner),
    'unseen', (select count(*) from public.pro_notices where user_id = p_user and side = 'pro' and seen_at is null)); $$;

create or replace function public.pro_save_profile(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_profiles; v_kinds text[] := public.pro_texts(p->'kinds');
begin
  if public.pro_birth(p_user) is null or public.pro_birth(p_user) > current_date - interval '18 years' then raise exception 'PRO_ADULT'; end if;
  insert into public.pro_profiles (user_id) values (p_user) on conflict do nothing;
  select * into v from public.pro_profiles where user_id = p_user for update;
  if v.state = 'suspended' then raise exception 'PRO_SUSPENDED'; end if;
  -- Identidad y área quedan fijas mientras se revisan y después de comprobarlas: cambiarlas pide otra revisión.
  if v.state in ('pending', 'review', 'verified') and (v_kinds <> v.kinds or p #>> '{card,name}' is distinct from v.card->>'name') then raise exception 'PRO_LOCKED'; end if;
  update public.pro_profiles set kinds = v_kinds, card = p->'card', listed = coalesce((p->>'listed')::boolean, listed), open_code = coalesce((p->>'openCode')::boolean, open_code),
    terms_version = coalesce((p->>'terms')::integer, terms_version), terms_at = case when p ? 'terms' and terms_version is distinct from (p->>'terms')::integer then now() else terms_at end, updated_at = now() where user_id = p_user;
  return public.pro_me(p_user, '{}');
end $$;

create or replace function public.pro_credential(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.pro_profiles where user_id = p_user and state <> 'suspended') then raise exception 'PRO_ONLY'; end if;
  if (p->>'remove')::boolean then delete from public.pro_credentials where id = (p->>'id')::uuid and user_id = p_user and state <> 'valid'; return public.pro_me(p_user, '{}'); end if;
  if (select count(*) from public.pro_credentials where user_id = p_user) >= 20 then raise exception 'PRO_LIMIT'; end if;
  insert into public.pro_credentials (id, user_id, kind, area, title, institution, number, year, file)
  values ((p->>'id')::uuid, p_user, p->>'kind', p->>'area', p->>'title', coalesce(p->>'institution', ''), p->>'number', (p->>'year')::integer, p->>'file') on conflict (id) do nothing;
  return public.pro_me(p_user, '{}');
end $$;

create or replace function public.pro_submit(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_profiles;
begin
  select * into v from public.pro_profiles where user_id = p_user for update;
  if v.user_id is null then raise exception 'PRO_ONLY'; end if;
  if v.state not in ('draft', 'rejected', 'verified') then raise exception 'PRO_LOCKED'; end if;
  if v.terms_version is null or cardinality(v.kinds) = 0 or coalesce(v.card->>'name', '') = '' then raise exception 'PRO_INCOMPLETE'; end if;
  -- Cada área necesita su documento; nutrición, además, el número de cédula.
  if exists (select 1 from unnest(v.kinds) k where not exists (select 1 from public.pro_credentials c where c.user_id = p_user and c.area = k and c.state <> 'rejected' and c.file is not null and (k <> 'nutrition' or (c.kind = 'license' and c.number is not null)))) then raise exception 'PRO_DOCUMENTS'; end if;
  update public.pro_profiles set state = case when state = 'verified' then state else 'pending' end, submitted_at = now(), reason = null, updated_at = now() where user_id = p_user;
  perform public.pro_log(p_user, null, 'submit', p_user);
  return public.pro_me(p_user, '{}');
end $$;

create or replace function public.pro_staff_queue(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.social_staff where user_id = p_user and owner) then raise exception 'PRO_STAFF'; end if;
  return jsonb_build_object('people', coalesce((select jsonb_agg(jsonb_build_object('id', v.user_id, 'state', v.state, 'card', v.card, 'kinds', v.kinds, 'approved', v.approved, 'licensed', v.licensed, 'submittedAt', v.submitted_at, 'reviewedAt', v.reviewed_at, 'reason', v.reason, 'plan', v.plan,
    'credentials', coalesce((select jsonb_agg(to_jsonb(c) - 'user_id' order by c.created_at) from public.pro_credentials c where c.user_id = v.user_id), '[]')) order by v.submitted_at)
    from public.pro_profiles v where case when p->>'list' = 'open' then v.state in ('pending', 'review') or (v.state = 'verified' and v.submitted_at > v.reviewed_at) else v.state in ('verified', 'rejected', 'suspended') end), '[]'));
end $$;

/** Una persona del equipo decide, documento por documento. Queda en la bitácora. */
create or replace function public.pro_staff_decide(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_profiles; v_to text := p->>'state'; v_valid uuid[] := public.pro_texts(p->'valid')::uuid[]; v_kinds text[];
begin
  if not exists (select 1 from public.social_staff where user_id = p_user and owner) then raise exception 'PRO_STAFF'; end if;
  select * into v from public.pro_profiles where user_id = (p->>'id')::uuid for update;
  if v.user_id is null then raise exception 'PRO_NOT_FOUND'; end if;
  if v.user_id = p_user then raise exception 'PRO_SELF'; end if;
  if v_to not in ('review', 'verified', 'rejected', 'suspended') or (v_to in ('rejected', 'suspended') and coalesce(trim(p->>'reason'), '') = '') then raise exception 'PRO_INVALID'; end if;
  if v_to = 'verified' then
    update public.pro_credentials set state = case when id = any (v_valid) then 'valid' else 'rejected' end, reviewed_at = now() where user_id = v.user_id and (state = 'pending' or id = any (v_valid));
    select coalesce(array_agg(distinct c.area order by c.area), '{}') into v_kinds from public.pro_credentials c where c.user_id = v.user_id and c.state = 'valid' and c.area = any (v.kinds) and (c.area <> 'nutrition' or c.kind = 'license');
    if cardinality(v_kinds) = 0 then raise exception 'PRO_DOCUMENTS'; end if;
    update public.pro_profiles set state = 'verified', approved = v_kinds, licensed = exists (select 1 from public.pro_credentials c where c.user_id = v.user_id and c.state = 'valid' and c.kind = 'license'), reviewed_at = now(), reviewed_by = p_user, reason = null, updated_at = now() where user_id = v.user_id;
  else
    update public.pro_profiles set state = v_to, reviewed_at = case when v_to = 'review' then reviewed_at else now() end, reviewed_by = p_user, reason = nullif(trim(p->>'reason'), ''), listed = case when v_to = 'suspended' then false else listed end, updated_at = now() where user_id = v.user_id;
  end if;
  if v_to <> 'review' then perform public.pro_tell(v.user_id, 'pro', v_to, null); end if;
  perform public.pro_log(p_user, null, 'staff_' || v_to, v.user_id);
  return jsonb_build_object('tell', jsonb_build_array(v.user_id));
end $$;

-- ───────────── Invitación, consentimiento y relación ─────────────

create or replace function public.pro_scopes_ok(p text[]) returns boolean
language sql immutable set search_path = public as $$ select p <@ array['basics', 'diet', 'meals', 'workouts', 'body', 'sleep', 'health', 'device', 'team']; $$;

create or replace function public.pro_room(p_pro uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_most integer;
begin
  select l.patients into v_most from public.pro_profiles v join public.pro_limits l on l.plan = v.plan where v.user_id = p_pro;
  if v_most is not null and (select count(*) from public.pro_links where pro = p_pro and state = 'active') >= v_most then raise exception 'PRO_FULL'; end if;
end $$;

create or replace function public.pro_invite(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_profiles := public.pro_need(p_user); v_kinds text[] := public.pro_texts(p->'kinds'); v_scopes text[] := public.pro_texts(p->'scopes'); v_org uuid := (p->>'org')::uuid;
begin
  if cardinality(v_kinds) = 0 or not (v_kinds <@ v.approved) then raise exception 'PRO_KIND'; end if;
  if not public.pro_scopes_ok(v_scopes) then raise exception 'PRO_INVALID'; end if;
  if v_org is not null and not exists (select 1 from public.pro_members where org_id = v_org and user_id = p_user and state = 'active') then raise exception 'PRO_ORG'; end if;
  perform public.pro_room(p_user);
  if (select count(*) from public.pro_invites where pro = p_user and created_at > now() - interval '1 day') >= 60 then raise exception 'PRO_SLOW'; end if;
  insert into public.pro_invites (id, pro, org_id, token_hash, kinds, scopes, payload, expires_at) values ((p->>'id')::uuid, p_user, v_org, p->>'hash', v_kinds, v_scopes, p->>'payload', now() + make_interval(days => least(30, greatest(1, coalesce((p->>'days')::integer, 7)))));
  perform public.pro_log(p_user, null, 'invite', (p->>'id')::uuid);
  return jsonb_build_object('id', p->>'id');
end $$;

create or replace function public.pro_invites(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.pro_need(p_user);
  if p ? 'revoke' then update public.pro_invites set revoked_at = now() where id = (p->>'revoke')::uuid and pro = p_user and used_at is null; end if;
  return jsonb_build_object('invites', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kinds', kinds, 'scopes', scopes, 'payload', payload, 'createdAt', created_at, 'expiresAt', expires_at, 'state', case when used_at is not null then 'used' when revoked_at is not null then 'revoked' when expires_at < now() then 'expired' else 'open' end) order by created_at desc)
    from (select * from public.pro_invites where pro = p_user order by created_at desc limit 100) x), '[]'));
end $$;

/** Quién invita y qué pide. No dice nada más, y lo vencido, usado o inventado responde igual. */
create or replace function public.pro_look(p_user uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_pro uuid; v_kinds text[]; v_scopes text[]; v_org uuid;
begin
  if p ? 'hash' then
    select pro, kinds, scopes, org_id into v_pro, v_kinds, v_scopes, v_org from public.pro_invites where token_hash = p->>'hash' and used_at is null and revoked_at is null and expires_at > now();
  else
    select user_id, approved into v_pro, v_kinds from public.pro_profiles where (code = lower(p->>'code') and open_code) or (user_id = (p->>'pro')::uuid and listed);
  end if;
  if v_pro is null or not exists (select 1 from public.pro_profiles where user_id = v_pro and state = 'verified') then raise exception 'PRO_INVITE'; end if;
  if v_pro = p_user then raise exception 'PRO_SELF'; end if;
  return jsonb_build_object('pro', public.pro_card(v_pro), 'kinds', v_kinds, 'scopes', v_scopes, 'direct', p ? 'hash', 'org', (select jsonb_build_object('name', name, 'kind', kind) from public.pro_orgs where id = v_org),
    'linked', (select jsonb_build_object('id', id, 'state', state) from public.pro_links where pro = v_pro and patient = p_user and state <> 'ended'),
    'minor', coalesce(public.pro_birth(p_user) > current_date - interval '18 years', true));
end $$;

create or replace function public.pro_set_grants(p_link uuid, p_patient uuid, p_scopes text[], p_version integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pro_scopes_ok(p_scopes) then raise exception 'PRO_INVALID'; end if;
  insert into public.pro_consents (link_id, patient, scope, granted, version)
    select p_link, p_patient, s, true, p_version from unnest(p_scopes) s where not exists (select 1 from public.pro_grants where link_id = p_link and scope = s)
    union all select p_link, p_patient, g.scope, false, p_version from public.pro_grants g where g.link_id = p_link and not (g.scope = any (p_scopes));
  delete from public.pro_grants where link_id = p_link and not (scope = any (p_scopes));
  insert into public.pro_grants (link_id, scope) select p_link, s from unnest(p_scopes) s on conflict do nothing;
end $$;

/** Acepta la persona, con lo que eligió compartir. La invitación personal se gasta; con el código abierto queda en espera del profesional. */
create or replace function public.pro_accept(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_invite public.pro_invites; v_pro public.pro_profiles; v_link public.pro_links; v_kinds text[] := public.pro_texts(p->'kinds'); v_scopes text[] := public.pro_texts(p->'scopes'); v_direct boolean := p ? 'hash';
begin
  if not coalesce((p->>'agree')::boolean, false) then raise exception 'PRO_CONSENT'; end if;
  if coalesce(public.pro_birth(p_user) > current_date - interval '18 years', true) then raise exception 'PRO_MINOR'; end if;
  if v_direct then
    select * into v_invite from public.pro_invites where token_hash = p->>'hash' for update;
    -- El mismo toque repetido, o sin respuesta de la red, devuelve la relación que ya se creó.
    if v_invite.used_by = p_user then
      select * into v_link from public.pro_links where invite = v_invite.id and patient = p_user and state = 'active';
      if v_link.id is not null then return jsonb_build_object('id', v_link.id, 'state', v_link.state); end if;
    end if;
    if v_invite.id is null or v_invite.used_at is not null or v_invite.revoked_at is not null or v_invite.expires_at < now() then raise exception 'PRO_INVITE'; end if;
    select * into v_pro from public.pro_profiles where user_id = v_invite.pro for update;
  else
    select * into v_pro from public.pro_profiles where (code = lower(p->>'code') and open_code) or (user_id = (p->>'pro')::uuid and listed) for update;
  end if;
  if v_pro.user_id is null or v_pro.state <> 'verified' then raise exception 'PRO_INVITE'; end if;
  if v_pro.user_id = p_user then raise exception 'PRO_SELF'; end if;
  if cardinality(v_kinds) = 0 or not (v_kinds <@ v_pro.approved) or (v_direct and not (v_kinds <@ v_invite.kinds)) then raise exception 'PRO_KIND'; end if;
  if v_direct then perform public.pro_room(v_pro.user_id); end if;
  select * into v_link from public.pro_links where pro = v_pro.user_id and patient = p_user and state <> 'ended' for update;
  if v_link.id is null then
    if not v_direct and (select count(*) from public.pro_links where patient = p_user and state = 'requested') >= 5 then raise exception 'PRO_SLOW'; end if;
    insert into public.pro_links (pro, patient, org_id, kinds, state, invite, started_at) values (v_pro.user_id, p_user, v_invite.org_id, v_kinds, case when v_direct then 'active' else 'requested' end, v_invite.id, case when v_direct then now() end) returning * into v_link;
  elsif v_direct then
    update public.pro_links set state = 'active', invite = v_invite.id, kinds = (select array_agg(distinct k) from unnest(kinds || v_kinds) k), started_at = coalesce(started_at, now()) where id = v_link.id returning * into v_link;
  else raise exception 'PRO_LINKED'; end if;
  if v_direct then update public.pro_invites set used_at = now(), used_by = p_user where id = v_invite.id; end if;
  insert into public.pro_consents (link_id, patient, scope, granted, version) values (v_link.id, p_user, 'care', true, (p->>'version')::integer);
  perform public.pro_set_grants(v_link.id, p_user, v_scopes, (p->>'version')::integer);
  perform public.pro_log(p_user, p_user, case when v_direct then 'accept' else 'request' end, v_link.id);
  perform public.pro_tell(v_link.pro, 'pro', case when v_direct then 'patient_new' else 'patient_request' end, v_link.id);
  return jsonb_build_object('id', v_link.id, 'state', v_link.state, 'tell', jsonb_build_array(v_link.pro));
end $$;

create or replace function public.pro_answer_request(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_links;
begin
  perform public.pro_need(p_user);
  select * into v from public.pro_links where id = (p->>'id')::uuid and pro = p_user and state = 'requested' for update;
  if v.id is null then raise exception 'PRO_LINK'; end if;
  if (p->>'accept')::boolean then
    perform public.pro_room(p_user);
    update public.pro_links set state = 'active', started_at = now() where id = v.id;
    perform public.pro_tell(v.patient, 'patient', 'pro_accepted', v.id);
  else
    update public.pro_links set state = 'ended', ended_at = now(), ended_by = p_user where id = v.id;
    delete from public.pro_grants where link_id = v.id;
  end if;
  perform public.pro_log(p_user, v.patient, case when (p->>'accept')::boolean then 'request_accept' else 'request_decline' end, v.id);
  return jsonb_build_object('tell', jsonb_build_array(v.patient));
end $$;

/** La persona cambia lo que comparte. Quitar un permiso surte efecto en la siguiente lectura. */
create or replace function public.pro_share(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_links;
begin
  select * into v from public.pro_links where id = (p->>'id')::uuid and patient = p_user and state <> 'ended' for update;
  if v.id is null then raise exception 'PRO_LINK'; end if;
  perform public.pro_set_grants(v.id, p_user, public.pro_texts(p->'scopes'), (p->>'version')::integer);
  perform public.pro_log(p_user, p_user, 'share', v.id);
  return jsonb_build_object('tell', '[]'::jsonb);
end $$;

/** Termina la relación desde cualquiera de los dos lados. La persona conserva su historial; el profesional deja de ver y de publicar en ese momento. */
create or replace function public.pro_unlink(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_links;
begin
  select * into v from public.pro_links where id = (p->>'id')::uuid and (patient = p_user or pro = p_user) for update;
  if v.id is null then raise exception 'PRO_LINK'; end if;
  if v.state = 'ended' then return jsonb_build_object('tell', '[]'::jsonb); end if;
  insert into public.pro_consents (link_id, patient, scope, granted, version) select v.id, v.patient, scope, false, 0 from public.pro_grants where link_id = v.id union all select v.id, v.patient, 'care', false, 0;
  delete from public.pro_grants where link_id = v.id;
  update public.pro_links set state = 'ended', ended_at = now(), ended_by = p_user where id = v.id;
  update public.pro_plans set state = 'ended', draft = null, updated_at = now() where link_id = v.id and state <> 'ended';
  update public.pro_forms set active = false where link_id = v.id;
  update public.pro_appointments set state = 'cancelled', updated_at = now() where link_id = v.id and state in ('requested', 'proposed', 'confirmed') and starts > now();
  update public.pro_proposals set state = 'rejected', decided_at = now() where link_id = v.id and state = 'open';
  delete from public.pro_notices where link_id = v.id and seen_at is null;
  perform public.pro_log(p_user, v.patient, 'unlink', v.id);
  perform public.pro_tell(case when p_user = v.pro then v.patient else v.pro end, case when p_user = v.pro then 'patient' else 'pro' end, 'unlinked', v.id);
  return jsonb_build_object('tell', jsonb_build_array(case when p_user = v.pro then v.patient else v.pro end));
end $$;

-- ───────────── Lado de la persona ─────────────

create or replace function public.pro_mine(p_user uuid, p jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'links', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'state', l.state, 'kinds', l.kinds, 'pro', public.pro_card(l.pro), 'hours', (select card->'hours' from public.pro_profiles where user_id = l.pro), 'org', (select jsonb_build_object('name', name, 'kind', kind) from public.pro_orgs where id = l.org_id), 'startedAt', l.started_at, 'endedAt', l.ended_at,
        'scopes', coalesce((select jsonb_agg(scope order by scope) from public.pro_grants where link_id = l.id), '[]'),
        'unread', (select count(*) from public.pro_messages m where m.link_id = l.id and m.sender <> p_user and m.read_at is null)) order by (l.state = 'ended'), l.created_at desc) from public.pro_links l where l.patient = p_user), '[]'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'link', a.link_id, 'kind', a.kind, 'state', a.state, 'version', v.version, 'title', v.title, 'starts', v.starts, 'ends', v.ends, 'reviewOn', v.review_on, 'publishedAt', v.published_at, 'author', (select card->>'name' from public.pro_profiles where user_id = a.pro), 'payload', v.payload) order by v.published_at desc)
      from public.pro_plans a join public.pro_plan_versions v on v.plan_id = a.id and v.version = a.version where a.patient = p_user and a.state in ('active', 'offered', 'paused')), '[]'),
    'forms', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'link', f.link_id, 'title', f.title, 'every', f.every, 'starts', f.starts, 'payload', f.payload, 'last', (select max(day) from public.pro_answers where form_id = f.id))) from public.pro_forms f join public.pro_links l on l.id = f.link_id and l.state = 'active' where f.patient = p_user and f.active), '[]'),
    'appointments', coalesce((select jsonb_agg(to_jsonb(a) - 'pro' - 'patient' - 'reminded_at' order by a.starts) from public.pro_appointments a where a.patient = p_user and a.ends > now() - interval '30 days'), '[]'),
    'unseen', coalesce((select jsonb_agg(distinct kind) from public.pro_notices where user_id = p_user and side = 'patient' and seen_at is null), '[]')); $$;

/** Seguir, pausar o aceptar un plan. Nutrición y entrenamiento van por separado. */
create or replace function public.pro_follow(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_plans; v_link public.pro_links;
begin
  select * into v from public.pro_plans where id = (p->>'id')::uuid and patient = p_user and state in ('active', 'offered', 'paused');
  if v.id is null then raise exception 'PRO_PLAN'; end if;
  v_link := public.pro_side(p_user, v.link_id);
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || v.kind, 0));
  if (p->>'follow')::boolean then
    update public.pro_plans set state = 'paused', updated_at = now() where patient = p_user and kind = v.kind and state = 'active' and id <> v.id;
    update public.pro_plans set state = 'active', updated_at = now() where id = v.id;
  else update public.pro_plans set state = 'paused', updated_at = now() where id = v.id; end if;
  perform public.pro_log(p_user, p_user, case when (p->>'follow')::boolean then 'plan_follow' else 'plan_pause' end, v.id);
  perform public.pro_tell(v.pro, 'pro', case when (p->>'follow')::boolean then 'plan_followed' else 'plan_paused' end, v.link_id);
  return jsonb_build_object('tell', jsonb_build_array(v.pro));
end $$;

/** Qué categorías lleva hoy un profesional. VITACOACH lo pregunta antes de tocar un plan. */
create or replace function public.pro_managed(p_user uuid, p jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(distinct kind), '[]') from public.pro_plans where patient = p_user and state = 'active' and starts <= current_date + 1 and (ends is null or ends >= current_date - 1)
$$;

/** Todo lo que hay de la persona en VITAMATE PRO, para que lo revise o se lo lleve. Las notas privadas del profesional se piden a él: aquí sólo se dice que existen. */
create or replace function public.pro_export(p_user uuid, p jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('consents', coalesce((select jsonb_agg(jsonb_build_object('link', link_id, 'scope', scope, 'granted', granted, 'version', version, 'at', at) order by at desc) from public.pro_consents where patient = p_user), '[]'),
    'records', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'link', r.link_id, 'area', r.area, 'kind', r.kind, 'day', r.day, 'createdAt', r.created_at, 'replaces', r.replaces, 'payload', case when r.shared then r.payload end) order by r.day desc) from public.pro_records r where r.patient = p_user), '[]'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', v.plan_id, 'link', a.link_id, 'kind', a.kind, 'title', v.title, 'version', v.version, 'starts', v.starts, 'ends', v.ends, 'publishedAt', v.published_at, 'author', (select card->>'name' from public.pro_profiles where user_id = a.pro), 'payload', v.payload) order by v.published_at desc) from public.pro_plan_versions v join public.pro_plans a on a.id = v.plan_id where a.patient = p_user), '[]'),
    'answers', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'link', link_id, 'form', form_id, 'day', day, 'payload', payload) order by day desc) from public.pro_answers where patient = p_user), '[]'),
    'views', coalesce((select jsonb_agg(x) from (select action, at, (select card->>'name' from public.pro_profiles where user_id = actor) "by" from public.pro_audit where patient = p_user and actor <> p_user order by at desc limit 200) x), '[]')); $$;

-- ───────────── Lado del profesional ─────────────

create or replace function public.pro_patients(p_user uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.pro_need(p_user);
  return jsonb_build_object('patients', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', public.pro_name(l.patient), 'kinds', l.kinds, 'state', l.state, 'org', l.org_id, 'createdAt', l.created_at, 'startedAt', l.started_at,
      'scopes', coalesce((select jsonb_agg(scope order by scope) from public.pro_grants where link_id = l.id), '[]'),
      'unread', (select count(*) from public.pro_messages m where m.link_id = l.id and m.sender <> p_user and m.read_at is null),
      'requests', (select count(*) from public.pro_messages m where m.link_id = l.id and m.state = 'open') + (select count(*) from public.pro_proposals r where r.link_id = l.id and r.state = 'open'),
      'answers', (select count(*) from public.pro_answers a where a.link_id = l.id and a.seen_at is null),
      'next', (select min(a.starts) from public.pro_appointments a where a.link_id = l.id and a.state = 'confirmed' and a.starts > now()),
      'seenAt', case when exists (select 1 from public.pro_grants g where g.link_id = l.id) then (select updated_at from public.profiles where id = l.patient) end,
      'plans', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'state', a.state, 'version', a.version, 'title', a.title, 'starts', a.starts, 'ends', a.ends, 'reviewOn', a.review_on, 'pending', a.draft is not null) order by a.updated_at desc) from public.pro_plans a where a.link_id = l.id and a.state <> 'ended'), '[]')) order by l.created_at desc)
    from public.pro_links l where l.pro = p_user and l.state <> 'ended'), '[]'));
end $$;

/** Lo que la persona registró en su app, recortado a lo que autorizó a ESTE profesional. Cada lectura queda en la bitácora. */
create or replace function public.pro_shared(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_links := public.pro_need_link(p_user, (p->>'id')::uuid); s jsonb; g text[]; v_from text := ((now() - make_interval(days => least(120, greatest(7, coalesce((p->>'days')::integer, 42))))) at time zone 'utc')::text; v_device boolean;
begin
  select coalesce(array_agg(scope), '{}') into g from public.pro_grants where link_id = v.id;
  select coalesce(profile_data->'appSnapshot', '{}') into s from public.profiles where id = v.patient;
  v_device := 'device' = any (g);
  if not exists (select 1 from public.pro_audit where actor = p_user and target = v.id and action = 'read' and at > now() - interval '1 hour') then perform public.pro_log(p_user, v.patient, 'read', v.id); end if;
  return jsonb_build_object('id', v.id, 'patient', v.patient, 'name', public.pro_name(v.patient), 'kinds', v.kinds, 'scopes', g, 'since', v.started_at,
    'basics', case when 'basics' = any (g) then (select jsonb_object_agg(key, value) from jsonb_each(coalesce(s->'profile', '{}')) where key in ('dateOfBirth', 'biologicalSexForCalculation', 'heightCm', 'primaryGoal', 'activityLevel', 'weeklyTrainingDays', 'trainingMinutes', 'equipment', 'trainingPreference', 'mealsPerDay', 'cookingLevel', 'availableCookingMinutes', 'foodBudget', 'timezone', 'routine')) end,
    'diet', case when 'diet' = any (g) then (select jsonb_object_agg(key, value) from jsonb_each(coalesce(s->'profile', '{}')) where key in ('allergies', 'dietaryPattern', 'favoriteFoods', 'dislikedFoods', 'preferredCuisines', 'supplements')) end,
    'health', case when 'health' = any (g) then jsonb_build_object('safetyFlags', coalesce(s #> '{profile,safetyFlags}', '[]')) end,
    'weights', case when 'body' = any (g) then coalesce((select jsonb_agg(x order by x->>'recordedAt' desc) from jsonb_array_elements(coalesce(s->'weightEntries', '[]')) x), '[]') end,
    'weightKg', case when 'body' = any (g) then s #> '{profile,weightKg}' end,
    'meals', case when 'meals' = any (g) then coalesce((select jsonb_agg(x order by x->>'occurredAt' desc) from jsonb_array_elements(coalesce(s->'meals', '[]')) x where x->>'occurredAt' > v_from), '[]') end,
    'workouts', case when 'workouts' = any (g) then coalesce((select jsonb_agg(x - 'healthId' order by x->>'completedAt' desc) from jsonb_array_elements(coalesce(s->'workoutSessions', '[]')) x where x->>'completedAt' > v_from and (v_device or coalesce(x->>'source', '') <> 'apple_health')), '[]') end,
    'sleep', case when 'sleep' = any (g) then coalesce((select jsonb_agg(x - 'externalId' order by x->>'endedAt' desc) from jsonb_array_elements(coalesce(s->'sleepEntries', '[]')) x where x->>'endedAt' > v_from and (v_device or x->>'source' <> 'apple_health')), '[]') end);
end $$;

create or replace function public.pro_record(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_links := public.pro_need_link(p_user, (p->>'link')::uuid, p->>'area'); v_replaces uuid := (p->>'replaces')::uuid;
begin
  if p->>'kind' = 'history' and p->>'area' = 'nutrition' and not (select licensed from public.pro_profiles where user_id = p_user) then raise exception 'PRO_LICENSE'; end if;
  if v_replaces is not null and not exists (select 1 from public.pro_records where id = v_replaces and link_id = v.id and author = p_user and kind = p->>'kind') then raise exception 'PRO_RECORD'; end if;
  insert into public.pro_records (id, link_id, patient, author, area, kind, replaces, shared, team, day, payload)
  values ((p->>'id')::uuid, v.id, v.patient, p_user, p->>'area', p->>'kind', v_replaces, coalesce((p->>'shared')::boolean, false), p->>'kind' in ('goal', 'summary') and coalesce((p->>'team')::boolean, false), (p->>'day')::date, p->>'payload') on conflict (id) do nothing;
  perform public.pro_log(p_user, v.patient, 'record_' || (p->>'kind'), (p->>'id')::uuid);
  return jsonb_build_object('id', p->>'id');
end $$;

/** El expediente de esta relación y, si la persona lo permitió en las dos relaciones, los objetivos y resúmenes que otros de sus profesionales compartieron con el equipo. */
create or replace function public.pro_records_of(p_user uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v public.pro_links := public.pro_need_link(p_user, (p->>'id')::uuid);
begin
  return jsonb_build_object('patient', v.patient,
    'records', coalesce((select jsonb_agg(to_jsonb(r) - 'patient' - 'author' order by r.day desc, r.created_at desc) from public.pro_records r where r.link_id = v.id), '[]'),
    'team', case when exists (select 1 from public.pro_grants where link_id = v.id and scope = 'team') then coalesce((select jsonb_agg(to_jsonb(r) - 'patient' || jsonb_build_object('name', (select card->>'name' from public.pro_profiles where user_id = r.author)) order by r.day desc)
      from public.pro_records r join public.pro_links l on l.id = r.link_id and l.state = 'active' join public.pro_grants g on g.link_id = l.id and g.scope = 'team' where r.patient = v.patient and r.team and l.id <> v.id and not exists (select 1 from public.pro_records n where n.replaces = r.id)), '[]') else '[]' end);
end $$;

-- ───────────── Planes ─────────────

create or replace function public.pro_plan_save(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_link public.pro_links := public.pro_need_link(p_user, (p->>'link')::uuid, p->>'kind'); v public.pro_plans;
begin
  select * into v from public.pro_plans where id = (p->>'id')::uuid for update;
  if v.id is null then
    insert into public.pro_plans (id, link_id, patient, pro, kind, title, starts, ends, review_on, draft) values ((p->>'id')::uuid, v_link.id, v_link.patient, p_user, p->>'kind', p->>'title', (p->>'starts')::date, (p->>'ends')::date, (p->>'reviewOn')::date, p->>'payload') returning * into v;
  else
    if v.link_id <> v_link.id or v.kind <> p->>'kind' or v.state = 'ended' then raise exception 'PRO_PLAN'; end if;
    -- Otra pestaña u otro aparato guardó después: no se pisa.
    if v.rev <> coalesce((p->>'rev')::integer, -1) then raise exception 'PRO_STALE'; end if;
    update public.pro_plans set title = p->>'title', starts = (p->>'starts')::date, ends = (p->>'ends')::date, review_on = (p->>'reviewOn')::date, draft = p->>'payload', rev = rev + 1, updated_at = now() where id = v.id returning * into v;
  end if;
  return jsonb_build_object('id', v.id, 'rev', v.rev);
end $$;

create or replace function public.pro_plan(p_user uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v public.pro_plans; v_link public.pro_links;
begin
  select * into v from public.pro_plans where id = (p->>'id')::uuid;
  if v.id is null then raise exception 'PRO_PLAN'; end if;
  v_link := public.pro_need_link(p_user, v.link_id);
  return jsonb_build_object('patient', v.patient, 'plan', to_jsonb(v) - 'patient' - 'pro', 'versions', coalesce((select jsonb_agg(to_jsonb(x) - 'plan_id' - 'published_by' - (case when x.version = coalesce((p->>'version')::integer, v.version) then '' else 'payload' end) order by x.version desc) from public.pro_plan_versions x where x.plan_id = v.id), '[]'));
end $$;

/** Publicar: valida, guarda la versión, cambia el plan activo y avisa, todo o nada. */
create or replace function public.pro_plan_publish(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_plans; v_link public.pro_links; v_other public.pro_plans; v_state text := 'active';
begin
  select * into v from public.pro_plans where id = (p->>'id')::uuid;
  if v.id is null then raise exception 'PRO_PLAN'; end if;
  v_link := public.pro_need_link(p_user, v.link_id, v.kind);
  perform pg_advisory_xact_lock(hashtextextended(v.patient::text || v.kind, 0));
  select * into v from public.pro_plans where id = v.id for update;
  -- La misma publicación repetida no crea otra versión.
  if v.draft is null and v.version > 0 then return jsonb_build_object('version', v.version, 'state', v.state, 'tell', '[]'::jsonb); end if;
  if v.state = 'ended' or v.draft is null or v.starts is null then raise exception 'PRO_PLAN'; end if;
  if v.rev <> (p->>'rev')::integer then raise exception 'PRO_STALE'; end if;
  if v.ends is not null and v.ends < current_date - 1 then raise exception 'PRO_DATES'; end if;
  select * into v_other from public.pro_plans where patient = v.patient and kind = v.kind and state = 'active' and id <> v.id;
  -- Con el plan de otra persona en curso, o si la persona lo pausó, decide ella.
  if v_other.id is not null and v_other.pro <> p_user or v.state = 'paused' then v_state := 'offered';
  elsif v_other.id is not null then update public.pro_plans set state = 'ended', draft = null, updated_at = now() where id = v_other.id; end if;
  insert into public.pro_plan_versions (plan_id, version, title, payload, starts, ends, review_on, published_by) values (v.id, v.version + 1, v.title, v.draft, v.starts, v.ends, v.review_on, p_user);
  update public.pro_plans set version = version + 1, draft = null, state = v_state, rev = rev + 1, updated_at = now() where id = v.id returning * into v;
  perform public.pro_log(p_user, v.patient, 'plan_publish', v.id);
  perform public.pro_tell(v.patient, 'patient', case when v.version > 1 then 'plan_updated' else 'plan_new' end, v.link_id);
  return jsonb_build_object('version', v.version, 'state', v.state, 'rev', v.rev, 'tell', jsonb_build_array(v.patient));
end $$;

create or replace function public.pro_plan_end(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_plans;
begin
  select * into v from public.pro_plans where id = (p->>'id')::uuid for update;
  if v.id is null then raise exception 'PRO_PLAN'; end if;
  perform public.pro_need_link(p_user, v.link_id);
  if v.version = 0 then delete from public.pro_plans where id = v.id; return jsonb_build_object('tell', '[]'::jsonb); end if;
  update public.pro_plans set state = 'ended', draft = null, updated_at = now() where id = v.id;
  perform public.pro_log(p_user, v.patient, 'plan_end', v.id);
  perform public.pro_tell(v.patient, 'patient', 'plan_ended', v.link_id);
  return jsonb_build_object('tell', jsonb_build_array(v.patient));
end $$;

-- ───────────── Plantillas ─────────────

create or replace function public.pro_template(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_profiles; v_most integer; v_org uuid := (p->>'org')::uuid;
begin
  select * into v from public.pro_profiles where user_id = p_user and state not in ('suspended');
  if v.user_id is null then raise exception 'PRO_ONLY'; end if;
  if p ? 'remove' then delete from public.pro_templates where id = (p->>'remove')::uuid and pro = p_user; return '{}'::jsonb; end if;
  if v_org is not null and not exists (select 1 from public.pro_members where org_id = v_org and user_id = p_user and state = 'active') then raise exception 'PRO_ORG'; end if;
  select templates into v_most from public.pro_limits where plan = v.plan;
  if v_most is not null and not exists (select 1 from public.pro_templates where id = (p->>'id')::uuid) and (select count(*) from public.pro_templates where pro = p_user) >= v_most then raise exception 'PRO_TEMPLATES'; end if;
  insert into public.pro_templates (id, pro, org_id, kind, title, payload) values ((p->>'id')::uuid, p_user, v_org, p->>'kind', p->>'title', p->>'payload')
  on conflict (id) do update set title = excluded.title, payload = excluded.payload, org_id = excluded.org_id, updated_at = now() where pro_templates.pro = p_user;
  return jsonb_build_object('id', p->>'id');
end $$;
create or replace function public.pro_templates_of(p_user uuid, p jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('templates', coalesce((select jsonb_agg(to_jsonb(t) || jsonb_build_object('mine', t.pro = p_user) order by t.updated_at desc) from public.pro_templates t
    where (p->>'kind' is null or t.kind = p->>'kind') and (t.pro = p_user or t.org_id in (select org_id from public.pro_members where user_id = p_user and state = 'active' and role <> 'assistant'))), '[]')); $$;

-- ───────────── Seguimiento ─────────────

create or replace function public.pro_form(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_links := public.pro_need_link(p_user, (p->>'link')::uuid);
begin
  if (p->>'stop')::boolean then update public.pro_forms set active = false where id = (p->>'id')::uuid and link_id = v.id; return jsonb_build_object('tell', '[]'::jsonb); end if;
  if (select count(*) from public.pro_forms where link_id = v.id and active) >= 10 then raise exception 'PRO_LIMIT'; end if;
  insert into public.pro_forms (id, link_id, patient, title, every, starts, payload) values ((p->>'id')::uuid, v.id, v.patient, p->>'title', p->>'every', (p->>'starts')::date, p->>'payload') on conflict (id) do nothing;
  perform public.pro_tell(v.patient, 'patient', 'form_new', v.id);
  return jsonb_build_object('tell', jsonb_build_array(v.patient));
end $$;
create or replace function public.pro_answer(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_forms; v_link public.pro_links;
begin
  select * into v from public.pro_forms where id = (p->>'form')::uuid and patient = p_user and active;
  if v.id is null then raise exception 'PRO_FORM'; end if;
  v_link := public.pro_side(p_user, v.link_id);
  if (p->>'day')::date > current_date + 1 or (p->>'day')::date < current_date - 35 then raise exception 'PRO_DATES'; end if;
  insert into public.pro_answers (id, form_id, link_id, patient, day, payload) values ((p->>'id')::uuid, v.id, v.link_id, p_user, (p->>'day')::date, p->>'payload') on conflict do nothing;
  perform public.pro_tell(v_link.pro, 'pro', 'answer', v.link_id);
  return jsonb_build_object('tell', jsonb_build_array(v_link.pro));
end $$;
create or replace function public.pro_answers_of(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_links := public.pro_need_link(p_user, (p->>'id')::uuid); r jsonb;
begin
  select jsonb_build_object('patient', v.patient, 'forms', coalesce((select jsonb_agg(to_jsonb(f) - 'patient' order by f.created_at desc) from public.pro_forms f where f.link_id = v.id), '[]'),
    'answers', coalesce((select jsonb_agg(to_jsonb(a) - 'patient' order by a.day desc) from (select * from public.pro_answers where link_id = v.id order by day desc limit 200) a), '[]')) into r;
  update public.pro_answers set seen_at = now() where link_id = v.id and seen_at is null;
  return r;
end $$;

-- ───────────── Mensajes ─────────────

create or replace function public.pro_message(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_links := public.pro_side(p_user, (p->>'link')::uuid, true, p->>'mfa'); v_to uuid := case when p_user = v.pro then v.patient else v.pro end; v_plan uuid := (p->>'plan')::uuid;
begin
  if p->>'kind' in ('request', 'help') and p_user <> v.patient then raise exception 'PRO_INVALID'; end if;
  if v_plan is not null and not exists (select 1 from public.pro_plans where id = v_plan and link_id = v.id) then raise exception 'PRO_PLAN'; end if;
  if (select count(*) from public.pro_messages where sender = p_user and created_at > now() - interval '1 minute') >= 20 then raise exception 'PRO_SLOW'; end if;
  insert into public.pro_messages (id, link_id, sender, kind, plan_id, state, payload) values ((p->>'id')::uuid, v.id, p_user, p->>'kind', v_plan, case when p->>'kind' in ('request', 'help') then 'open' end, p->>'payload') on conflict (id) do nothing;
  perform public.pro_tell(v_to, case when p_user = v.pro then 'patient' else 'pro' end, case when p->>'kind' in ('request', 'help') then p->>'kind' else 'message' end, v.id);
  return jsonb_build_object('tell', jsonb_build_array(v_to));
end $$;
create or replace function public.pro_messages_of(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_links := public.pro_side(p_user, (p->>'id')::uuid, false, p->>'mfa');
begin
  update public.pro_messages set read_at = now() where link_id = v.id and sender <> p_user and read_at is null;
  update public.pro_notices set seen_at = now() where user_id = p_user and link_id = v.id and kind in ('message', 'request', 'help', 'request_answer') and seen_at is null;
  return jsonb_build_object('patient', v.patient, 'name', case when p_user = v.pro then public.pro_name(v.patient) else (select card->>'name' from public.pro_profiles where user_id = v.pro) end, 'ended', v.state = 'ended',
    'hours', (select card->'hours' from public.pro_profiles where user_id = v.pro), 'autoReply', (select card->'autoReply' from public.pro_profiles where user_id = v.pro),
    'link', v.id, 'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'mine', m.sender = p_user, 'kind', m.kind, 'plan', m.plan_id, 'state', m.state, 'payload', m.payload, 'createdAt', m.created_at, 'read', m.read_at is not null) order by m.created_at) from (select * from public.pro_messages where link_id = v.id and (p->>'before' is null or created_at < (p->>'before')::timestamptz) order by created_at desc limit 60) m), '[]'));
end $$;
create or replace function public.pro_request_close(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_messages; v_link public.pro_links;
begin
  select * into v from public.pro_messages where id = (p->>'id')::uuid for update;
  if v.id is null then raise exception 'PRO_LINK'; end if;
  v_link := public.pro_need_link(p_user, v.link_id);
  update public.pro_messages set state = case when (p->>'accept')::boolean then 'accepted' else 'declined' end where id = v.id and state = 'open';
  perform public.pro_tell(v_link.patient, 'patient', 'request_answer', v.link_id);
  return jsonb_build_object('tell', jsonb_build_array(v_link.patient));
end $$;

-- ───────────── Agenda ─────────────

/** Quién puede mover la agenda de un profesional: él, o su clínica o gimnasio en lo que es de la organización. */
create or replace function public.pro_desk(p_user uuid, p_link public.pro_links) returns boolean
language sql stable security definer set search_path = public as $$
  select p_link.pro = p_user or exists (select 1 from public.pro_members m where m.org_id = p_link.org_id and m.user_id = p_user and m.state = 'active' and m.role in ('owner', 'admin', 'assistant')); $$;

create or replace function public.pro_appointment(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_appointments; v_link public.pro_links; v_mine boolean; v_state text := p->>'state'; v_starts timestamptz := (p->>'starts')::timestamptz; v_ends timestamptz;
begin
  select * into v from public.pro_appointments where id = (p->>'id')::uuid for update;
  select * into v_link from public.pro_links where id = coalesce(v.link_id, (p->>'link')::uuid) and state = 'active';
  if v_link.id is null or not (v_link.patient = p_user or public.pro_desk(p_user, v_link)) then raise exception 'PRO_LINK'; end if;
  perform public.pro_need(v_link.pro);
  v_mine := v_link.patient = p_user;
  if not v_mine and p->>'mfa' = 'false' then raise exception 'PRO_MFA'; end if;
  -- La persona pide y confirma lo propuesto; el profesional propone o confirma. Nadie confirma por el otro lado.
  if v_state not in ('requested', 'proposed', 'confirmed', 'cancelled', 'done', 'missed') or (v_mine and v_state in ('proposed', 'done', 'missed')) or (not v_mine and v_state = 'requested') then raise exception 'PRO_INVALID'; end if;
  if v_mine and v_state = 'confirmed' and (v.id is null or v.state <> 'proposed' or v_starts is not null) then raise exception 'PRO_INVALID'; end if;
  if v.id is null and (v_starts is null or v_state in ('cancelled', 'done', 'missed')) then raise exception 'PRO_INVALID'; end if;
  if v.id is not null and v.state in ('cancelled', 'done', 'missed') then raise exception 'PRO_CLOSED'; end if;
  v_starts := coalesce(v_starts, v.starts);
  v_ends := case when p ? 'starts' then v_starts + make_interval(mins => (p->>'minutes')::integer) else v.ends end;
  if v_state in ('requested', 'proposed', 'confirmed') then
    if p ? 'starts' and v_starts < now() - interval '5 minutes' then raise exception 'PRO_DATES'; end if;
    perform pg_advisory_xact_lock(hashtextextended(v_link.pro::text || 'agenda', 0));
    if exists (select 1 from public.pro_appointments a where a.pro = v_link.pro and a.state in ('confirmed', 'proposed') and a.id <> (p->>'id')::uuid and a.starts < v_ends and a.ends > v_starts) then raise exception 'PRO_BUSY'; end if;
  end if;
  insert into public.pro_appointments (id, link_id, pro, patient, starts, ends, timezone, modality, state, made_by, payload)
  values ((p->>'id')::uuid, v_link.id, v_link.pro, v_link.patient, v_starts, v_ends, coalesce(p->>'timezone', v.timezone), coalesce(p->>'modality', v.modality), v_state, p_user, coalesce(p->>'payload', v.payload))
  on conflict (id) do update set starts = excluded.starts, ends = excluded.ends, timezone = excluded.timezone, modality = excluded.modality, state = excluded.state, payload = excluded.payload, reminded_at = case when excluded.starts <> pro_appointments.starts then null else pro_appointments.reminded_at end, updated_at = now();
  perform public.pro_tell(case when v_mine then v_link.pro else v_link.patient end, case when v_mine then 'pro' else 'patient' end, 'appointment_' || v_state, v_link.id);
  return jsonb_build_object('tell', jsonb_build_array(case when v_mine then v_link.pro else v_link.patient end));
end $$;

/** La agenda del profesional o, para la recepción, la de su organización. Recepción ve nombre y hora; las notas de la cita no. */
create or replace function public.pro_agenda(p_user uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_org uuid := (p->>'org')::uuid;
begin
  if v_org is null then perform public.pro_need(p_user);
  elsif not exists (select 1 from public.pro_members where org_id = v_org and user_id = p_user and state = 'active' and role in ('owner', 'admin', 'assistant')) then raise exception 'PRO_ORG'; end if;
  return jsonb_build_object('appointments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'link', a.link_id, 'patient', case when a.pro = p_user then a.patient end, 'name', public.pro_name(a.patient), 'pro', a.pro, 'proName', (select card->>'name' from public.pro_profiles where user_id = a.pro), 'starts', a.starts, 'ends', a.ends, 'timezone', a.timezone, 'modality', a.modality, 'state', a.state, 'payload', case when a.pro = p_user then a.payload end) order by a.starts)
    from public.pro_appointments a join public.pro_links l on l.id = a.link_id where a.starts >= (p->>'from')::timestamptz and a.starts < (p->>'to')::timestamptz and case when v_org is null then a.pro = p_user else l.org_id = v_org end), '[]'));
end $$;

/** Horas ocupadas de mi profesional, sin decir de quién. */
create or replace function public.pro_busy(p_user uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v public.pro_links := public.pro_side(p_user, (p->>'id')::uuid);
begin
  return jsonb_build_object('hours', (select card->'hours' from public.pro_profiles where user_id = v.pro), 'busy', coalesce((select jsonb_agg(jsonb_build_object('starts', starts, 'ends', ends) order by starts) from public.pro_appointments where pro = v.pro and state in ('confirmed', 'proposed') and ends > now() and starts < now() + interval '60 days'), '[]'));
end $$;

/** Citas confirmadas de las próximas 24 horas que todavía no se recuerdan. */
create or replace function public.pro_remind() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_people uuid[];
begin
  with due as (update public.pro_appointments set reminded_at = now() where state = 'confirmed' and reminded_at is null and starts between now() and now() + interval '24 hours' returning patient, pro, link_id),
  told as (insert into public.pro_notices (user_id, side, kind, link_id) select patient, 'patient', 'appointment_soon', link_id from due union all select pro, 'pro', 'appointment_soon', link_id from due returning user_id)
  select array_agg(distinct user_id) into v_people from told;
  return jsonb_build_object('tell', coalesce(to_jsonb(v_people), '[]'));
end $$;

-- ───────────── Propuestas de VITACOACH ─────────────

create or replace function public.pro_propose(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_plan public.pro_plans;
begin
  select * into v_plan from public.pro_plans where patient = p_user and kind = p->>'kind' and state = 'active';
  if v_plan.id is null then raise exception 'PRO_PLAN'; end if;
  if (select count(*) from public.pro_proposals where link_id = v_plan.link_id and state = 'open') >= 10 then raise exception 'PRO_LIMIT'; end if;
  insert into public.pro_proposals (id, link_id, patient, kind, payload) values ((p->>'id')::uuid, v_plan.link_id, p_user, v_plan.kind, p->>'payload') on conflict (id) do nothing;
  perform public.pro_tell(v_plan.pro, 'pro', 'proposal', v_plan.link_id);
  return jsonb_build_object('tell', jsonb_build_array(v_plan.pro));
end $$;
create or replace function public.pro_proposals_of(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pro_links := public.pro_need_link(p_user, (p->>'id')::uuid);
begin
  if p ? 'decide' then
    update public.pro_proposals set state = case when (p->>'accept')::boolean then 'approved' else 'rejected' end, decided_at = now() where id = (p->>'decide')::uuid and link_id = v.id and state = 'open';
    if found then perform public.pro_tell(v.patient, 'patient', 'request_answer', v.id); perform public.pro_log(p_user, v.patient, 'proposal', (p->>'decide')::uuid); end if;
  end if;
  return jsonb_build_object('patient', v.patient, 'proposals', coalesce((select jsonb_agg(to_jsonb(r) - 'patient' order by r.created_at desc) from public.pro_proposals r where r.link_id = v.id), '[]'), 'tell', case when p ? 'decide' then jsonb_build_array(v.patient) else '[]'::jsonb end);
end $$;

-- ───────────── Equipos ─────────────

create or replace function public.pro_org(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p->>'id')::uuid; v_role text; v_most integer; v_who uuid;
begin
  if p->>'do' = 'create' then
    perform public.pro_need(p_user);
    select l.members into v_most from public.pro_profiles v join public.pro_limits l on l.plan = v.plan where v.user_id = p_user;
    if v_most <= 1 then raise exception 'PRO_PLAN_LIMIT'; end if;
    insert into public.pro_orgs (name, kind, created_by) values (p->>'name', p->>'kind', p_user) returning id into v_id;
    insert into public.pro_members (org_id, user_id, role, state) values (v_id, p_user, 'owner', 'active');
  end if;
  if p->>'do' in ('join', 'leave') then
    if p->>'do' = 'join' then update public.pro_members set state = 'active' where org_id = v_id and user_id = p_user;
    else
      if exists (select 1 from public.pro_members where org_id = v_id and user_id = p_user and role = 'owner') then raise exception 'PRO_OWNER'; end if;
      delete from public.pro_members where org_id = v_id and user_id = p_user;
      update public.pro_links set org_id = null where org_id = v_id and pro = p_user;
    end if;
    perform public.pro_log(p_user, null, 'org_' || (p->>'do'), v_id);
    return '{}'::jsonb;
  end if;
  select role into v_role from public.pro_members where org_id = v_id and user_id = p_user and state = 'active';
  if v_role is null then raise exception 'PRO_ORG'; end if;
  if p->>'do' in ('add', 'remove', 'role', 'edit') and v_role not in ('owner', 'admin') then raise exception 'PRO_ORG'; end if;
  if p->>'do' = 'edit' then update public.pro_orgs set name = coalesce(p->>'name', name), logo = coalesce(p->>'logo', logo) where id = v_id; end if;
  if p->>'do' = 'add' then
    if p->>'role' not in ('admin', 'professional', 'assistant') or (p->>'role' = 'admin' and v_role <> 'owner') then raise exception 'PRO_ORG'; end if;
    select l.members into v_most from public.pro_orgs o join public.pro_members m on m.org_id = o.id and m.role = 'owner' join public.pro_profiles v on v.user_id = m.user_id join public.pro_limits l on l.plan = v.plan where o.id = v_id;
    if (select count(*) from public.pro_members where org_id = v_id) >= v_most then raise exception 'PRO_PLAN_LIMIT'; end if;
    -- Por username exacto; si no existe responde igual, para no servir de buscador de cuentas.
    select user_id into v_who from public.social_profiles where username = lower(p->>'username');
    if v_who is not null and (p->>'role' = 'assistant' or exists (select 1 from public.pro_profiles where user_id = v_who and state = 'verified')) then
      insert into public.pro_members (org_id, user_id, role) values (v_id, v_who, p->>'role') on conflict do nothing;
      if found then perform public.pro_tell(v_who, 'pro', 'org_invite', null); end if;
    end if;
  end if;
  if p->>'do' = 'remove' then
    delete from public.pro_members where org_id = v_id and user_id = (p->>'user')::uuid and role <> 'owner' and (v_role = 'owner' or role <> 'admin');
    if found then update public.pro_links set org_id = null where org_id = v_id and pro = (p->>'user')::uuid; end if;
  end if;
  if p->>'do' = 'role' then update public.pro_members set role = p->>'role' where org_id = v_id and user_id = (p->>'user')::uuid and role <> 'owner' and v_role = 'owner' and p->>'role' in ('admin', 'professional', 'assistant'); end if;
  if p->>'do' is not null then perform public.pro_log(p_user, null, 'org_' || (p->>'do'), v_id); end if;
  -- Administración: nombres, citas y conteos. Ningún expediente.
  return jsonb_build_object('id', v_id, 'role', v_role, 'org', (select jsonb_build_object('name', name, 'kind', kind, 'logo', logo) from public.pro_orgs where id = v_id),
    'members', (select jsonb_agg(jsonb_build_object('user', m.user_id, 'name', coalesce((select card->>'name' from public.pro_profiles where user_id = m.user_id), public.pro_name(m.user_id)), 'role', m.role, 'state', m.state, 'kinds', (select approved from public.pro_profiles where user_id = m.user_id), 'patients', case when v_role <> 'professional' then (select count(*) from public.pro_links l where l.org_id = v_id and l.pro = m.user_id and l.state = 'active') end) order by m.created_at) from public.pro_members m where m.org_id = v_id),
    'patients', case when v_role = 'professional' then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('link', l.id, 'name', public.pro_name(l.patient), 'pro', l.pro, 'proName', (select card->>'name' from public.pro_profiles where user_id = l.pro)) order by l.created_at desc) from public.pro_links l where l.org_id = v_id and l.state = 'active'), '[]') end);
end $$;

-- ───────────── Resumen, directorio, avisos ─────────────

create or replace function public.pro_dashboard(p_user uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.pro_need(p_user);
  return jsonb_build_object(
    'messages', coalesce((select jsonb_agg(jsonb_build_object('link', l.id, 'name', public.pro_name(l.patient), 'kind', m.kind, 'at', m.created_at) order by m.created_at desc) from public.pro_messages m join public.pro_links l on l.id = m.link_id where l.pro = p_user and l.state = 'active' and m.sender <> p_user and (m.read_at is null or m.state = 'open')), '[]'),
    'answers', coalesce((select jsonb_agg(jsonb_build_object('link', l.id, 'name', public.pro_name(l.patient), 'day', a.day, 'at', a.created_at) order by a.created_at desc) from public.pro_answers a join public.pro_links l on l.id = a.link_id where l.pro = p_user and l.state = 'active' and a.seen_at is null), '[]'),
    'proposals', coalesce((select jsonb_agg(jsonb_build_object('link', l.id, 'name', public.pro_name(l.patient), 'kind', r.kind, 'at', r.created_at) order by r.created_at desc) from public.pro_proposals r join public.pro_links l on l.id = r.link_id where l.pro = p_user and l.state = 'active' and r.state = 'open'), '[]'),
    'missing', coalesce((select jsonb_agg(jsonb_build_object('link', l.id, 'name', public.pro_name(l.patient), 'title', f.title, 'last', (select max(day) from public.pro_answers where form_id = f.id))) from public.pro_forms f join public.pro_links l on l.id = f.link_id where l.pro = p_user and l.state = 'active' and f.active and f.every <> 'once' and coalesce((select max(day) from public.pro_answers where form_id = f.id), f.starts) < current_date - case f.every when 'daily' then 2 when 'weekly' then 8 when 'biweekly' then 15 else 32 end), '[]'),
    'notices', coalesce((select jsonb_agg(x) from (select n.id, n.kind, n.link_id "link", n.created_at "at", n.seen_at is not null seen, (select public.pro_name(l.patient) from public.pro_links l where l.id = n.link_id and l.state <> 'ended') "name" from public.pro_notices n where n.user_id = p_user and n.side = 'pro' order by n.created_at desc limit 30) x), '[]'));
end $$;

create or replace function public.pro_directory(p_user uuid, p jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('people', coalesce((select jsonb_agg(public.pro_card(x.user_id)) from (select user_id from public.pro_profiles v where v.listed and v.state = 'verified' and v.user_id <> p_user
    and (p->>'kind' is null or p->>'kind' = any (v.approved)) and (p->>'modality' is null or v.card->'modality' ? (p->>'modality'))
    and (coalesce(p->>'text', '') = '' or concat_ws(' ', v.card->>'name', v.card->>'city', v.card->>'specialties', v.card->>'languages') ilike '%' || replace(replace(p->>'text', '%', ''), '_', '') || '%')
    order by v.reviewed_at desc limit 50) x), '[]')); $$;

/** Toma lo pendiente para mandarlo al teléfono, una sola vez. Sin nombres ni datos de salud: sólo el tipo. */
create or replace function public.pro_notices_take(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  with taken as (update public.pro_notices set pushed_at = now() where user_id = p_user and pushed_at is null and seen_at is null and created_at > now() - interval '1 day' returning id, side, kind, link_id)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'side', side, 'kind', kind, 'link', link_id)), '[]') into r from taken;
  return jsonb_build_object('notices', r);
end $$;
create or replace function public.pro_seen(p_user uuid, p jsonb) returns jsonb
language sql security definer set search_path = public as $$ update public.pro_notices set seen_at = now() where user_id = p_user and side = p->>'side' and seen_at is null; select '{}'::jsonb; $$;

create or replace function public.pro_contribute(p_user uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.pro_need(p_user);
  if p ? 'revoke' then update public.pro_contributions set revoked_at = now() where pro = p_user and revoked_at is null and (p->>'revoke' = 'all' or id = (p->>'revoke')::uuid); return '{}'::jsonb; end if;
  if not (select enabled from public.pro_switches where key = 'secondary_use') then raise exception 'PRO_SECONDARY_OFF'; end if;
  insert into public.pro_contributions (id, pro, template_id, version, payload) select (p->>'id')::uuid, p_user, t.id, (p->>'version')::integer, t.payload from public.pro_templates t where t.id = (p->>'template')::uuid and t.pro = p_user on conflict (id) do nothing;
  return '{}'::jsonb;
end $$;

/** ¿Puede esta cuenta ver este archivo? Documentos del alta: su dueño o quien verifica. Archivos del chat y del expediente: las dos partes de la relación. */
create or replace function public.pro_file_ok(p_user uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_folder text := split_part(p->>'path', '/', 1); v_id uuid := split_part(p->>'path', '/', 2)::uuid; v public.pro_links;
begin
  if v_folder = 'credential' then return jsonb_build_object('ok', v_id = p_user or (not coalesce((p->>'write')::boolean, false) and exists (select 1 from public.social_staff where user_id = p_user and owner))); end if;
  if v_folder = 'photo' then return jsonb_build_object('ok', v_id = p_user or (not coalesce((p->>'write')::boolean, false) and exists (select 1 from public.pro_profiles where user_id = v_id and state = 'verified'))); end if;
  if v_folder <> 'link' then return jsonb_build_object('ok', false); end if;
  v := public.pro_side(p_user, v_id, coalesce((p->>'write')::boolean, false), p->>'mfa');
  return jsonb_build_object('ok', true);
exception when others then return jsonb_build_object('ok', false);
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('pro-files', 'pro-files', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']) on conflict (id) do nothing;

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'pro\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
