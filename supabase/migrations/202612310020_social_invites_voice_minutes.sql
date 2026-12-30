-- 1) VITACOACH por voz: 15 minutos incluidos al mes. Los minutos comprados no cambian.
alter table public.voice_credit_accounts alter column monthly_allowance_seconds set default 900;
update public.voice_credit_accounts set monthly_allowance_seconds = 900, updated_at = now() where monthly_allowance_seconds = 1800;

-- 2) Correo al recibir una solicitud de amistad, con opción de apagarlo.
alter table public.social_profiles add column if not exists email_notices boolean not null default true;

create table if not exists public.social_request_emails (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references public.social_profiles(user_id) on delete cascade,
  recipient uuid not null references public.social_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists social_request_emails_recipient_idx on public.social_request_emails (recipient, created_at desc);
create index if not exists social_request_emails_sender_idx on public.social_request_emails (sender);
alter table public.social_request_emails enable row level security;
revoke all on public.social_request_emails from anon, authenticated;
grant select, insert, update, delete on public.social_request_emails to service_role;

create or replace function public.social_set_email_notices(p_user uuid, p_enabled boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.social_require_profile(p_user);
  update public.social_profiles set email_notices = p_enabled, updated_at = now() where user_id = p_user;
end $$;

-- Reserva el envío y devuelve los datos del correo, o null si no toca mandarlo:
-- uno por persona cada 7 días y cinco al día por cuenta, para que nadie lo use
-- para llenar el buzón de otra persona.
create or replace function public.social_claim_request_email(p_sender uuid, p_recipient uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_result jsonb;
begin
  perform 1 from public.social_profiles where user_id = p_recipient and email_notices for update;
  if not found then return null; end if;
  if not exists (select 1 from public.social_friendships where requester = p_sender and addressee = p_recipient and status = 'pending') then return null; end if;
  if exists (select 1 from public.social_request_emails where sender = p_sender and recipient = p_recipient and created_at > now() - interval '7 days') then return null; end if;
  if (select count(*) from public.social_request_emails where recipient = p_recipient and created_at > now() - interval '1 day') >= 5 then return null; end if;
  select jsonb_build_object('email', u.email, 'locale', p.locale, 'recipient', public.social_person(p_recipient), 'sender', public.social_person(p_sender))
    into v_result from auth.users u left join public.profiles p on p.id = u.id
    where u.id = p_recipient and u.email is not null and u.email_confirmed_at is not null;
  if v_result is null then return null; end if;
  insert into public.social_request_emails (sender, recipient) values (p_sender, p_recipient);
  delete from public.social_request_emails where recipient = p_recipient and created_at < now() - interval '30 days';
  return v_result;
end $$;

-- 3) Quién te mandó solicitud. Sólo lo ve quien la recibió y mientras esté
-- pendiente. Racha y nivel, sólo si esa persona comparte su semana.
create or replace function public.social_request_card(p_user uuid, p_other uuid, p_today date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_card jsonb;
begin
  if not exists (select 1 from public.social_friendships where requester = p_other and addressee = p_user and status = 'pending') then
    raise exception 'REQUEST_NOT_FOUND';
  end if;
  with friends_of as (
    select p_user as owner, case when requester = p_user then addressee else requester end as friend from public.social_friendships where status = 'accepted' and p_user in (requester, addressee)
    union all
    select p_other, case when requester = p_other then addressee else requester end from public.social_friendships where status = 'accepted' and p_other in (requester, addressee)
  ), mutual as (
    select friend from friends_of group by friend having count(distinct owner) = 2
  )
  select public.social_person(p_other)
    || jsonb_build_object('memberSince', u.created_at, 'sharing', s.sharing,
      'mutualCount', (select count(*) from mutual),
      'mutual', coalesce((select jsonb_agg(public.social_person(friend)->>'name') from (select friend from mutual order by friend limit 3) shown), '[]'::jsonb))
    || case when s.sharing then jsonb_build_object('level', s.level, 'streak', case when s.streak_until >= p_today then s.streak else 0 end) else '{}'::jsonb end
  into v_card
  from public.social_profiles s join auth.users u on u.id = s.user_id where s.user_id = p_other;
  return v_card;
end $$;

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in ('social_set_email_notices', 'social_claim_request_email', 'social_request_card') loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
