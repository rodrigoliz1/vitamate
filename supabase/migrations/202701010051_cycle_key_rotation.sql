-- VITACYCLE: cambiar la llave que cifra los registros sin perder nada y sin cerrar el servicio.
-- La base sigue sin ver contenido: sólo cambia un texto cifrado por otro. Se puede ejecutar más de una vez.

/* Huella de la llave con la que quedó la cuenta. Nula: la primera llave. */
alter table public.cycle_vaults add column if not exists key_mark text;

create or replace function public.cycle_rekey_page(p_user uuid, p_mark text, p_after text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when v.user_id is null or v.key_mark = p_mark then jsonb_build_object('done', true, 'records', '[]'::jsonb)
    else jsonb_build_object('done', false, 'records', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'payload', r.payload) order by r.id collate "C")
      from (select id, payload from public.cycle_records where user_id = p_user and id collate "C" > p_after order by id collate "C" limit 200) r), '[]')) end
  from (select 1) one left join public.cycle_vaults v on v.user_id = p_user;
$$;

/* Conserva fecha y revisión: los teléfonos no vuelven a bajar nada. Dos a la vez no estorban: el segundo ya no encuentra el identificador anterior. */
create or replace function public.cycle_rekey(p_user uuid, p_mark text, p_last boolean, p_records jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.cycle_vaults where user_id = p_user for update;
  update public.cycle_records r set id = i.id, payload = i.payload
    from jsonb_to_recordset(p_records) as i(old text, id text, payload text)
    where r.user_id = p_user and r.id = i.old and not exists (select 1 from public.cycle_records o where o.user_id = p_user and o.id = i.id);
  -- Si ya existía la versión nueva, la anterior sobra.
  delete from public.cycle_records r using jsonb_to_recordset(p_records) as i(old text, id text, payload text)
    where r.user_id = p_user and r.id = i.old and i.old <> i.id;
  if p_last then update public.cycle_vaults set key_mark = p_mark where user_id = p_user; end if;
end $$;

create or replace function public.cycle_rekey_queue(p_mark text, p_limit integer) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('left', (select count(*) from public.cycle_vaults where key_mark is distinct from p_mark),
    'users', coalesce((select jsonb_agg(user_id) from (select user_id from public.cycle_vaults where key_mark is distinct from p_mark order by user_id limit least(greatest(p_limit, 1), 50)) q), '[]'));
$$;

do $$
declare v_function regprocedure;
begin
  for v_function in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in ('cycle_rekey_page', 'cycle_rekey', 'cycle_rekey_queue') loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end $$;
