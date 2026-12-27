import {
  finalizeExpiredMoments,
  listExpiredMedia,
  queueVideoExpiryReminders,
} from '@/lib/api';
import { supabase } from '@/lib/supabase';

/**
 * Frees free-plan storage:
 * 1. Adds "video will be deleted soon" reminders for the user's videos near expiry.
 * 2. Removes files of expired moments through the Storage API (never SQL),
 *    then deletes the expired rows and notifies authors about removed videos.
 * Safe to run often; each run handles up to 500 expired moments.
 */
export async function runExpiryMaintenance(): Promise<{ removed: number }> {
  let removed = 0;
  try {
    await queueVideoExpiryReminders();
  } catch {
    // New migration may not be applied yet; cleanup below also tolerates that.
  }

  for (let round = 0; round < 5; round += 1) {
    let batch;
    try {
      batch = await listExpiredMedia(100);
    } catch {
      break;
    }
    if (batch.length === 0) break;

    const paths = batch.map((row) => row.media_path);
    const { error: removeError } = await supabase.storage.from('media').remove(paths);
    if (removeError) break; // Keep the rows so the next run can try again (no orphan files).

    try {
      removed += await finalizeExpiredMoments(batch.map((row) => row.moment_id));
    } catch {
      break;
    }
    if (batch.length < 100) break;
  }

  return { removed };
}
