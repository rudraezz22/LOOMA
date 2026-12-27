export function timeAgo(iso: string): string {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function timeLeft(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'ended';
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)}m left`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h left`;
  return `${Math.floor(hours / 24)}d left`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function signedAmount(amount: number): string {
  return amount > 0 ? `+${amount}` : `${amount}`;
}

export function ageBandLabel(band: string): string {
  return band === 'teen' ? '13–17' : '18+';
}

export const ERROR_MAP: Record<string, string> = {
  INSUFFICIENT_POINTS: 'You do not have enough points for this gift.',
  USERNAME_TAKEN: 'That username is already taken. Try another one.',
  USERNAME_INVALID: 'Usernames use 3–20 lowercase letters, numbers, or underscores.',
  NAME_TOO_SHORT: 'Display name must be at least 2 characters.',
  TOO_MANY_INTERESTS: 'Choose up to 10 interests.',
  ONBOARDING_REQUIRED: 'Finish onboarding before you continue.',
  ACCOUNT_SUSPENDED: 'This account is suspended. Contact safety support for an appeal.',
  UPLOAD_LIMIT_REACHED: 'You reached the daily upload limit. Try again tomorrow.',
  MEDIA_TYPE_INVALID: 'That file type is not supported. Pick a photo or a short video.',
  MEDIA_PATH_INVALID: 'Upload failed validation. Choose the photo or video again.',
  VIDEO_TOO_LONG: 'Videos must be 10 seconds or shorter. Pick a shorter clip.',
  VIDEO_DURATION_REQUIRED: 'We could not read the video length. Pick the video again.',
  MOMENT_NOT_AVAILABLE: 'This moment has ended or was removed.',
  REACTION_INVALID: 'That reaction is not available.',
  COMMENT_EMPTY: 'Write a comment first.',
  COMMENT_NOT_ALLOWED: 'Comments with links or contact details are not allowed.',
  COMMENT_NOT_FOUND: 'This comment no longer exists.',
  GIFT_INVALID: 'That gift is not available.',
  CANNOT_GIFT_SELF: 'You cannot send a gift to yourself.',
  RECIPIENT_NOT_FOUND: 'This profile is no longer available.',
  AGE_GROUP_MISMATCH: 'Messaging and gifts stay within your age group.',
  USER_BLOCKED: 'You cannot interact with this person.',
  CANNOT_BLOCK_SELF: 'You cannot block yourself.',
  CANNOT_MESSAGE_SELF: 'You cannot message yourself.',
  MESSAGE_EMPTY: 'Write a message first.',
  RECIPIENT_NOT_ACCEPTING: 'This person does not accept messages right now.',
  REQUEST_PENDING: 'Your message request is waiting for a reply.',
  REQUEST_DECLINED: 'This message request was declined.',
  ACCEPT_REQUIRED: 'Accept the message request before replying.',
  RATE_LIMITED: 'You are going too fast. Try again later.',
  REQUEST_NOT_FOUND: 'This conversation is no longer available.',
  REQUEST_ALREADY_HANDLED: 'This request was already handled.',
  NOT_ALLOWED: 'You cannot do that.',
  USER_UNAVAILABLE: 'This person is not available right now.',
  TARGET_NOT_FOUND: 'The item you reported was not found.',
  TARGET_INVALID: 'This item cannot be reported.',
  REASON_REQUIRED: 'Choose a reason for the report.',
  NOT_ADMIN: 'Only moderators can open this area.',
  REPORT_NOT_FOUND: 'This report no longer exists.',
  ACTION_INVALID: 'That moderation action is not valid.',
};

export function friendlyError(error: unknown): string {
  let raw = '';
  if (typeof error === 'string') raw = error;
  else if (error && typeof error === 'object' && 'message' in error) raw = String((error as { message: unknown }).message);
  const code = raw.toUpperCase();
  for (const key of Object.keys(ERROR_MAP)) {
    if (code.includes(key)) return ERROR_MAP[key];
  }
  const lower = raw.toLowerCase();
  if (lower.includes('invalid login credentials')) return 'Email or password is not correct.';
  if (lower.includes('email not confirmed')) return 'Confirm your email first. Check your inbox for the link.';
  if (lower.includes('user already registered')) return 'An account with this email already exists. Sign in instead.';
  if (lower.includes('password should be at least')) return 'Password must be at least 6 characters.';
  if (lower.includes('unable to validate email') || lower.includes('invalid email')) return 'Enter a valid email address.';
  if (lower.includes('could not find the function') || lower.includes('schema cache')) {
    return 'LOOMA needs the latest database update. Run the newest SQL file in Supabase, then try again.';
  }
  if (lower.includes('network request failed') || lower.includes('fetch')) {
    return 'Cannot reach the server. Check your internet connection.';
  }
  if (lower.includes('rate limit') || lower.includes('too many')) return 'Too many attempts. Wait a minute and try again.';
  return raw || 'Something went wrong. Try again.';
}
