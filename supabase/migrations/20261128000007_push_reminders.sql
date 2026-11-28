-- Every 15 minutes: inhaler reminders before planned sessions (see push function).
select cron.schedule('push-reminders', '*/15 * * * *', $$ select public.srv_call_function('push', '{"action":"reminders"}'::jsonb) $$);
