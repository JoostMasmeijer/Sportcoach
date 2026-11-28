-- Update the coach profile as "coach" (keeps the previous version via the trigger).
-- Runs with the caller's rights, so RLS still applies.
create or replace function public.coach_update_profile(p_markdown text) returns integer
language plpgsql security invoker set search_path = '' as $$
declare v integer;
begin
  perform set_config('app.saved_by', 'coach', true);
  insert into public.coach_profile (user_id, markdown) values (auth.uid(), p_markdown)
  on conflict (user_id) do update set markdown = excluded.markdown
  returning version into v;
  return v;
end $$;
revoke all on function public.coach_update_profile(text) from public, anon;
grant execute on function public.coach_update_profile(text) to authenticated;
