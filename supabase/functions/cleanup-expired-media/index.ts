// LOOMA scheduled media cleanup (Supabase Edge Function).
//
// Runs every 30 minutes from pg_cron (see supabase/migrations/20261228000001_scheduled_cleanup.sql).
// It removes files of expired photo and video moments through the Storage API,
// then deletes the database rows and adds the "video removed" notification.
// It also adds "video will be deleted soon" reminders for videos that expire within 12 hours.
//
// Auth: deployed with verify_jwt = false (see supabase/config.toml). Only calls that carry
// the project's default secret key in the "apikey" header are accepted (auth: 'secret').

import { withSupabase } from 'npm:@supabase/server@1'

const BATCH_SIZE = 100
const MAX_ROUNDS = 20

type ExpiredMedia = {
  moment_id: string
  media_path: string
  media_type: string
  author_id: string
}

export default {
  fetch: withSupabase({ auth: 'secret' }, async (_req, ctx) => {
    const db = ctx.supabaseAdmin
    const errors: string[] = []
    let reminders = 0
    let removedMoments = 0
    let removedFiles = 0

    // 1) Heads-up notifications for approved videos within 12 hours of deletion.
    const { data: reminderCount, error: reminderError } =
      await db.rpc('service_queue_video_expiry_reminders')
    if (reminderError) {
      errors.push(`reminders: ${reminderError.message}`)
    } else {
      reminders = Number(reminderCount ?? 0)
    }

    // 2) Delete expired media in batches of 100, up to 2,000 moments per run.
    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      const { data, error: listError } = await db.rpc('service_list_expired_media', {
        p_limit: BATCH_SIZE,
      })
      if (listError) {
        errors.push(`list: ${listError.message}`)
        break
      }

      const batch = (data ?? []) as ExpiredMedia[]
      if (batch.length === 0) break

      // Files must go through the Storage API. Never delete storage rows with SQL.
      const paths = batch.map((row) => row.media_path)
      const { data: deleted, error: removeError } = await db.storage.from('media').remove(paths)
      if (removeError) {
        // Keep the rows so the next run tries again. This avoids orphaned files.
        errors.push(`storage: ${removeError.message}`)
        break
      }
      removedFiles += Array.isArray(deleted) ? deleted.length : 0

      // Delete the expired rows (only after their files are gone) and notify video authors.
      const { data: finalized, error: finalizeError } = await db.rpc(
        'service_finalize_expired_moments',
        { p_moment_ids: batch.map((row) => row.moment_id) },
      )
      if (finalizeError) {
        errors.push(`finalize: ${finalizeError.message}`)
        break
      }
      removedMoments += Number(finalized ?? 0)

      if (batch.length < BATCH_SIZE) break
    }

    const ok = errors.length === 0
    console.log(
      'cleanup-expired-media',
      JSON.stringify({ ok, reminders, removedMoments, removedFiles, errors }),
    )

    return Response.json(
      {
        ok,
        reminders,
        removed_moments: removedMoments,
        removed_files: removedFiles,
        errors,
      },
      { status: ok ? 200 : 500 },
    )
  }),
}
