-- LOOMA scheduled cleanup: one-time setup (Vault + test call).
--
-- Run this in the Supabase SQL Editor AFTER:
--   1) 20261227000001_video_moments_cleanup.sql and 20261228000001_scheduled_cleanup.sql are run, and
--   2) the Edge Function "cleanup-expired-media" is deployed.
--
-- BEFORE running: replace PASTE_DEFAULT_SECRET_KEY below with your project's default secret key.
-- Find it at: Dashboard > Settings > API Keys > Secret keys > default (starts with "sb_secret_").
-- The secret key is PRIVATE. Never commit it, share it in chat, or put it in the app.
--
-- This file stores the project URL and the secret key in Supabase Vault, so the cron job
-- can call the Edge Function without writing the key in the job text.

do $$
declare
  v_url text := 'https://xpxtqrwukdcvyeefecyb.supabase.co';
  v_secret text := 'PASTE_DEFAULT_SECRET_KEY';
  v_id uuid;
begin
  if v_secret = 'PASTE_DEFAULT_SECRET_KEY' or v_secret not like 'sb_secret_%' then
    raise exception 'Replace PASTE_DEFAULT_SECRET_KEY with your project default secret key (starts with sb_secret_) first.';
  end if;

  select id into v_id from vault.secrets where name = 'looma_project_url';
  if v_id is null then
    perform vault.create_secret(v_url, 'looma_project_url', 'LOOMA project URL for the scheduled media cleanup');
  else
    perform vault.update_secret(v_id, v_url);
  end if;

  select id into v_id from vault.secrets where name = 'looma_secret_key';
  if v_id is null then
    perform vault.create_secret(v_secret, 'looma_secret_key', 'LOOMA secret key for the scheduled media cleanup');
  else
    perform vault.update_secret(v_id, v_secret);
  end if;
end $$;

-- Test call: run the cleanup once now.
select net.http_post(
  url := (select decrypted_secret from vault.decrypted_secrets where name = 'looma_project_url')
    || '/functions/v1/cleanup-expired-media',
  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'looma_secret_key')
  ),
  body := jsonb_build_object('trigger', 'manual-test', 'at', now()),
  timeout_milliseconds := 50000
) as test_request_id;

-- Check the schedule (expect 1 row: looma-cleanup-expired-media, */30 * * * *, active).
select jobid, jobname, schedule, active
from cron.job
where jobname = 'looma-cleanup-expired-media';
