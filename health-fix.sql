-- Fix: accept blank / text values from the Shortcut (e.g. no food logged yet today).
drop function if exists public.log_health(text, text, numeric, numeric, numeric, numeric, numeric);

create or replace function public.to_num(v text) returns numeric
language plpgsql immutable as $$
declare s text;
begin
  s := regexp_replace(coalesce(v, ''), '[^0-9.,-]', '', 'g');
  if s = '' or s = '-' then return null; end if;
  if s like '%,%' and s like '%.%' then s := replace(s, ',', '');
  elsif s ~ '^-?\d{1,3}(,\d{3})+$' then s := replace(s, ',', '');
  else s := replace(s, ',', '.'); end if;
  return s::numeric;
exception when others then return null;
end $$;

create or replace function public.log_health(
  p_token text, p_date text default null,
  p_steps text default null, p_kcal text default null,
  p_protein text default null, p_fat text default null, p_carbs text default null
) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid; d date; rid text; payload jsonb;
  n_steps numeric := to_num(p_steps); n_kcal numeric := to_num(p_kcal);
  n_protein numeric := to_num(p_protein); n_fat numeric := to_num(p_fat); n_carbs numeric := to_num(p_carbs);
begin
  select user_id into uid from health_tokens where token = trim(p_token);
  if uid is null then raise exception 'Unknown key: copy it again from the Gym app (Settings > Apple Health)'; end if;
  begin d := left(trim(p_date), 10)::date; exception when others then d := current_date; end;
  if d is null then d := current_date; end if;
  rid := 'hl_' || d::text;
  payload := jsonb_strip_nulls(jsonb_build_object(
    'id', rid, 'date', d::text,
    'steps', round(n_steps), 'kcal', round(n_kcal),
    'protein', round(n_protein, 1), 'fat', round(n_fat, 1), 'carbs', round(n_carbs, 1),
    'syncedAt', now()));
  insert into records (user_id, id, kind, data) values (uid, rid, 'health', payload)
  on conflict (user_id, id) do update set data = records.data || excluded.data, deleted = false;
  return 'Sent to Gym: ' || coalesce(round(n_steps)::text, '0') || ' steps, ' || coalesce(round(n_kcal)::text, '0') || ' kcal';
end $$;
revoke all on function public.log_health(text, text, text, text, text, text, text) from public;
grant execute on function public.log_health(text, text, text, text, text, text, text) to anon, authenticated;
