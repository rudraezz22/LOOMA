export type AgeBand = 'teen' | 'adult';
export type DiscoveryPreference = 'boys' | 'girls' | 'everyone' | 'undisclosed';
export type MessagePermission = 'everyone' | 'requests' | 'nobody';
export type GiftType = 'rose' | 'sunflower' | 'bouquet';
export type ReactionType = 'heart' | 'fire' | 'wow' | 'laugh';

export interface Profile {
  user_id: string;
  display_name: string;
  username: string;
  avatar_path: string | null;
  bio: string;
  age_band: AgeBand;
  discovery_preference: DiscoveryPreference;
  interests: string[];
  privacy_settings: { message_permission: MessagePermission };
  role: 'user' | 'admin';
  is_suspended: boolean;
  onboarded_at: string | null;
  created_at: string;
}

export interface PublicProfile {
  user_id: string;
  display_name: string;
  username: string;
  avatar_path: string | null;
  bio: string;
  age_band: AgeBand;
  interests: string[];
  created_at: string;
}

export interface DiscoverProfile extends PublicProfile {
  shared_interests: number;
}

export interface FeedMoment {
  id: string;
  author_id: string;
  media_path: string;
  media_type: 'image' | 'video';
  caption: string;
  created_at: string;
  expires_at: string;
  display_name: string;
  username: string;
  avatar_path: string | null;
}

export interface MomentComment {
  id: string;
  moment_id: string;
  author_id: string;
  content: string;
  created_at: string;
  display_name: string;
  username: string;
  avatar_path: string | null;
}

export interface MyMoment {
  id: string;
  author_id: string;
  media_path: string;
  media_type: 'image' | 'video';
  caption: string;
  visibility: 'public' | 'private';
  moderation_status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  expires_at: string;
}

export interface PointTransaction {
  id: string;
  user_id: string;
  amount: number;
  kind: string;
  reason: string;
  related_entity_id: string | null;
  created_at: string;
}

export interface MessageRequest {
  id: string;
  sender_id: string;
  recipient_id: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  responded_at: string | null;
}

export interface Message {
  id: string;
  request_id: string;
  sender_id: string;
  content: string;
  flagged: boolean;
  created_at: string;
}

export interface AdminReport {
  id: string;
  target_type: 'moment' | 'user' | 'message' | 'transaction';
  target_id: string;
  reason: string;
  details: string;
  created_at: string;
  reporter_username: string | null;
  target_preview: string | null;
}

export interface PendingMoment {
  id: string;
  author_id: string;
  author_username: string;
  media_path: string;
  caption: string;
  created_at: string;
}

export interface AppNotification {
  id: string;
  kind: 'video_expiring' | 'video_removed' | 'system';
  title: string;
  body: string;
  moment_id: string | null;
  read_at: string | null;
  created_at: string;
}

export interface ExpiredMedia {
  moment_id: string;
  media_path: string;
  media_type: 'image' | 'video';
  author_id: string;
}

export interface AppSettings {
  gift_costs: Record<GiftType, number>;
  welcome_grant: number;
  moment_award: number;
  reaction_award: number;
  daily_earn_cap: number;
  upload_daily_limit: number;
  moment_ttl_hours: number;
  video_ttl_hours: number;
  video_max_duration_seconds: number;
}

export const INTEREST_OPTIONS = [
  'Music',
  'Travel',
  'Fitness',
  'Movies',
  'Art',
  'Gaming',
  'Food',
  'Photography',
  'Nature',
  'Books',
  'Sports',
  'Dance',
  'Fashion',
  'Tech',
  'Pets',
  'Study',
];

export const REACTION_EMOJI: Record<ReactionType, string> = {
  heart: '❤️',
  fire: '🔥',
  wow: '😮',
  laugh: '😂',
};
