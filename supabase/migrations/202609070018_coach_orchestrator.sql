-- Durable, idempotent write boundary for VITACOACH. The model never writes
-- tables directly; the API invokes this function after schema validation.

alter table public.coach_messages
  add column if not exists source text not null default 'TEXT'
    check (source in ('TEXT', 'CALL')),
  add column if not exists call_id uuid references public.voice_call_sessions(id) on delete set null,
  add column if not exists started_at timestamptz,
  add column if not exists ended_at timestamptz,
  add column if not exists is_final boolean not null default true;

create index if not exists coach_messages_call_idx
  on public.coach_messages(user_id, call_id, created_at)
  where call_id is not null;

alter table public.meal_entries
  add column if not exists food_components jsonb not null default '[]'::jsonb,
  add column if not exists nutrition_confidence text
    check (nutrition_confidence is null or nutrition_confidence in ('HIGH', 'MEDIUM', 'LOW')),
  add column if not exists data_source text,
  add column if not exists source_reference text,
  add column if not exists estimation_note text,
  add column if not exists source_message_id uuid references public.coach_messages(id) on delete set null,
  add column if not exists source_call_turn_id text,
  add column if not exists operation_hash text;

alter table public.workout_sessions
  add column if not exists energy_method text,
  add column if not exists met_value numeric,
  add column if not exists total_calories_burned integer check (total_calories_burned is null or total_calories_burned >= 0),
  add column if not exists source_message_id uuid references public.coach_messages(id) on delete set null,
  add column if not exists source_call_turn_id text,
  add column if not exists operation_hash text;

alter table public.sleep_entries
  add column if not exists source_message_id uuid references public.coach_messages(id) on delete set null,
  add column if not exists source_call_turn_id text,
  add column if not exists operation_hash text;

create unique index if not exists meal_entries_user_operation_hash_idx
  on public.meal_entries(user_id, operation_hash) where operation_hash is not null;
create unique index if not exists workout_sessions_user_operation_hash_idx
  on public.workout_sessions(user_id, operation_hash) where operation_hash is not null;
create unique index if not exists sleep_entries_user_operation_hash_idx
  on public.sleep_entries(user_id, operation_hash) where operation_hash is not null;

create table if not exists public.coach_operations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_hash text not null,
  intent text not null check (intent in (
    'LOG_FOOD', 'UPDATE_FOOD', 'DELETE_FOOD',
    'LOG_WORKOUT', 'UPDATE_WORKOUT', 'DELETE_WORKOUT',
    'LOG_WEIGHT', 'LOG_SLEEP', 'SET_GOAL'
  )),
  source text not null check (source in ('TEXT', 'CALL')),
  source_message_id uuid references public.coach_messages(id) on delete set null,
  source_call_turn_id text,
  call_id uuid references public.voice_call_sessions(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'completed', 'failed')),
  request_payload jsonb not null,
  result_payload jsonb,
  error_code text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique(user_id, operation_hash)
);

create index if not exists coach_operations_user_created_idx
  on public.coach_operations(user_id, created_at desc);

alter table public.coach_operations enable row level security;
drop policy if exists "coach_operations_owner_read" on public.coach_operations;
create policy "coach_operations_owner_read" on public.coach_operations
  for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.execute_coach_action(
  p_user_id uuid,
  p_operation_hash text,
  p_source text,
  p_source_message_id uuid,
  p_source_call_turn_id text,
  p_call_id uuid,
  p_action jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_operation_id uuid;
  v_entity_id uuid := gen_random_uuid();
  v_intent text := p_action->>'intent';
  v_payload jsonb := p_action->'payload';
  v_result jsonb;
begin
  if p_user_id is null or p_operation_hash is null or char_length(p_operation_hash) < 16 then
    raise exception using errcode = '22023', message = 'INVALID_COACH_OPERATION';
  end if;
  if p_source not in ('TEXT', 'CALL') then
    raise exception using errcode = '22023', message = 'INVALID_COACH_SOURCE';
  end if;

  insert into public.coach_operations (
    user_id, operation_hash, intent, source, source_message_id,
    source_call_turn_id, call_id, request_payload
  ) values (
    p_user_id, p_operation_hash, v_intent, p_source, p_source_message_id,
    p_source_call_turn_id, p_call_id, p_action
  ) on conflict (user_id, operation_hash) do nothing
  returning id into v_operation_id;

  if v_operation_id is null then
    select result_payload into v_result from public.coach_operations
      where user_id = p_user_id and operation_hash = p_operation_hash;
    if v_result is null then
      raise exception using errcode = '40001', message = 'COACH_OPERATION_IN_PROGRESS';
    end if;
    return v_result || jsonb_build_object('idempotentReplay', true);
  end if;

  if v_intent = 'LOG_FOOD' then
    insert into public.meal_entries (
      id, user_id, source, meal_type, name_snapshot, quantity, calories,
      protein_g, carbohydrates_g, fat_g, user_confirmed, occurred_at,
      food_components, nutrition_confidence, data_source, source_reference,
      estimation_note, source_message_id, source_call_turn_id, operation_hash
    ) values (
      v_entity_id, p_user_id,
      case when coalesce(v_payload->>'entrySource', 'manual') = 'photo' then 'photo' else 'manual' end,
      v_payload->>'mealType', v_payload->>'name', 1,
      (v_payload->>'calories')::numeric, (v_payload->>'proteinG')::numeric,
      (v_payload->>'carbohydratesG')::numeric, (v_payload->>'fatG')::numeric,
      true, (v_payload->>'occurredAt')::timestamptz,
      coalesce(v_payload->'components', '[]'::jsonb), v_payload->>'confidence',
      v_payload->>'dataSource', v_payload->>'sourceReference',
      v_payload->>'estimationNote', p_source_message_id, p_source_call_turn_id,
      p_operation_hash
    );
    v_result := jsonb_build_object('intent', v_intent, 'entityType', 'meal', 'entityId', v_entity_id);
  elsif v_intent = 'LOG_WORKOUT' then
    insert into public.workout_sessions (
      id, user_id, workout_day_id, workout_title, started_at, completed_at,
      duration_seconds, perceived_effort, source, activity_type,
      calories_burned, requirement_credit_minutes, feedback,
      energy_method, met_value, total_calories_burned, source_message_id, source_call_turn_id, operation_hash
    ) values (
      v_entity_id, p_user_id, 'vitacoach', v_payload->>'title',
      (v_payload->>'startedAt')::timestamptz, (v_payload->>'occurredAt')::timestamptz,
      ((v_payload->>'durationMinutes')::numeric * 60)::integer,
      (v_payload->>'perceivedEffort')::integer, 'manual', v_payload->>'activityType',
      (v_payload->>'activeCalories')::integer, (v_payload->>'durationMinutes')::integer,
      v_payload->>'feedback', v_payload->>'energyMethod',
      nullif(v_payload->>'metValue', '')::numeric, (v_payload->>'totalCalories')::integer, p_source_message_id,
      p_source_call_turn_id, p_operation_hash
    );
    v_result := jsonb_build_object('intent', v_intent, 'entityType', 'workout', 'entityId', v_entity_id);
  elsif v_intent = 'LOG_WEIGHT' then
    insert into public.weight_entries (id, user_id, weight_kg, recorded_at)
    values (v_entity_id, p_user_id, (v_payload->>'weightKg')::numeric, (v_payload->>'recordedAt')::timestamptz);
    v_result := jsonb_build_object('intent', v_intent, 'entityType', 'weight', 'entityId', v_entity_id);
  elsif v_intent = 'LOG_SLEEP' then
    insert into public.sleep_entries (
      id, user_id, started_at, ended_at, duration_minutes, source, quality,
      note, source_message_id, source_call_turn_id, operation_hash
    ) values (
      v_entity_id, p_user_id, (v_payload->>'startedAt')::timestamptz,
      (v_payload->>'endedAt')::timestamptz, (v_payload->>'durationMinutes')::integer,
      'vitacoach', nullif(v_payload->>'quality', '')::integer,
      v_payload->>'note', p_source_message_id, p_source_call_turn_id, p_operation_hash
    );
    v_result := jsonb_build_object('intent', v_intent, 'entityType', 'sleep', 'entityId', v_entity_id);
  else
    raise exception using errcode = '22023', message = 'UNSUPPORTED_COACH_INTENT';
  end if;

  update public.coach_operations set status = 'completed', result_payload = v_result,
    completed_at = now() where id = v_operation_id;
  return v_result || jsonb_build_object('idempotentReplay', false);
exception when others then
  -- The transaction rollback guarantees no operation can claim success while
  -- its domain row is missing. API logs retain request_id/error details.
  raise;
end;
$$;

revoke all on function public.execute_coach_action(uuid, text, text, uuid, text, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.execute_coach_action(uuid, text, text, uuid, text, uuid, jsonb)
  to service_role;

comment on table public.coach_operations is
  'Idempotency and audit ledger for validated VITACOACH domain writes.';
