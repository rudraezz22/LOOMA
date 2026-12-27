import { supabase } from '@/lib/supabase';
import type {
  AdminReport,
  AppNotification,
  AppSettings,
  DiscoverProfile,
  ExpiredMedia,
  FeedMoment,
  GiftType,
  Message,
  MessagePermission,
  MessageRequest,
  MomentComment,
  MyMoment,
  PendingMoment,
  PointTransaction,
  Profile,
  PublicProfile,
  ReactionType,
} from '@/lib/types';

function must<T>(data: T | null, error: { message: string } | null): T {
  if (error) throw new Error(error.message);
  if (data === null || data === undefined) throw new Error('EMPTY_RESPONSE');
  return data;
}

// ---------------------------------------------------------------------------
// Profile and onboarding
// ---------------------------------------------------------------------------
export async function getMyProfile(): Promise<Profile | null> {
  const { data, error } = await supabase.rpc('get_my_profile');
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Profile[];
  return rows[0] ?? null;
}

export async function completeOnboarding(input: {
  displayName: string;
  username: string;
  ageBand: 'teen' | 'adult';
  discoveryPreference: string;
  interests: string[];
}): Promise<Profile> {
  const { data, error } = await supabase.rpc('complete_onboarding', {
    p_display_name: input.displayName,
    p_username: input.username,
    p_age_band: input.ageBand,
    p_discovery_preference: input.discoveryPreference,
    p_interests: input.interests,
  });
  return must(data as Profile, error);
}

export async function updateMyProfile(input: {
  displayName: string;
  bio: string;
  interests: string[];
  messagePermission: MessagePermission;
  discoveryPreference: string;
  avatarPath?: string | null;
}): Promise<Profile> {
  const { data, error } = await supabase.rpc('update_my_profile', {
    p_display_name: input.displayName,
    p_bio: input.bio,
    p_interests: input.interests,
    p_privacy_settings: { message_permission: input.messagePermission },
    p_discovery_preference: input.discoveryPreference,
    p_avatar_path: input.avatarPath ?? null,
  });
  return must(data as Profile, error);
}

export async function getPublicProfile(userId: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase
    .from('profiles_public')
    .select('user_id, display_name, username, avatar_path, bio, age_band, interests, created_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as PublicProfile | null) ?? null;
}

export async function getProfilesByIds(ids: string[]): Promise<Record<string, PublicProfile>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return {};
  const { data, error } = await supabase
    .from('profiles_public')
    .select('user_id, display_name, username, avatar_path, bio, age_band, interests, created_at')
    .in('user_id', unique);
  if (error) throw new Error(error.message);
  const map: Record<string, PublicProfile> = {};
  for (const row of (data ?? []) as PublicProfile[]) map[row.user_id] = row;
  return map;
}

export async function getDiscover(limit = 30): Promise<DiscoverProfile[]> {
  const { data, error } = await supabase.rpc('discover_profiles', { p_limit: limit });
  if (error) throw new Error(error.message);
  return (data ?? []) as DiscoverProfile[];
}

// ---------------------------------------------------------------------------
// Moments and reactions
// ---------------------------------------------------------------------------
export async function getFeed(limit = 40): Promise<FeedMoment[]> {
  const { data, error } = await supabase
    .from('moments_feed')
    .select('id, author_id, media_path, media_type, caption, created_at, expires_at, display_name, username, avatar_path')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as FeedMoment[];
}

export async function getMyMoments(userId: string): Promise<MyMoment[]> {
  const { data, error } = await supabase
    .from('moments')
    .select('id, author_id, media_path, media_type, caption, visibility, moderation_status, created_at, expires_at')
    .eq('author_id', userId)
    .order('created_at', { ascending: false })
    .limit(40);
  if (error) throw new Error(error.message);
  return (data ?? []) as MyMoment[];
}

export async function getUserMoments(userId: string): Promise<FeedMoment[]> {
  const { data, error } = await supabase
    .from('moments_feed')
    .select('id, author_id, media_path, media_type, caption, created_at, expires_at, display_name, username, avatar_path')
    .eq('author_id', userId)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  return (data ?? []) as FeedMoment[];
}

export interface ReactionState {
  counts: Record<string, Record<ReactionType, number>>;
  mine: Record<string, ReactionType>;
}

export async function getReactions(momentIds: string[], userId: string): Promise<ReactionState> {
  const state: ReactionState = { counts: {}, mine: {} };
  if (momentIds.length === 0) return state;
  const { data, error } = await supabase
    .from('moment_reactions')
    .select('moment_id, user_id, reaction_type')
    .in('moment_id', momentIds);
  if (error) throw new Error(error.message);
  for (const row of (data ?? []) as { moment_id: string; user_id: string; reaction_type: ReactionType }[]) {
    if (!state.counts[row.moment_id]) {
      state.counts[row.moment_id] = { heart: 0, fire: 0, wow: 0, laugh: 0 };
    }
    state.counts[row.moment_id][row.reaction_type] += 1;
    if (row.user_id === userId) state.mine[row.moment_id] = row.reaction_type;
  }
  return state;
}

export async function reactToMoment(
  momentId: string,
  reaction: ReactionType,
): Promise<{ counts: Partial<Record<ReactionType, number>>; my_reaction: ReactionType }> {
  const { data, error } = await supabase.rpc('react_to_moment', {
    p_moment_id: momentId,
    p_reaction: reaction,
  });
  return must(data as { counts: Partial<Record<ReactionType, number>>; my_reaction: ReactionType }, error);
}

export async function publishMoment(input: {
  mediaPath: string;
  mediaType: 'image' | 'video';
  caption: string;
  durationSeconds?: number;
}): Promise<{
  id: string;
  moderation_status: 'pending' | 'approved' | 'rejected';
  points_awarded: number;
  ttl_hours?: number;
  expires_at?: string;
}> {
  const { data, error } = await supabase.rpc('publish_moment', {
    p_media_path: input.mediaPath,
    p_media_type: input.mediaType,
    p_caption: input.caption,
    p_duration_seconds: input.durationSeconds ?? null,
  });
  return must(
    data as {
      id: string;
      moderation_status: 'pending' | 'approved' | 'rejected';
      points_awarded: number;
      ttl_hours?: number;
      expires_at?: string;
    },
    error,
  );
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------
export async function getComments(momentId: string, limit = 50): Promise<MomentComment[]> {
  const { data, error } = await supabase.rpc('list_moment_comments', {
    p_moment_id: momentId,
    p_limit: limit,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as MomentComment[];
}

export async function getCommentCounts(momentIds: string[]): Promise<Record<string, number>> {
  if (momentIds.length === 0) return {};
  const { data, error } = await supabase
    .from('moment_comment_counts')
    .select('moment_id, total')
    .in('moment_id', momentIds);
  if (error) throw new Error(error.message);
  const map: Record<string, number> = {};
  for (const row of (data ?? []) as { moment_id: string; total: number }[]) map[row.moment_id] = Number(row.total);
  return map;
}

export async function addComment(momentId: string, content: string): Promise<MomentComment> {
  const { data, error } = await supabase.rpc('add_moment_comment', {
    p_moment_id: momentId,
    p_content: content,
  });
  return must(data as MomentComment, error);
}

export async function deleteMyComment(commentId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_my_comment', { p_comment_id: commentId });
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------------------
// Points, settings, gifts
// ---------------------------------------------------------------------------
export async function getSettings(): Promise<AppSettings> {
  const defaults: AppSettings = {
    gift_costs: { rose: 10, sunflower: 25, bouquet: 50 },
    welcome_grant: 100,
    moment_award: 10,
    reaction_award: 2,
    daily_earn_cap: 100,
    upload_daily_limit: 5,
    moment_ttl_hours: 48,
    video_ttl_hours: 72,
    video_max_duration_seconds: 10,
  };
  const { data, error } = await supabase.from('app_settings').select('key, value');
  if (error || !data) return defaults;
  const map = new Map<string, unknown>();
  for (const row of data as { key: string; value: unknown }[]) map.set(row.key, row.value);
  const num = (key: string, fallback: number) => {
    const value = map.get(key);
    return typeof value === 'number' ? value : fallback;
  };
  const costs = (map.get('gift_costs') ?? {}) as Record<string, number>;
  return {
    gift_costs: {
      rose: typeof costs.rose === 'number' ? costs.rose : defaults.gift_costs.rose,
      sunflower: typeof costs.sunflower === 'number' ? costs.sunflower : defaults.gift_costs.sunflower,
      bouquet: typeof costs.bouquet === 'number' ? costs.bouquet : defaults.gift_costs.bouquet,
    },
    welcome_grant: num('welcome_grant', defaults.welcome_grant),
    moment_award: num('moment_award', defaults.moment_award),
    reaction_award: num('reaction_award', defaults.reaction_award),
    daily_earn_cap: num('daily_earn_cap', defaults.daily_earn_cap),
    upload_daily_limit: num('upload_daily_limit', defaults.upload_daily_limit),
    moment_ttl_hours: num('moment_ttl_hours', defaults.moment_ttl_hours),
    video_ttl_hours: num('video_ttl_hours', defaults.video_ttl_hours),
    video_max_duration_seconds: num('video_max_duration_seconds', defaults.video_max_duration_seconds),
  };
}

export async function getBalance(userId: string): Promise<number> {
  const { data, error } = await supabase.from('point_accounts').select('balance').eq('user_id', userId).maybeSingle();
  if (error) return 0;
  return Number((data as { balance?: number } | null)?.balance ?? 0);
}

export async function getWallet(userId: string): Promise<{ balance: number; transactions: PointTransaction[] }> {
  const [accountRes, txRes] = await Promise.all([
    supabase.from('point_accounts').select('balance').eq('user_id', userId).maybeSingle(),
    supabase
      .from('point_transactions')
      .select('id, user_id, amount, kind, reason, related_entity_id, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);
  if (txRes.error) throw new Error(txRes.error.message);
  const balance = Number((accountRes.data as { balance?: number } | null)?.balance ?? 0);
  return { balance, transactions: (txRes.data ?? []) as PointTransaction[] };
}

export async function sendGift(recipient: string, giftType: GiftType): Promise<{ gift_id: string; points_spent: number }> {
  const { data, error } = await supabase.rpc('send_gift', { p_recipient: recipient, p_gift_type: giftType });
  return must(data as { gift_id: string; points_spent: number }, error);
}

export async function getReceivedGifts(userId: string): Promise<{ id: string; sender_id: string; gift_type: GiftType; created_at: string }[]> {
  const { data, error } = await supabase
    .from('gifts')
    .select('id, sender_id, gift_type, created_at')
    .eq('recipient_id', userId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []) as { id: string; sender_id: string; gift_type: GiftType; created_at: string }[];
}

export async function getSentGifts(userId: string): Promise<{ id: string; recipient_id: string; gift_type: GiftType; created_at: string }[]> {
  const { data, error } = await supabase
    .from('gifts')
    .select('id, recipient_id, gift_type, created_at')
    .eq('sender_id', userId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []) as { id: string; recipient_id: string; gift_type: GiftType; created_at: string }[];
}

// ---------------------------------------------------------------------------
// Safety: blocks, reports, account
// ---------------------------------------------------------------------------
export async function blockUser(userId: string): Promise<void> {
  const { error } = await supabase.rpc('block_user', { p_user: userId });
  if (error) throw new Error(error.message);
}

export async function unblockUser(userId: string): Promise<void> {
  const { error } = await supabase.rpc('unblock_user', { p_user: userId });
  if (error) throw new Error(error.message);
}

export async function getBlockedIds(): Promise<string[]> {
  const { data, error } = await supabase.from('blocks').select('blocked_id').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as { blocked_id: string }[]).map((row) => row.blocked_id);
}

export async function reportContent(input: {
  targetType: 'moment' | 'user' | 'message' | 'transaction';
  targetId: string;
  reason: string;
  details?: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('report_content', {
    p_target_type: input.targetType,
    p_target_id: input.targetId,
    p_reason: input.reason,
    p_details: input.details ?? '',
  });
  return must(data as string, error);
}

export async function deleteAccount(): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const uid = userData.user?.id;
  if (uid) {
    // Supabase blocks direct deletes from storage tables, so remove the user's media through the Storage API.
    for (const folder of [`${uid}/moments`, `${uid}/avatars`]) {
      const { data: files } = await supabase.storage.from('media').list(folder, { limit: 1000 });
      const paths = (files ?? []).filter((file) => file.id).map((file) => `${folder}/${file.name}`);
      if (paths.length > 0) await supabase.storage.from('media').remove(paths);
    }
  }
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw new Error(error.message);
  await supabase.auth.signOut();
}

// ---------------------------------------------------------------------------
// Messaging
// ---------------------------------------------------------------------------
export async function getRequests(userId: string): Promise<MessageRequest[]> {
  const { data, error } = await supabase
    .from('message_requests')
    .select('id, sender_id, recipient_id, status, created_at, responded_at')
    .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as MessageRequest[];
}

export async function getMessages(requestId: string): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages')
    .select('id, request_id, sender_id, content, flagged, created_at')
    .eq('request_id', requestId)
    .order('created_at', { ascending: true })
    .limit(300);
  if (error) throw new Error(error.message);
  return (data ?? []) as Message[];
}

export async function sendMessageRequest(
  recipient: string,
  content: string,
): Promise<{ request_id: string; status: 'pending' | 'accepted' | 'declined'; flagged: boolean }> {
  const { data, error } = await supabase.rpc('send_message_request', {
    p_recipient: recipient,
    p_content: content,
  });
  return must(data as { request_id: string; status: 'pending' | 'accepted' | 'declined'; flagged: boolean }, error);
}

export async function respondToRequest(requestId: string, accept: boolean): Promise<void> {
  const { error } = await supabase.rpc('respond_to_request', { p_request_id: requestId, p_accept: accept });
  if (error) throw new Error(error.message);
}

export async function sendMessage(requestId: string, content: string): Promise<{ id: string; flagged: boolean }> {
  const { data, error } = await supabase.rpc('send_message', { p_request_id: requestId, p_content: content });
  return must(data as { id: string; flagged: boolean }, error);
}

export async function getRequestById(requestId: string): Promise<MessageRequest | null> {
  const { data, error } = await supabase
    .from('message_requests')
    .select('id, sender_id, recipient_id, status, created_at, responded_at')
    .eq('id', requestId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as MessageRequest | null) ?? null;
}

// ---------------------------------------------------------------------------
// Notifications and expired media cleanup
// ---------------------------------------------------------------------------
export async function getNotifications(limit = 50): Promise<AppNotification[]> {
  const { data, error } = await supabase.rpc('list_my_notifications', { p_limit: limit });
  if (error) throw new Error(error.message);
  return (data ?? []) as AppNotification[];
}

export async function getUnreadNotificationCount(): Promise<number> {
  const { data, error } = await supabase.rpc('unread_notification_count');
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export async function markNotificationsRead(notificationId?: string): Promise<void> {
  const { error } = await supabase.rpc('mark_notifications_read', {
    p_notification_id: notificationId ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function queueVideoExpiryReminders(): Promise<number> {
  const { data, error } = await supabase.rpc('queue_video_expiry_reminders');
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export async function listExpiredMedia(limit = 50): Promise<ExpiredMedia[]> {
  const { data, error } = await supabase.rpc('list_expired_media', { p_limit: limit });
  if (error) throw new Error(error.message);
  return (data ?? []) as ExpiredMedia[];
}

export async function finalizeExpiredMoments(momentIds: string[]): Promise<number> {
  const { data, error } = await supabase.rpc('finalize_expired_moments', { p_moment_ids: momentIds });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

// ---------------------------------------------------------------------------
// Moderation (admins only; server checks the role)
// ---------------------------------------------------------------------------
export async function adminListReports(): Promise<AdminReport[]> {
  const { data, error } = await supabase.rpc('admin_list_reports');
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminReport[];
}

export async function adminResolveReport(reportId: string, action: string, note: string): Promise<void> {
  const { error } = await supabase.rpc('admin_resolve_report', {
    p_report_id: reportId,
    p_action: action,
    p_note: note,
  });
  if (error) throw new Error(error.message);
}

export async function adminListPendingMoments(): Promise<PendingMoment[]> {
  const { data, error } = await supabase.rpc('admin_list_pending_moments');
  if (error) throw new Error(error.message);
  return (data ?? []) as PendingMoment[];
}

export async function adminSetMomentStatus(momentId: string, status: 'pending' | 'approved' | 'rejected', note: string): Promise<void> {
  const { error } = await supabase.rpc('admin_set_moment_status', {
    p_moment_id: momentId,
    p_status: status,
    p_note: note,
  });
  if (error) throw new Error(error.message);
}
