import { admin } from '../lib/supabase.js'
let running = false
let retryAt = 0
let failureCount = 0

/** Back off after upstream failures so a restricted Supabase project is not polled every second. */
function deferAfterFailure(error: unknown) {
  failureCount = Math.min(failureCount + 1, 5)
  const details = error as { status?: number; message?: string } | null
  const message = String(details?.message ?? error ?? '')
  const isRestricted = Number(details?.status) === 402 || /payment required|exceeded?_.*quota|overdue_payment/i.test(message)
  const delay = isRestricted
    ? 5 * 60_000
    : Math.min(15_000 * (2 ** (failureCount - 1)), 120_000)
  retryAt = Date.now() + delay
  console.error(`Scheduled content worker failed; retrying in ${Math.round(delay / 1000)}s:`, error)
}

/** Durable rows live in Postgres. Restarting the API never loses queued content. */
export async function publishScheduledDrafts() {
  if (running || Date.now() < retryAt) return
  running = true
  try {
    const { data, error } = await admin.rpc('claim_due_content_drafts')
    if (error) throw error
    for (const draft of (data ?? []) as { id: string }[]) {
      const result = await admin.rpc('publish_content_draft', { p_id: draft.id, p_user_id: null })
      // On transport failure the claim stays publishing and is reclaimed after ten minutes.
      // Back off instead of immediately hammering a restricted upstream service.
      if (result.error) throw result.error
      if (result.data?.status === 'failed') {
        console.error('Scheduled content draft failed:', draft.id, result.data.last_error)
      }
    }
    retryAt = 0
    failureCount = 0
  } catch (error) {
    deferAfterFailure(error)
  } finally {
    running = false
  }
}
