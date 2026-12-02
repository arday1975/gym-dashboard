-- Fix 2: forgiving key matching + readable messages instead of errors.
create or replace function public.log_health(
  p_token text, p_date text default null,
  p_steps text default null, p_kcal text default null,
  p_protein text default null, p_fat text default null, p_carbs text default null
) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid; d date; rid text; payload jsonb; k text;
  n_steps numeric := to_num(p_steps); n_kcal numeric := to_num(p_kcal);
  n_protein numeric := to_num(p_protein); n_fat numeric := to_num(p_fat); n_carbs numeric := to_num(p_carbs);
begin
  k := lower(regexp_replace(coalesce(p_token, ''), '[^a-zA-Z0-9]', '', 'g'));
  select user_id into uid from health_tokens where token = k;
  if uid is null then
    return 'Key not recognised. The Shortcut sent ' || length(k) || ' characters starting "' || left(k, 6) || '" and ending "' || right(k, 4) || '". Copy the key again from the Gym app.';
  end if;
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
notify pgrst, 'reload schema';
