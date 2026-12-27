-- LOOMA initial schema: profiles, moments, reactions, messaging, points ledger, gifts, safety and moderation.
-- All privileged operations live in SECURITY DEFINER functions. Clients never write balances or moderation fields directly.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Configuration (server-owned values; clients can read, never write)
-- ---------------------------------------------------------------------------
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  description text not null default ''
);

insert into public.app_settings (key, value, description) values
  ('welcome_grant', '100', 'Points granted once when a new account finishes onboarding'),
  ('moment_award', '10', 'Points for an approved original moment'),
  ('reaction_award', '2', 'Points to the author for each new genuine reaction from another user'),
  ('daily_earn_cap', '100', 'Maximum points a user can earn per day'),
  ('gift_costs', '{"rose": 10, "sunflower": 25, "bouquet": 50}', 'Virtual gift prices in points'),
  ('upload_daily_limit', '5', 'Maximum moments a user can publish per day'),
  ('request_daily_limit', '10', 'Maximum message requests a user can start per day'),
  ('message_daily_limit', '60', 'Maximum messages a user can send per day'),
  ('moment_ttl_hours', '48', 'Hours a moment stays live'),
  ('banned_terms', '["http://", "https://", "www.", "whatsapp", "telegram", "snapchat", "kik", "onlyfans"]', 'Terms that send content to review or hide it')
on conflict (key) do update set value = excluded.value, description = excluded.description;

-- ---------------------------------------------------------------------------
-- Internal helpers (not reachable through the API)
-- ---------------------------------------------------------------------------
create schema if not exists app_private;
revoke all on schema app_private from public;

create or replace function app_private.setting_int(p_key text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select (value::text)::int from public.app_settings where key = p_key;
$$;

create or replace function app_private.clean_text(p_text text, p_max integer)
returns text
language sql
immutable
as $$
  select left(btrim(regexp_replace(coalesce(p_text, ''), '[[:space:]]+', ' ', 'g')), p_max);
$$;

create or replace function app_private.contains_banned(p_text text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from jsonb_array_elements_text(
      coalesce((select value from public.app_settings where key = 'banned_terms'), '[]'::jsonb)
    ) as banned(term)
    where position(lower(term) in lower(coalesce(p_text, ''))) > 0
  );
$$;

-- The points ledger functions (apply_points, award_earn) are defined after the tables,
-- because they use the public.point_transactions row type.

-- Ledger rows are immutable. The only allowed delete is the internal purge during account deletion,
-- which sets the transaction-local flag app.ledger_purge. Clients cannot set this flag or delete rows.
create or replace function app_private.block_ledger_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' and current_setting('app.ledger_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'LEDGER_IMMUTABLE';
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 40),
  username text not null check (username ~ '^[a-z0-9_]{3,20}$'),
  avatar_path text,
  bio text not null default '' check (char_length(bio) <= 200),
  age_band text not null check (age_band in ('teen', 'adult')),
  discovery_preference text not null default 'undisclosed'
    check (discovery_preference in ('boys', 'girls', 'everyone', 'undisclosed')),
  interests text[] not null default '{}'::text[],
  privacy_settings jsonb not null default '{"message_permission": "requests"}'::jsonb,
  role text not null default 'user' check (role in ('user', 'admin')),
  is_suspended boolean not null default false,
  onboarded_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists profiles_username_lower_idx on public.profiles (lower(username));

create table if not exists public.moments (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (user_id) on delete cascade,
  media_path text not null unique,
  media_type text not null check (media_type in ('image', 'video')),
  caption text not null default '' check (char_length(caption) <= 200),
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  moderation_status text not null default 'approved' check (moderation_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '48 hours')
);

create index if not exists moments_author_idx on public.moments (author_id, created_at desc);
create index if not exists moments_status_idx on public.moments (moderation_status, expires_at);

create table if not exists public.moment_reactions (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid not null references public.moments (id) on delete cascade,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  reaction_type text not null check (reaction_type in ('heart', 'fire', 'wow', 'laugh')),
  created_at timestamptz not null default now(),
  unique (moment_id, user_id)
);

create index if not exists moment_reactions_moment_idx on public.moment_reactions (moment_id);

create table if not exists public.point_accounts (
  user_id uuid primary key references public.profiles (user_id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.point_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  amount integer not null check (amount <> 0),
  kind text not null check (kind in ('welcome_grant', 'moment_award', 'reaction_award', 'gift_sent', 'reversal', 'admin_adjustment')),
  reason text not null,
  related_entity_id text,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists point_transactions_user_idx on public.point_transactions (user_id, created_at desc);

drop trigger if exists point_transactions_immutable on public.point_transactions;
create trigger point_transactions_immutable
before update or delete on public.point_transactions
for each row execute function app_private.block_ledger_change();

create table if not exists public.gifts (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (user_id) on delete cascade,
  recipient_id uuid not null references public.profiles (user_id) on delete cascade,
  gift_type text not null check (gift_type in ('rose', 'sunflower', 'bouquet')),
  points_cost integer not null check (points_cost > 0),
  created_at timestamptz not null default now()
);

create index if not exists gifts_recipient_idx on public.gifts (recipient_id, created_at desc);

create table if not exists public.message_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (user_id) on delete cascade,
  recipient_id uuid not null references public.profiles (user_id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (sender_id <> recipient_id)
);

create unique index if not exists message_requests_pair_idx
  on public.message_requests (least(sender_id, recipient_id), greatest(sender_id, recipient_id));
create index if not exists message_requests_recipient_idx on public.message_requests (recipient_id, status);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.message_requests (id) on delete cascade,
  sender_id uuid not null references public.profiles (user_id) on delete cascade,
  content text not null check (char_length(content) between 1 and 500),
  flagged boolean not null default false,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists messages_request_idx on public.messages (request_id, created_at);

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles (user_id) on delete cascade,
  blocked_id uuid not null references public.profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (user_id) on delete cascade,
  target_type text not null check (target_type in ('moment', 'user', 'message', 'transaction')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 2 and 80),
  details text not null default '' check (char_length(details) <= 500),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  reviewed_by uuid references public.profiles (user_id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists reports_status_idx on public.reports (status, created_at desc);

create table if not exists public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles (user_id) on delete set null,
  target_type text not null,
  target_id uuid,
  action text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles (user_id) on delete set null,
  action text not null,
  target_type text,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Points ledger functions (internal; defined after the tables they use)
-- ---------------------------------------------------------------------------
-- Core ledger write. Only callable from other server-side functions.
create or replace function app_private.apply_points(
  p_user uuid,
  p_amount integer,
  p_kind text,
  p_reason text,
  p_entity text,
  p_idem text
)
returns public.point_transactions
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_tx public.point_transactions;
  v_balance integer;
  v_new_balance integer;
begin
  if p_amount = 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  perform pg_advisory_xact_lock(hashtext('points:' || p_idem));

  select * into v_tx from public.point_transactions where idempotency_key = p_idem;
  if found then
    return v_tx;
  end if;

  insert into public.point_accounts (user_id, balance)
  values (p_user, 0)
  on conflict (user_id) do nothing;

  select balance into v_balance from public.point_accounts where user_id = p_user for update;
  v_new_balance := v_balance + p_amount;
  if v_new_balance < 0 then
    raise exception 'INSUFFICIENT_POINTS';
  end if;

  update public.point_accounts set balance = v_new_balance, updated_at = now() where user_id = p_user;

  insert into public.point_transactions (user_id, amount, kind, reason, related_entity_id, idempotency_key)
  values (p_user, p_amount, p_kind, p_reason, p_entity, p_idem)
  returning * into v_tx;

  return v_tx;
end;
$$;

-- Earning path with a daily cap. Returns null when the cap is already reached.
create or replace function app_private.award_earn(
  p_user uuid,
  p_amount integer,
  p_kind text,
  p_reason text,
  p_entity text,
  p_idem text
)
returns public.point_transactions
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_tx public.point_transactions;
  v_today integer;
  v_cap integer;
  v_grant integer;
begin
  perform pg_advisory_xact_lock(hashtext('points:' || p_idem));
  select * into v_tx from public.point_transactions where idempotency_key = p_idem;
  if found then
    return v_tx;
  end if;

  v_cap := app_private.setting_int('daily_earn_cap');
  select coalesce(sum(amount), 0) into v_today
  from public.point_transactions
  where user_id = p_user
    and amount > 0
    and kind in ('moment_award', 'reaction_award')
    and created_at >= date_trunc('day', now());

  v_grant := least(p_amount, v_cap - v_today);
  if v_grant <= 0 then
    return null;
  end if;

  return app_private.apply_points(p_user, v_grant, p_kind, p_reason, p_entity, p_idem);
end;
$$;

revoke all on all functions in schema app_private from public;

-- ---------------------------------------------------------------------------
-- Public read views (only safe columns leave the server)
-- ---------------------------------------------------------------------------
create or replace view public.profiles_public as
  select user_id, display_name, username, avatar_path, bio, age_band, interests, created_at
  from public.profiles
  where is_suspended = false and onboarded_at is not null;

create or replace view public.moments_feed as
  select
    m.id, m.author_id, m.media_path, m.media_type, m.caption, m.created_at, m.expires_at,
    p.display_name, p.username, p.avatar_path
  from public.moments m
  join public.profiles p on p.user_id = m.author_id
  where m.moderation_status = 'approved'
    and m.visibility = 'public'
    and m.expires_at > now()
    and p.is_suspended = false;

revoke all on public.profiles_public from public;
revoke all on public.moments_feed from public;
grant select on public.profiles_public to authenticated;
grant select on public.moments_feed to authenticated;

-- ---------------------------------------------------------------------------
-- Helper: is the caller an admin?
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles where user_id = auth.uid() and role = 'admin' and is_suspended = false
  );
$$;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.moments enable row level security;
alter table public.moment_reactions enable row level security;
alter table public.point_accounts enable row level security;
alter table public.point_transactions enable row level security;
alter table public.gifts enable row level security;
alter table public.message_requests enable row level security;
alter table public.messages enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.admin_audit_logs enable row level security;

-- Start from a clean slate for policies.
drop policy if exists "settings readable" on public.app_settings;
create policy "settings readable" on public.app_settings for select to authenticated using (true);

-- Profiles: clients may read safe columns, and only privileged RPCs write.
drop policy if exists "profiles own read" on public.profiles;
create policy "profiles own read" on public.profiles for select to authenticated using (user_id = auth.uid());

revoke all on public.profiles from anon, authenticated;
grant select (user_id, display_name, username, avatar_path, bio, age_band, interests, created_at) on public.profiles to authenticated;

-- Moments: direct reads only for own moments. The feed view serves public moments.
drop policy if exists "moments own read" on public.moments;
create policy "moments own read" on public.moments for select to authenticated using (author_id = auth.uid());
revoke all on public.moments from anon, authenticated;
grant select on public.moments to authenticated;

drop policy if exists "reactions readable" on public.moment_reactions;
create policy "reactions readable" on public.moment_reactions for select to authenticated using (true);
revoke insert, update, delete on public.moment_reactions from anon, authenticated;
grant select on public.moment_reactions to authenticated;

drop policy if exists "point account own" on public.point_accounts;
create policy "point account own" on public.point_accounts for select to authenticated using (user_id = auth.uid());
revoke all on public.point_accounts from anon, authenticated;
grant select on public.point_accounts to authenticated;

drop policy if exists "transactions own" on public.point_transactions;
create policy "transactions own" on public.point_transactions for select to authenticated using (user_id = auth.uid());
revoke all on public.point_transactions from anon, authenticated;
grant select on public.point_transactions to authenticated;

drop policy if exists "gifts party read" on public.gifts;
create policy "gifts party read" on public.gifts for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid());
revoke all on public.gifts from anon, authenticated;
grant select on public.gifts to authenticated;

drop policy if exists "requests party read" on public.message_requests;
create policy "requests party read" on public.message_requests for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid());
revoke all on public.message_requests from anon, authenticated;
grant select on public.message_requests to authenticated;

drop policy if exists "messages party read" on public.messages;
create policy "messages party read" on public.messages for select to authenticated
  using (
    hidden = false
    and exists (
      select 1 from public.message_requests r
      where r.id = messages.request_id
        and (r.sender_id = auth.uid() or r.recipient_id = auth.uid())
    )
  );
revoke all on public.messages from anon, authenticated;
grant select on public.messages to authenticated;

drop policy if exists "blocks own read" on public.blocks;
create policy "blocks own read" on public.blocks for select to authenticated using (blocker_id = auth.uid());
revoke all on public.blocks from anon, authenticated;
grant select on public.blocks to authenticated;

drop policy if exists "reports own read" on public.reports;
create policy "reports own read" on public.reports for select to authenticated using (reporter_id = auth.uid());
revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;

drop policy if exists "moderation admin read" on public.moderation_actions;
create policy "moderation admin read" on public.moderation_actions for select to authenticated using (public.is_admin());
revoke all on public.moderation_actions from anon, authenticated;
grant select on public.moderation_actions to authenticated;

drop policy if exists "audit admin read" on public.admin_audit_logs;
create policy "audit admin read" on public.admin_audit_logs for select to authenticated using (public.is_admin());
revoke all on public.admin_audit_logs from anon, authenticated;
grant select on public.admin_audit_logs to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: private bucket, users write only inside their own folder
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "looma media read" on storage.objects;
create policy "looma media read" on storage.objects for select to authenticated
  using (bucket_id = 'media');

drop policy if exists "looma media insert" on storage.objects;
create policy "looma media insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "looma media delete" on storage.objects;
create policy "looma media delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Client RPCs
-- ---------------------------------------------------------------------------
create or replace function public.get_my_profile()
returns setof public.profiles
language sql
stable
security definer
set search_path = public
as $$
  select * from public.profiles where user_id = auth.uid();
$$;

create or replace function public.complete_onboarding(
  p_display_name text,
  p_username text,
  p_age_band text,
  p_discovery_preference text,
  p_interests text[]
)
returns public.profiles
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := app_private.clean_text(p_display_name, 40);
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_interests text[];
  v_profile public.profiles;
begin
  if v_uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  if char_length(v_name) < 2 then raise exception 'NAME_TOO_SHORT'; end if;
  if v_username !~ '^[a-z0-9_]{3,20}$' then raise exception 'USERNAME_INVALID'; end if;
  if p_age_band not in ('teen', 'adult') then raise exception 'AGE_BAND_INVALID'; end if;
  if coalesce(p_discovery_preference, 'undisclosed') not in ('boys', 'girls', 'everyone', 'undisclosed') then
    raise exception 'DISCOVERY_PREFERENCE_INVALID';
  end if;

  select coalesce(array_agg(distinct left(lower(btrim(x)), 24)), '{}')
    into v_interests
  from unnest(coalesce(p_interests, '{}'::text[])) as t(x)
  where btrim(x) <> '';

  if cardinality(v_interests) > 10 then raise exception 'TOO_MANY_INTERESTS'; end if;

  if exists (select 1 from public.profiles where lower(username) = v_username and user_id <> v_uid) then
    raise exception 'USERNAME_TAKEN';
  end if;

  insert into public.profiles (user_id, display_name, username, age_band, discovery_preference, interests, onboarded_at)
  values (v_uid, v_name, v_username, p_age_band, coalesce(p_discovery_preference, 'undisclosed'), v_interests, now())
  on conflict (user_id) do update set
    display_name = excluded.display_name,
    username = excluded.username,
    age_band = excluded.age_band,
    discovery_preference = excluded.discovery_preference,
    interests = excluded.interests,
    onboarded_at = coalesce(public.profiles.onboarded_at, now())
  returning * into v_profile;

  perform app_private.apply_points(
    v_uid,
    app_private.setting_int('welcome_grant'),
    'welcome_grant',
    'Welcome to LOOMA',
    null,
    'welcome:' || v_uid::text
  );

  return v_profile;
exception
  when unique_violation then
    raise exception 'USERNAME_TAKEN';
end;
$$;

create or replace function public.update_my_profile(
  p_display_name text,
  p_bio text,
  p_interests text[],
  p_privacy_settings jsonb,
  p_discovery_preference text,
  p_avatar_path text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_name text := app_private.clean_text(p_display_name, 40);
  v_bio text := app_private.clean_text(p_bio, 200);
  v_interests text[];
  v_permission text := coalesce(p_privacy_settings ->> 'message_permission', 'requests');
begin
  if v_uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  if char_length(v_name) < 2 then raise exception 'NAME_TOO_SHORT'; end if;
  if v_permission not in ('everyone', 'requests', 'nobody') then raise exception 'PRIVACY_INVALID'; end if;
  if coalesce(p_discovery_preference, 'undisclosed') not in ('boys', 'girls', 'everyone', 'undisclosed') then
    raise exception 'DISCOVERY_PREFERENCE_INVALID';
  end if;
  if p_avatar_path is not null and split_part(p_avatar_path, '/', 1) <> v_uid::text then
    raise exception 'AVATAR_PATH_INVALID';
  end if;

  select coalesce(array_agg(distinct left(lower(btrim(x)), 24)), '{}')
    into v_interests
  from unnest(coalesce(p_interests, '{}'::text[])) as t(x)
  where btrim(x) <> '';
  if cardinality(v_interests) > 10 then raise exception 'TOO_MANY_INTERESTS'; end if;

  update public.profiles set
    display_name = v_name,
    bio = v_bio,
    interests = v_interests,
    privacy_settings = jsonb_build_object('message_permission', v_permission),
    discovery_preference = coalesce(p_discovery_preference, discovery_preference),
    avatar_path = coalesce(p_avatar_path, avatar_path)
  where user_id = v_uid
  returning * into v_profile;

  if not found then raise exception 'PROFILE_NOT_FOUND'; end if;
  return v_profile;
end;
$$;

create or replace function public.publish_moment(
  p_media_path text,
  p_media_type text,
  p_caption text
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
begin
  select * into v_profile from public.profiles where user_id = v_uid;
  if not found or v_profile.onboarded_at is null then raise exception 'ONBOARDING_REQUIRED'; end if;
  if v_profile.is_suspended then raise exception 'ACCOUNT_SUSPENDED'; end if;

  if p_media_type not in ('image', 'video') then raise exception 'MEDIA_TYPE_INVALID'; end if;
  if p_media_path is null or split_part(p_media_path, '/', 1) <> v_uid::text then
    raise exception 'MEDIA_PATH_INVALID';
  end if;

  select count(*) into v_uploaded from public.moments
  where author_id = v_uid and created_at >= now() - interval '24 hours';
  if v_uploaded >= app_private.setting_int('upload_daily_limit') then
    raise exception 'UPLOAD_LIMIT_REACHED';
  end if;

  v_status := case when app_private.contains_banned(v_caption) then 'pending' else 'approved' end;

  insert into public.moments (author_id, media_path, media_type, caption, moderation_status, expires_at)
  values (v_uid, p_media_path, p_media_type, v_caption, v_status,
          now() + make_interval(hours => app_private.setting_int('moment_ttl_hours')))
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
    'points_awarded', coalesce(v_award.amount, 0)
  );
end;
$$;

create or replace function public.react_to_moment(p_moment_id uuid, p_reaction text)
returns jsonb
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_moment public.moments;
  v_existing text;
  v_award public.point_transactions;
  v_counts jsonb;
begin
  if v_uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  if p_reaction not in ('heart', 'fire', 'wow', 'laugh') then raise exception 'REACTION_INVALID'; end if;

  select * into v_moment from public.moments
  where id = p_moment_id and moderation_status = 'approved' and expires_at > now();
  if not found then raise exception 'MOMENT_NOT_AVAILABLE'; end if;

  select reaction_type into v_existing from public.moment_reactions
  where moment_id = p_moment_id and user_id = v_uid;

  if v_existing is null then
    insert into public.moment_reactions (moment_id, user_id, reaction_type)
    values (p_moment_id, v_uid, p_reaction);
    if v_moment.author_id <> v_uid then
      v_award := app_private.award_earn(
        v_moment.author_id, app_private.setting_int('reaction_award'), 'reaction_award',
        'New reaction on your moment', p_moment_id::text,
        'reaction_award:' || p_moment_id::text || ':' || v_uid::text
      );
    end if;
  else
    update public.moment_reactions set reaction_type = p_reaction
    where moment_id = p_moment_id and user_id = v_uid;
  end if;

  select coalesce(jsonb_object_agg(reaction_type, total), '{}'::jsonb) into v_counts
  from (
    select reaction_type, count(*)::int as total
    from public.moment_reactions where moment_id = p_moment_id group by reaction_type
  ) s;

  return jsonb_build_object('counts', v_counts, 'my_reaction', p_reaction);
end;
$$;

create or replace function public.send_gift(p_recipient uuid, p_gift_type text)
returns jsonb
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles;
  v_other public.profiles;
  v_cost integer;
  v_gift public.gifts;
begin
  if v_uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  select * into v_me from public.profiles where user_id = v_uid;
  if not found or v_me.onboarded_at is null then raise exception 'ONBOARDING_REQUIRED'; end if;
  if v_me.is_suspended then raise exception 'ACCOUNT_SUSPENDED'; end if;
  if p_recipient = v_uid then raise exception 'CANNOT_GIFT_SELF'; end if;

  select * into v_other from public.profiles where user_id = p_recipient and is_suspended = false;
  if not found then raise exception 'RECIPIENT_NOT_FOUND'; end if;
  if v_other.age_band <> v_me.age_band then raise exception 'AGE_GROUP_MISMATCH'; end if;
  if exists (
    select 1 from public.blocks
    where (blocker_id = v_uid and blocked_id = p_recipient)
       or (blocker_id = p_recipient and blocked_id = v_uid)
  ) then raise exception 'USER_BLOCKED'; end if;

  v_cost := coalesce((select (value ->> p_gift_type)::int from public.app_settings where key = 'gift_costs'), null);
  if v_cost is null or p_gift_type not in ('rose', 'sunflower', 'bouquet') then raise exception 'GIFT_INVALID'; end if;

  insert into public.gifts (sender_id, recipient_id, gift_type, points_cost)
  values (v_uid, p_recipient, p_gift_type, v_cost)
  returning * into v_gift;

  perform app_private.apply_points(
    v_uid, -v_cost, 'gift_sent', 'Sent a ' || p_gift_type, v_gift.id::text, 'gift:' || v_gift.id::text
  );

  return jsonb_build_object('gift_id', v_gift.id, 'points_spent', v_cost);
end;
$$;

create or replace function public.block_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  if p_user = auth.uid() then raise exception 'CANNOT_BLOCK_SELF'; end if;
  insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), p_user)
  on conflict (blocker_id, blocked_id) do nothing;
end;
$$;

create or replace function public.unblock_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  delete from public.blocks where blocker_id = auth.uid() and blocked_id = p_user;
end;
$$;

create or replace function public.report_content(
  p_target_type text,
  p_target_id uuid,
  p_reason text,
  p_details text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_reason text := left(btrim(coalesce(p_reason, '')), 80);
  v_details text := left(btrim(coalesce(p_details, '')), 500);
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  if p_target_type not in ('moment', 'user', 'message', 'transaction') then raise exception 'TARGET_INVALID'; end if;
  if char_length(v_reason) < 2 then raise exception 'REASON_REQUIRED'; end if;

  if p_target_type = 'moment' and not exists (select 1 from public.moments where id = p_target_id) then
    raise exception 'TARGET_NOT_FOUND'; end if;
  if p_target_type = 'user' and not exists (select 1 from public.profiles where user_id = p_target_id) then
    raise exception 'TARGET_NOT_FOUND'; end if;
  if p_target_type = 'message' and not exists (
    select 1 from public.messages m join public.message_requests r on r.id = m.request_id
    where m.id = p_target_id and (r.sender_id = auth.uid() or r.recipient_id = auth.uid())
  ) then raise exception 'TARGET_NOT_FOUND'; end if;
  if p_target_type = 'transaction' and not exists (
    select 1 from public.point_transactions where id = p_target_id and user_id = auth.uid()
  ) then raise exception 'TARGET_NOT_FOUND'; end if;

  insert into public.reports (reporter_id, target_type, target_id, reason, details)
  values (auth.uid(), p_target_type, p_target_id, v_reason, v_details)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.send_message_request(p_recipient uuid, p_content text)
returns jsonb
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles;
  v_other public.profiles;
  v_content text := app_private.clean_text(p_content, 500);
  v_permission text;
  v_status text;
  v_request public.message_requests;
  v_sent integer;
  v_flagged boolean;
  v_request_id uuid;
begin
  select * into v_me from public.profiles where user_id = v_uid;
  if not found or v_me.onboarded_at is null then raise exception 'ONBOARDING_REQUIRED'; end if;
  if v_me.is_suspended then raise exception 'ACCOUNT_SUSPENDED'; end if;
  if p_recipient = v_uid then raise exception 'CANNOT_MESSAGE_SELF'; end if;
  if char_length(v_content) < 1 then raise exception 'MESSAGE_EMPTY'; end if;

  select * into v_other from public.profiles where user_id = p_recipient and is_suspended = false;
  if not found then raise exception 'RECIPIENT_NOT_FOUND'; end if;
  if v_other.age_band <> v_me.age_band then raise exception 'AGE_GROUP_MISMATCH'; end if;
  if exists (
    select 1 from public.blocks
    where (blocker_id = v_uid and blocked_id = p_recipient)
       or (blocker_id = p_recipient and blocked_id = v_uid)
  ) then raise exception 'USER_BLOCKED'; end if;

  v_permission := coalesce(v_other.privacy_settings ->> 'message_permission', 'requests');
  if v_permission = 'nobody' then raise exception 'RECIPIENT_NOT_ACCEPTING'; end if;

  select * into v_request from public.message_requests
  where (sender_id = v_uid and recipient_id = p_recipient)
     or (sender_id = p_recipient and recipient_id = v_uid);

  if found then
    if v_request.status = 'declined' then raise exception 'REQUEST_DECLINED'; end if;
    if v_request.status = 'pending' and v_request.sender_id = v_uid then raise exception 'REQUEST_PENDING'; end if;
    if v_request.status = 'pending' and v_request.recipient_id = v_uid then
      -- They asked first; reply by accepting and sending.
      update public.message_requests set status = 'accepted', responded_at = now() where id = v_request.id;
    end if;
    v_request_id := v_request.id;
  else
    select count(*) into v_sent from public.message_requests
    where sender_id = v_uid and created_at >= now() - interval '24 hours';
    if v_sent >= app_private.setting_int('request_daily_limit') then raise exception 'RATE_LIMITED'; end if;

    v_status := case when v_permission = 'everyone' then 'accepted' else 'pending' end;
    insert into public.message_requests (sender_id, recipient_id, status, responded_at)
    values (v_uid, p_recipient, v_status, case when v_status = 'accepted' then now() else null end)
    returning * into v_request;
    v_request_id := v_request.id;
  end if;

  v_flagged := app_private.contains_banned(v_content);
  insert into public.messages (request_id, sender_id, content, flagged, hidden)
  values (v_request_id, v_uid, v_content, v_flagged, v_flagged);

  select status into v_status from public.message_requests where id = v_request_id;
  return jsonb_build_object('request_id', v_request_id, 'status', v_status, 'flagged', v_flagged);
end;
$$;

create or replace function public.respond_to_request(p_request_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.message_requests;
begin
  select * into v_request from public.message_requests where id = p_request_id for update;
  if not found then raise exception 'REQUEST_NOT_FOUND'; end if;
  if v_request.recipient_id <> auth.uid() then raise exception 'NOT_ALLOWED'; end if;
  if v_request.status <> 'pending' then raise exception 'REQUEST_ALREADY_HANDLED'; end if;
  update public.message_requests
  set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
  where id = p_request_id;
end;
$$;

create or replace function public.send_message(p_request_id uuid, p_content text)
returns jsonb
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_request public.message_requests;
  v_content text := app_private.clean_text(p_content, 500);
  v_other uuid;
  v_other_profile public.profiles;
  v_me public.profiles;
  v_sent integer;
  v_flagged boolean;
  v_message public.messages;
begin
  select * into v_me from public.profiles where user_id = v_uid;
  if not found or v_me.onboarded_at is null then raise exception 'ONBOARDING_REQUIRED'; end if;
  if v_me.is_suspended then raise exception 'ACCOUNT_SUSPENDED'; end if;
  if char_length(v_content) < 1 then raise exception 'MESSAGE_EMPTY'; end if;

  select * into v_request from public.message_requests where id = p_request_id;
  if not found then raise exception 'REQUEST_NOT_FOUND'; end if;
  if v_request.sender_id <> v_uid and v_request.recipient_id <> v_uid then raise exception 'NOT_ALLOWED'; end if;
  if v_request.status = 'declined' then raise exception 'REQUEST_DECLINED'; end if;
  if v_request.status = 'pending' then raise exception 'ACCEPT_REQUIRED'; end if;

  v_other := case when v_request.sender_id = v_uid then v_request.recipient_id else v_request.sender_id end;
  select * into v_other_profile from public.profiles where user_id = v_other;
  if not found or v_other_profile.is_suspended then raise exception 'USER_UNAVAILABLE'; end if;
  if v_other_profile.age_band <> v_me.age_band then raise exception 'AGE_GROUP_MISMATCH'; end if;
  if exists (
    select 1 from public.blocks
    where (blocker_id = v_uid and blocked_id = v_other)
       or (blocker_id = v_other and blocked_id = v_uid)
  ) then raise exception 'USER_BLOCKED'; end if;

  select count(*) into v_sent from public.messages
  where sender_id = v_uid and created_at >= now() - interval '24 hours';
  if v_sent >= app_private.setting_int('message_daily_limit') then raise exception 'RATE_LIMITED'; end if;

  v_flagged := app_private.contains_banned(v_content);
  insert into public.messages (request_id, sender_id, content, flagged, hidden)
  values (p_request_id, v_uid, v_content, v_flagged, v_flagged)
  returning * into v_message;

  return jsonb_build_object('id', v_message.id, 'flagged', v_flagged);
end;
$$;

create or replace function public.discover_profiles(p_limit integer default 30)
returns table (
  user_id uuid,
  display_name text,
  username text,
  avatar_path text,
  bio text,
  age_band text,
  interests text[],
  shared_interests integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me public.profiles;
begin
  select pr.* into v_me from public.profiles pr where pr.user_id = auth.uid();
  if not found or v_me.onboarded_at is null then return; end if;

  return query
  select p.user_id, p.display_name, p.username, p.avatar_path, p.bio, p.age_band, p.interests,
         cardinality(array(select unnest(p.interests) intersect select unnest(v_me.interests))) as shared
  from public.profiles p
  where p.user_id <> v_me.user_id
    and p.age_band = v_me.age_band
    and p.is_suspended = false
    and p.onboarded_at is not null
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = v_me.user_id and b.blocked_id = p.user_id)
         or (b.blocker_id = p.user_id and b.blocked_id = v_me.user_id)
    )
  order by shared desc, p.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 50);
end;
$$;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  -- Allow the ledger trigger to purge this user's rows as part of the deletion.
  -- Media files are removed by the app through the Storage API before this call,
  -- because Supabase blocks direct deletes from storage tables.
  perform set_config('app.ledger_purge', 'on', true);
  delete from auth.users where id = v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin / moderation RPCs
-- ---------------------------------------------------------------------------
create or replace function app_private.reverse_moment_award(p_moment public.moments)
returns void
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_award public.point_transactions;
  v_balance integer;
  v_reverse integer;
begin
  select * into v_award from public.point_transactions
  where idempotency_key = 'moment_award:' || p_moment.id::text;
  if not found then return; end if;
  if exists (select 1 from public.point_transactions where idempotency_key = 'moment_reversal:' || p_moment.id::text) then
    return;
  end if;
  select balance into v_balance from public.point_accounts where user_id = p_moment.author_id;
  v_reverse := -least(coalesce(v_balance, 0), v_award.amount);
  if v_reverse = 0 then return; end if;
  perform app_private.apply_points(
    p_moment.author_id, v_reverse, 'reversal', 'Moment removed by moderation',
    p_moment.id::text, 'moment_reversal:' || p_moment.id::text
  );
end;
$$;

create or replace function public.admin_list_reports()
returns table (
  id uuid,
  target_type text,
  target_id uuid,
  reason text,
  details text,
  created_at timestamptz,
  reporter_username text,
  target_preview text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
  select r.id, r.target_type, r.target_id, r.reason, r.details, r.created_at,
         p.username,
         case r.target_type
           when 'moment' then (select left(m.caption, 80) from public.moments m where m.id = r.target_id)
           when 'user' then (select u.username from public.profiles u where u.user_id = r.target_id)
           when 'message' then (select left(ms.content, 80) from public.messages ms where ms.id = r.target_id)
           when 'transaction' then (select tx.reason from public.point_transactions tx where tx.id = r.target_id)
           else null
         end
  from public.reports r
  left join public.profiles p on p.user_id = r.reporter_id
  where r.status = 'open'
  order by r.created_at desc
  limit 100;
end;
$$;

create or replace function public.admin_resolve_report(
  p_report_id uuid,
  p_action text,
  p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_admin uuid := auth.uid();
  v_report public.reports;
  v_moment public.moments;
  v_target_user uuid;
  v_note text := left(btrim(coalesce(p_note, '')), 500);
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  select * into v_report from public.reports where id = p_report_id for update;
  if not found then raise exception 'REPORT_NOT_FOUND'; end if;
  if p_action not in ('dismiss', 'remove_content', 'suspend_user', 'restore_content') then
    raise exception 'ACTION_INVALID';
  end if;

  if p_action = 'dismiss' then
    update public.reports set status = 'dismissed', reviewed_by = v_admin, reviewed_at = now() where id = p_report_id;
  elsif p_action = 'remove_content' then
    if v_report.target_type = 'moment' then
      select * into v_moment from public.moments where id = v_report.target_id for update;
      if found then
        update public.moments set moderation_status = 'rejected' where id = v_moment.id;
        perform app_private.reverse_moment_award(v_moment);
        insert into public.moderation_actions (admin_id, target_type, target_id, action, note)
        values (v_admin, 'moment', v_moment.id, 'remove_content', v_note);
      end if;
    elsif v_report.target_type = 'message' then
      update public.messages set hidden = true where id = v_report.target_id;
      insert into public.moderation_actions (admin_id, target_type, target_id, action, note)
      values (v_admin, 'message', v_report.target_id, 'remove_content', v_note);
    end if;
    update public.reports set status = 'resolved', reviewed_by = v_admin, reviewed_at = now() where id = p_report_id;
  elsif p_action = 'restore_content' then
    if v_report.target_type = 'moment' then
      update public.moments set moderation_status = 'approved' where id = v_report.target_id;
    elsif v_report.target_type = 'message' then
      update public.messages set hidden = false where id = v_report.target_id;
    end if;
    update public.reports set status = 'resolved', reviewed_by = v_admin, reviewed_at = now() where id = p_report_id;
    insert into public.moderation_actions (admin_id, target_type, target_id, action, note)
    values (v_admin, v_report.target_type, v_report.target_id, 'restore_content', v_note);
  elsif p_action = 'suspend_user' then
    if v_report.target_type = 'user' then
      v_target_user := v_report.target_id;
    elsif v_report.target_type = 'moment' then
      select author_id into v_target_user from public.moments where id = v_report.target_id;
    elsif v_report.target_type = 'message' then
      select sender_id into v_target_user from public.messages where id = v_report.target_id;
    end if;
    if v_target_user is not null then
      update public.profiles set is_suspended = true where user_id = v_target_user and role <> 'admin';
      insert into public.moderation_actions (admin_id, target_type, target_id, action, note)
      values (v_admin, 'user', v_target_user, 'suspend_user', v_note);
    end if;
    update public.reports set status = 'resolved', reviewed_by = v_admin, reviewed_at = now() where id = p_report_id;
  end if;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
  values (v_admin, 'resolve_report:' || p_action, v_report.target_type, v_report.target_id,
          jsonb_build_object('report_id', p_report_id, 'note', v_note));
end;
$$;

create or replace function public.admin_set_moment_status(
  p_moment_id uuid,
  p_status text,
  p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_admin uuid := auth.uid();
  v_moment public.moments;
  v_note text := left(btrim(coalesce(p_note, '')), 500);
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_status not in ('pending', 'approved', 'rejected') then raise exception 'STATUS_INVALID'; end if;
  select * into v_moment from public.moments where id = p_moment_id for update;
  if not found then raise exception 'MOMENT_NOT_FOUND'; end if;
  update public.moments set moderation_status = p_status where id = p_moment_id;

  if p_status = 'approved' then
    perform app_private.award_earn(
      v_moment.author_id, app_private.setting_int('moment_award'), 'moment_award',
      'Approved moment shared', v_moment.id::text, 'moment_award:' || v_moment.id::text
    );
  elsif p_status = 'rejected' then
    perform app_private.reverse_moment_award(v_moment);
  end if;

  insert into public.moderation_actions (admin_id, target_type, target_id, action, note)
  values (v_admin, 'moment', p_moment_id, 'set_status:' || p_status, v_note);
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
  values (v_admin, 'set_moment_status', 'moment', p_moment_id, jsonb_build_object('status', p_status, 'note', v_note));
end;
$$;

create or replace function public.admin_list_pending_moments()
returns table (
  id uuid,
  author_id uuid,
  author_username text,
  media_path text,
  caption text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
  select m.id, m.author_id, p.username, m.media_path, m.caption, m.created_at
  from public.moments m
  join public.profiles p on p.user_id = m.author_id
  where m.moderation_status = 'pending'
  order by m.created_at desc
  limit 100;
end;
$$;

create or replace function public.admin_suspend_user(
  p_user_id uuid,
  p_suspended boolean,
  p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin uuid := auth.uid();
  v_note text := left(btrim(coalesce(p_note, '')), 500);
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_user_id = v_admin then raise exception 'CANNOT_SUSPEND_SELF'; end if;
  update public.profiles set is_suspended = p_suspended where user_id = p_user_id and role <> 'admin';
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  insert into public.moderation_actions (admin_id, target_type, target_id, action, note)
  values (v_admin, 'user', p_user_id, case when p_suspended then 'suspend_user' else 'restore_user' end, v_note);
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
  values (v_admin, 'suspend_user', 'user', p_user_id,
          jsonb_build_object('suspended', p_suspended, 'note', v_note));
end;
$$;

-- ---------------------------------------------------------------------------
-- Function grants: only the intended RPCs are callable by signed-in users
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;

grant execute on function public.get_my_profile() to authenticated;
grant execute on function public.complete_onboarding(text, text, text, text, text[]) to authenticated;
grant execute on function public.update_my_profile(text, text, text[], jsonb, text, text) to authenticated;
grant execute on function public.publish_moment(text, text, text) to authenticated;
grant execute on function public.react_to_moment(uuid, text) to authenticated;
grant execute on function public.send_gift(uuid, text) to authenticated;
grant execute on function public.block_user(uuid) to authenticated;
grant execute on function public.unblock_user(uuid) to authenticated;
grant execute on function public.report_content(text, uuid, text, text) to authenticated;
grant execute on function public.send_message_request(uuid, text) to authenticated;
grant execute on function public.respond_to_request(uuid, boolean) to authenticated;
grant execute on function public.send_message(uuid, text) to authenticated;
grant execute on function public.discover_profiles(integer) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.admin_list_reports() to authenticated;
grant execute on function public.admin_resolve_report(uuid, text, text) to authenticated;
grant execute on function public.admin_set_moment_status(uuid, text, text) to authenticated;
grant execute on function public.admin_suspend_user(uuid, boolean, text) to authenticated;
grant execute on function public.admin_list_pending_moments() to authenticated;

revoke all on all functions in schema app_private from public, anon, authenticated;
