-- Las llamadas llegan como llamadas del iPhone (PushKit y CallKit).

-- Cada teléfono guarda otro token, sólo para llamadas.
alter table public.notification_devices drop constraint if exists notification_devices_platform_check;
alter table public.notification_devices add constraint notification_devices_platform_check check (platform in ('ios', 'web', 'ios_voip'));

-- Suena 45 segundos; lo demás es para desbloquear el teléfono y abrir la app después de contestar.
create or replace function public.social_calls_expire(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_call public.social_calls;
begin
  for v_call in select * from public.social_calls where p_user in (caller, callee) and state in ('ringing', 'active')
    and case when state = 'ringing' then created_at < now() - interval '70 seconds' or caller_seen < now() - interval '20 seconds'
      else greatest(caller_seen, coalesce(callee_seen, 'epoch')) < now() - interval '45 seconds' or least(caller_seen, coalesce(callee_seen, answered_at)) < now() - interval '75 seconds' end loop
    perform public.social_call_close(v_call.id, case when v_call.state = 'ringing' then 'missed' else 'ended' end);
  end loop;
end $$;
revoke all on function public.social_calls_expire(uuid) from public, anon, authenticated;
grant execute on function public.social_calls_expire(uuid) to service_role;
