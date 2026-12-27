-- LOOMA scheduled media cleanup (server-side, works even when nobody opens the app).
--
-- Run this whole file in the Supabase SQL Editor AFTER 20261227000001_video_moments_cleanup.sql.
-- It is safe to run again.
--
-- What it does:
--   1) Moves the cleanup logic into app_private functions (no sign-in check).
--   2) Keeps the signed-in RPCs the app uses, and adds service-only RPCs for the Edge Function.
--   3) Turns on pg_cron and pg_net, and schedules the cleanup-expired-media Edge Function
--      every 30 minutes.
--
-- Before the schedule can work you must deploy the Edge Function "cleanup-expired-media"
-- and store the project URL and default secret key in Supabase Vault
-- (run supabase/scheduled_cleanup_setup.sql for that step). Never put the secret key in this file.

-- ---------------------------------------------------------------------------
-- 1) Extensions
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron;
create extension if not exists pg_net;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- ---------------------------------------------------------------------------
-- 2) Internal cleanup functions (not reachable through the API)
-- ---------------------------------------------------------------------------
-- Heads-up for approved videos within 12 hours of deletion. Each video gets one reminder.
create or replace function app_private.video_expiry_reminders()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer := 0;
begin
  insert into public.notifications (user_id, kind, title, body, moment_id)
  select m.author_id,
         'video_expiring',
         'Your video will be deleted soon',
         'Videos are removed after 72 hours to save storage space. Save a copy to your phone now if you want to keep it.',
         m.id
  from public.moments m
  where m.media_type = 'video'
    and m.moderation_status = 'approved'
    and m.expires_at > now()
    and m.expires_at <= now() + interval '12 hours'
    and not exists (
      select 1 from public.notifications n
      where n.moment_id = m.id and n.kind = 'video_expiring'
    )
  on conflict (moment_id, kind) where moment_id is not null do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Oldest expired photo and video moments first.
create or replace function app_private.expired_media(p_limit integer default 100)
returns table (
  moment_id uuid,
  media_path text,
  media_type text,
  author_id uuid
)
language sql
stable
security definer
set search_path = public
as $$
  select m.id, m.media_path, m.media_type, m.author_id
  from public.moments m
  where m.expires_at <= now()
  order by m.expires_at asc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
$$;

-- Deletes only expired moments whose files were already removed through the Storage API.
-- Adds the "video removed" notification before deleting the row.
create or replace function app_private.finalize_expired(p_moment_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ids uuid[];
  v_count integer := 0;
begin
  select coalesce(array_agg(m.id), '{}'::uuid[]) into v_ids
  from public.moments m
  where m.id = any(coalesce(p_moment_ids, '{}'::uuid[]))
    and m.expires_at <= now();

  if cardinality(v_ids) = 0 then return 0; end if;

  insert into public.notifications (user_id, kind, title, body, moment_id)
  select m.author_id,
         'video_removed',
         'Video deleted to save space',
         'Your video reached its 72-hour limit and was removed from LOOMA to free storage space. The original is still in your phone gallery if you saved it.',
         m.id
  from public.moments m
  where m.id = any(v_ids) and m.media_type = 'video'
  on conflict (moment_id, kind) where moment_id is not null do nothing;

  delete from public.moments where id = any(v_ids);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on all functions in schema app_private from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3) Signed-in RPCs used by the app (same names and behaviour as before)
-- ---------------------------------------------------------------------------
create or replace function public.queue_video_expiry_reminders()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  return app_private.video_expiry_reminders();
end;
$$;

create or replace function public.list_expired_media(p_limit integer default 50)
returns table (
  moment_id uuid,
  media_path text,
  media_type text,
  author_id uuid
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  return query select * from app_private.expired_media(least(greatest(coalesce(p_limit, 50), 1), 100));
end;
$$;

create or replace function public.finalize_expired_moments(p_moment_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  return app_private.finalize_expired(p_moment_ids);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4) Service-only RPCs for the scheduled Edge Function (service_role key only)
-- ---------------------------------------------------------------------------
create or replace function public.service_queue_video_expiry_reminders()
returns integer
language sql
security definer
set search_path = public
as $$
  select app_private.video_expiry_reminders();
$$;

create or replace function public.service_list_expired_media(p_limit integer default 100)
returns table (
  moment_id uuid,
  media_path text,
  media_type text,
  author_id uuid
)
language sql
stable
security definer
set search_path = public
as $$
  select * from app_private.expired_media(p_limit);
$$;

create or replace function public.service_finalize_expired_moments(p_moment_ids uuid[])
returns integer
language sql
security definer
set search_path = public
as $$
  select app_private.finalize_expired(p_moment_ids);
$$;

revoke all on function public.service_queue_video_expiry_reminders() from public, anon, authenticated;
revoke all on function public.service_list_expired_media(integer) from public, anon, authenticated;
revoke all on function public.service_finalize_expired_moments(uuid[]) from public, anon, authenticated;

grant execute on function public.service_queue_video_expiry_reminders() to service_role;
grant execute on function public.service_list_expired_media(integer) to service_role;
grant execute on function public.service_finalize_expired_moments(uuid[]) to service_role;

-- ---------------------------------------------------------------------------
-- 5) Schedule: call the Edge Function every 30 minutes
-- ---------------------------------------------------------------------------
-- The URL and secret key come from Supabase Vault (see supabase/scheduled_cleanup_setup.sql).
select cron.unschedule('looma-cleanup-expired-media')
where exists (select 1 from cron.job where jobname = 'looma-cleanup-expired-media');

select cron.schedule(
  'looma-cleanup-expired-media',
  '*/30 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'looma_project_url')
      || '/functions/v1/cleanup-expired-media',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'looma_secret_key')
    ),
    body := jsonb_build_object('trigger', 'pg_cron', 'at', now()),
    timeout_milliseconds := 50000
  ) as request_id;
  $$
);

notify pgrst, 'reload schema';
