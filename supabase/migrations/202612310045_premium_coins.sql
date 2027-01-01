-- Regalo diario de VITACOINS para quien tiene Premium: un motivo más en el libro de monedas. No borra ni cambia nada guardado.
alter table public.coin_ledger drop constraint if exists coin_ledger_reason_check;
alter table public.coin_ledger add constraint coin_ledger_reason_check check (reason in ('welcome', 'visit', 'meal', 'workout', 'sleep', 'weight', 'puzzle', 'week', 'streak', 'chess', 'premium', 'table_in', 'table_out', 'table_back'));
