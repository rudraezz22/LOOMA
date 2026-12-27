// Shared limits for moments. Keep in sync with the Supabase settings:
// video_max_duration_seconds = 10, video_ttl_hours = 72, bucket file_size_limit = 10 MB.
export const MAX_VIDEO_SECONDS = 10;
export const MAX_MEDIA_BYTES = 10 * 1024 * 1024;

export interface CompressedVideo {
  uri: string;
  mimeType: string;
  bytes: number;
  durationSeconds: number;
  /** false when compression was not possible and the original file is used. */
  compressed: boolean;
}

export function videoTooLongError(maxSeconds = MAX_VIDEO_SECONDS): Error {
  return new Error(`Videos must be ${maxSeconds} seconds or shorter. Pick a shorter clip.`);
}
