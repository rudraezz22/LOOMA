-- LOOMA: comments on moments.
--
-- Run this whole file in the Supabase SQL Editor (safe to run again).
-- Comments live on approved, public, live moments. Signed-in users write and delete
-- their own comments through RPCs only. Comments are removed with their moment.

create table if not exists public.moment_comments (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid not null references public.moments (id) on delete cascade,
  author_id uuid not null references public.profiles (user_id) on delete cascade,
  content text not null check (char_length(content) between 1 and 300),
  created_at timestamptz not null default now()
);

create index if not exists moment_comments_moment_idx on public.moment_comments (moment_id, created_at asc);
create index if not exists moment_comments_author_idx on public.moment_comments (author_id, created_at desc);

alter table public.moment_comments enable row level security;
revoke all on public.moment_comments from public, anon, authenticated;

-- Comment counts for the feed (only live, public, approved moments).
create or replace view public.moment_comment_counts as
  select c.moment_id, count(*)::int as total
  from public.moment_comments c
  join public.moments m on m.id = c.moment_id
  where m.moderation_status = 'approved'
    and m.visibility = 'public'
    and m.expires_at > now()
  group by c.moment_id;

revoke all on public.moment_comment_counts from public, anon;
grant select on public.moment_comment_counts to authenticated;

-- List comments on a moment with the author's public name.
create or replace function public.list_moment_comments(p_moment_id uuid, p_limit integer default 50)
returns table (
  id uuid,
  moment_id uuid,
  author_id uuid,
  content text,
  created_at timestamptz,
  display_name text,
  username text,
  avatar_path text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;

  return query
  select c.id, c.moment_id, c.author_id, c.content, c.created_at,
         p.display_name, p.username, p.avatar_path
  from public.moment_comments c
  join public.profiles p on p.user_id = c.author_id
  join public.moments m on m.id = c.moment_id
  where c.moment_id = p_moment_id
    and m.moderation_status = 'approved'
    and m.visibility = 'public'
    and m.expires_at > now()
    and p.is_suspended = false
  order by c.created_at asc
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
end;
$$;

-- Add a comment. Links and contact details are not allowed (same banned terms as messages).
create or replace function public.add_moment_comment(p_moment_id uuid, p_content text)
returns jsonb
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_content text := app_private.clean_text(p_content, 300);
  v_sent integer;
  v_comment public.moment_comments;
  v_author public.profiles;
begin
  if v_uid is null then raise exception 'NOT_SIGNED_IN'; end if;

  select * into v_profile from public.profiles where user_id = v_uid;
  if not found or v_profile.onboarded_at is null then raise exception 'ONBOARDING_REQUIRED'; end if;
  if v_profile.is_suspended then raise exception 'ACCOUNT_SUSPENDED'; end if;

  if char_length(v_content) < 1 then raise exception 'COMMENT_EMPTY'; end if;
  if app_private.contains_banned(v_content) then raise exception 'COMMENT_NOT_ALLOWED'; end if;

  if not exists (
    select 1 from public.moments m
    where m.id = p_moment_id
      and m.moderation_status = 'approved'
      and m.visibility = 'public'
      and m.expires_at > now()
  ) then
    raise exception 'MOMENT_NOT_AVAILABLE';
  end if;

  select count(*) into v_sent from public.moment_comments
  where author_id = v_uid and created_at >= now() - interval '24 hours';
  if v_sent >= 100 then raise exception 'RATE_LIMITED'; end if;

  insert into public.moment_comments (moment_id, author_id, content)
  values (p_moment_id, v_uid, v_content)
  returning * into v_comment;

  select * into v_author from public.profiles where user_id = v_uid;

  return jsonb_build_object(
    'id', v_comment.id,
    'moment_id', v_comment.moment_id,
    'author_id', v_comment.author_id,
    'content', v_comment.content,
    'created_at', v_comment.created_at,
    'display_name', v_author.display_name,
    'username', v_author.username,
    'avatar_path', v_author.avatar_path
  );
end;
$$;

-- Users can delete their own comments.
create or replace function public.delete_my_comment(p_comment_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  delete from public.moment_comments where id = p_comment_id and author_id = auth.uid();
  if not found then raise exception 'COMMENT_NOT_FOUND'; end if;
end;
$$;

-- Only the intended RPCs are callable by signed-in users.
revoke execute on function public.list_moment_comments(uuid, integer) from public, anon;
revoke execute on function public.add_moment_comment(uuid, text) from public, anon;
revoke execute on function public.delete_my_comment(uuid) from public, anon;

grant execute on function public.list_moment_comments(uuid, integer) to authenticated;
grant execute on function public.add_moment_comment(uuid, text) to authenticated;
grant execute on function public.delete_my_comment(uuid) to authenticated;

notify pgrst, 'reload schema';
