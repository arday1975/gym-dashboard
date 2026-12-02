-- Stage 3: lets your iPhone Shortcut send steps + nutrition to the app.
-- Paste all of this into Supabase > SQL Editor and press Run (once).

create table if not exists public.health_tokens (
  user_id uuid primary key references auth.users on delete cascade,
  token text unique not null
);
alter table public.health_tokens enable row level security;

-- Called by the app (signed in) to create/replace your personal Shortcut key.
create or replace function public.new_health_token() returns text
language plpgsql security definer set search_path = public as $$
declare t text := replace(gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into health_tokens (user_id, token) values (auth.uid(), t)
  on conflict (user_id) do update set token = excluded.token;
  return t;
end $$;
revoke all on function public.new_health_token() from public, anon;
grant execute on function public.new_health_token() to authenticated;

-- Called by the iPhone Shortcut. Saves one day of steps + nutrition.
create or replace function public.log_health(
  p_token text, p_date text default null,
  p_steps numeric default null, p_kcal numeric default null,
  p_protein numeric default null, p_fat numeric default null, p_carbs numeric default null
) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid; d date; rid text; payload jsonb;
begin
  select user_id into uid from health_tokens where token = trim(p_token);
  if uid is null then raise exception 'Unknown key: copy it again from the Gym app (Settings > Apple Health)'; end if;
  if length(coalesce(p_date, '')) >= 10 then d := left(p_date, 10)::date; else d := current_date; end if;
  rid := 'hl_' || d::text;
  payload := jsonb_strip_nulls(jsonb_build_object(
    'id', rid, 'date', d::text,
    'steps', round(p_steps), 'kcal', round(p_kcal),
    'protein', round(p_protein, 1), 'fat', round(p_fat, 1), 'carbs', round(p_carbs, 1),
    'syncedAt', now()));
  insert into records (user_id, id, kind, data) values (uid, rid, 'health', payload)
  on conflict (user_id, id) do update set data = records.data || excluded.data, deleted = false;
  return 'Sent to Gym: ' || coalesce(round(p_steps)::text, '?') || ' steps, ' || coalesce(round(p_kcal)::text, '?') || ' kcal';
end $$;
revoke all on function public.log_health(text, text, numeric, numeric, numeric, numeric, numeric) from public;
grant execute on function public.log_health(text, text, numeric, numeric, numeric, numeric, numeric) to anon, authenticated;
