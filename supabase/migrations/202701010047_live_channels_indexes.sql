-- Permiso para los canales en vivo e índices para borrar cuentas y publicaciones sin recorrer tablas completas.

-- La 0024 quitó a las sesiones el permiso de ejecutar esta función, que usan las reglas de los canales.
-- Sin él nadie podía entrar: mensajes, llamadas y jugadas sólo llegaban con la revisión periódica.
revoke all on function public.social_can_join(text) from public, anon;
grant execute on function public.social_can_join(text) to authenticated, service_role;

create index if not exists coach_memories_source_message_id_fk_idx on public.coach_memories (source_message_id) where source_message_id is not null;
create index if not exists coach_messages_call_id_fk_idx on public.coach_messages (call_id) where call_id is not null;
create index if not exists coach_operations_call_id_fk_idx on public.coach_operations (call_id) where call_id is not null;
create index if not exists coach_operations_source_message_id_fk_idx on public.coach_operations (source_message_id) where source_message_id is not null;
create index if not exists game_matches_host_fk_idx on public.game_matches (host) where host is not null;
create index if not exists grocery_estimates_user_id_fk_idx on public.grocery_estimates (user_id) where user_id is not null;
create index if not exists live_comments_author_fk_idx on public.live_comments (author);
create index if not exists live_products_product_fk_idx on public.live_products (product);
create index if not exists live_rooms_pinned_fk_idx on public.live_rooms (pinned) where pinned is not null;
create index if not exists live_signals_recipient_fk_idx on public.live_signals (recipient);
create index if not exists live_signals_sender_fk_idx on public.live_signals (sender);
create index if not exists live_viewers_user_id_fk_idx on public.live_viewers (user_id);
create index if not exists meal_entries_food_id_fk_idx on public.meal_entries (food_id) where food_id is not null;
create index if not exists meal_entries_personal_food_id_fk_idx on public.meal_entries (personal_food_id) where personal_food_id is not null;
create index if not exists meal_entries_source_message_id_fk_idx on public.meal_entries (source_message_id) where source_message_id is not null;
create index if not exists personal_foods_user_id_fk_idx on public.personal_foods (user_id);
create index if not exists sleep_entries_source_message_id_fk_idx on public.sleep_entries (source_message_id) where source_message_id is not null;
create index if not exists social_challenges_creator_fk_idx on public.social_challenges (creator) where creator is not null;
create index if not exists social_couples_requester_fk_idx on public.social_couples (requester);
create index if not exists social_groups_created_by_fk_idx on public.social_groups (created_by) where created_by is not null;
create index if not exists social_highlights_cover_fk_idx on public.social_highlights (cover) where cover is not null;
create index if not exists social_notices_group_id_fk_idx on public.social_notices (group_id) where group_id is not null;
create index if not exists social_reports_reported_fk_idx on public.social_reports (reported) where reported is not null;
create index if not exists social_reports_reporter_fk_idx on public.social_reports (reporter) where reporter is not null;
create index if not exists social_staff_log_person_fk_idx on public.social_staff_log (person) where person is not null;
create index if not exists social_staff_log_staff_fk_idx on public.social_staff_log (staff) where staff is not null;
create index if not exists social_temporary_chats_b_fk_idx on public.social_temporary_chats (b);
create index if not exists social_temporary_chats_started_by_fk_idx on public.social_temporary_chats (started_by);
create index if not exists workout_session_exercises_session_id_fk_idx on public.workout_session_exercises (session_id);
create index if not exists workout_sessions_source_message_id_fk_idx on public.workout_sessions (source_message_id) where source_message_id is not null;
