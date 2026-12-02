-- Fix 3: accept the Shortcut's fields even if a name has a stray space or capital letter.
create or replace function public.log_health(json) returns text
language plpgsql as $$
declare n jsonb;
begin
  select coalesce(jsonb_object_agg(lower(regexp_replace(key, '[^a-zA-Z_]', '', 'g')), value), '{}'::jsonb)
    into n from jsonb_each($1::jsonb);
  return public.log_health(n->>'p_token', n->>'p_date', n->>'p_steps', n->>'p_kcal', n->>'p_protein', n->>'p_fat', n->>'p_carbs');
end $$;
grant execute on function public.log_health(json) to anon, authenticated;
notify pgrst, 'reload schema';
