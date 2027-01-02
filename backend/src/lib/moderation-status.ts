export type ModerationStatus = 'approved' | 'removed' | 'review'

/**
 * Private chat is delivery-first: a failed or unavailable scan must not hide
 * a direct message from both conversation members. A positive violation still
 * removes the message; public content remains in review when it cannot scan.
 */
export function resolveModerationStatus(
  sourceTable: string,
  flagged: boolean,
  unscanned: boolean,
): ModerationStatus {
  if (flagged) return 'removed'
  if (unscanned && sourceTable !== 'messages') return 'review'
  return 'approved'
}
