-- LOOMA: short videos (max 10 seconds), 72-hour video lifetime, in-app notifications,
-- and automatic cleanup of expired media to save free-plan storage space.
--
-- Run this whole file in the Supabase SQL Editor (it is safe to run again).
-- Media files are removed through the Storage API by the app, because SQL must never
-- delete rows from storage.objects (that leaves orphaned files in the bucket).

-- ---------------------------------------------------------------------------
-- 1) Server settings
-- ---------------------------------------------------------------------------
insert into public.app_settings (key, value, description) values
  ('video_ttl_hours', '72', 'Hours a video moment stays live before it is deleted'),
  ('video_max_duration_seconds', '10', 'Maximum length of a video moment in seconds')
on conflict (key) do update set value = excluded.value, description = excluded.description;

-- Web uploads can be compressed to WebM by the browser, so allow it in the bucket.
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm']
where id = 'media';

-- ---------------------------------------------------------------------------
-- 2) Notifications (one row per user; users can only read their own)
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  kind text not null check (kind in ('video_expiring', 'video_removed', 'system')),
  title text not null,
  body text not null default '',
  moment_id uuid references public.moments (id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create unique index if not exists notifications_moment_kind_idx on public.notifications (moment_id, kind)
  where moment_id is not null;

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;

drop policy if exists "notifications own read" on public.notifications;
create policy "notifications own read" on public.notifications for select to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 3) Publish a moment with video length check and video lifetime
-- ---------------------------------------------------------------------------
drop function if exists public.publish_moment(text, text, text);

create or replace function public.publish_moment(
  p_media_path text,
  p_media_type text,
  p_caption text,
  p_duration_seconds double precision default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_caption text := app_private.clean_text(p_caption, 200);
  v_status text;
  v_moment public.moments;
  v_uploaded integer;
  v_award public.point_transactions;
  v_max_seconds integer := app_private.setting_int('video_max_duration_seconds');
  v_ttl_hours integer;
begin
  select * into v_profile from public.profiles where user_id = v_uid;
  if not found or v_profile.onboarded_at is null then raise exception 'ONBOARDING_REQUIRED'; end if;
  if v_profile.is_suspended then raise exception 'ACCOUNT_SUSPENDED'; end if;

  if p_media_type not in ('image', 'video') then raise exception 'MEDIA_TYPE_INVALID'; end if;
  if p_media_path is null or split_part(p_media_path, '/', 1) <> v_uid::text then
    raise exception 'MEDIA_PATH_INVALID';
  end if;

  if p_media_type = 'video' then
    if p_duration_seconds is null or p_duration_seconds <= 0 then
      raise exception 'VIDEO_DURATION_REQUIRED';
    end if;
    if p_duration_seconds > v_max_seconds then
      raise exception 'VIDEO_TOO_LONG';
    end if;
  end if;

  select count(*) into v_uploaded from public.moments
  where author_id = v_uid and created_at >= now() - interval '24 hours';
  if v_uploaded >= app_private.setting_int('upload_daily_limit') then
    raise exception 'UPLOAD_LIMIT_REACHED';
  end if;

  v_status := case when app_private.contains_banned(v_caption) then 'pending' else 'approved' end;
  v_ttl_hours := case
    when p_media_type = 'video' then app_private.setting_int('video_ttl_hours')
    else app_private.setting_int('moment_ttl_hours')
  end;

  insert into public.moments (author_id, media_path, media_type, caption, moderation_status, expires_at)
  values (v_uid, p_media_path, p_media_type, v_caption, v_status, now() + make_interval(hours => v_ttl_hours))
  returning * into v_moment;

  if v_status = 'approved' then
    v_award := app_private.award_earn(
      v_uid, app_private.setting_int('moment_award'), 'moment_award',
      'Approved moment shared', v_moment.id::text, 'moment_award:' || v_moment.id::text
    );
  end if;

  return jsonb_build_object(
    'id', v_moment.id,
    'moderation_status', v_moment.moderation_status,
    'points_awarded', coalesce(v_award.amount, 0),
    'ttl_hours', v_ttl_hours,
    'expires_at', v_moment.expires_at
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4) Notification RPCs
-- ---------------------------------------------------------------------------
create or replace function public.list_my_notifications(p_limit integer default 50)
returns table (
  id uuid,
  kind text,
  title text,
  body text,
  moment_id uuid,
  read_at timestamptz,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select n.id, n.kind, n.title, n.body, n.moment_id, n.read_at, n.created_at
  from public.notifications n
  where n.user_id = auth.uid()
  order by n.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

create or replace function public.unread_notification_count()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int from public.notifications
  where user_id = auth.uid() and read_at is null;
$$;

create or replace function public.mark_notifications_read(p_notification_id uuid default null)
returns void
language sql
security definer
set search_path = public
as $$
  update public.notifications
  set read_at = now()
  where user_id = auth.uid()
    and read_at is null
    and (p_notification_id is null or id = p_notification_id);
$$;

-- Give the author a heads-up when an approved video is within 12 hours of deletion.
-- Safe to call many times: each video gets one reminder only.
create or replace function public.queue_video_expiry_reminders()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer := 0;
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;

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
    );

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5) Expired media cleanup (two steps so files are removed through the Storage API)
-- ---------------------------------------------------------------------------
create or replace function public.list_expired_media(p_limit integer default 50)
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
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

-- Only removes expired moments. Adds the "video removed" notification before deleting.
create or replace function public.finalize_expired_moments(p_moment_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ids uuid[];
  v_count integer := 0;
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;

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

-- Lets the Storage API delete files that belong to expired moments (any signed-in user
-- can help clean up; only files whose moment already expired can be removed this way).
create or replace function public.is_expired_media(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.moments m
    where m.media_path = p_name and m.expires_at <= now()
  );
$$;

drop policy if exists "looma expired media delete" on storage.objects;
create policy "looma expired media delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.is_expired_media(name));

-- ---------------------------------------------------------------------------
-- 6) Grants: only the intended RPCs are callable by signed-in users
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;

grant execute on function public.publish_moment(text, text, text, double precision) to authenticated;
grant execute on function public.list_my_notifications(integer) to authenticated;
grant execute on function public.unread_notification_count() to authenticated;
grant execute on function public.mark_notifications_read(uuid) to authenticated;
grant execute on function public.queue_video_expiry_reminders() to authenticated;
grant execute on function public.list_expired_media(integer) to authenticated;
grant execute on function public.finalize_expired_moments(uuid[]) to authenticated;
grant execute on function public.is_expired_media(text) to authenticated;

notify pgrst, 'reload schema';
