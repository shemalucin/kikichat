import { admin } from './supabase.js'

export const BADGE_TIERS = ['blue', 'white'] as const
export type BadgeTier = (typeof BADGE_TIERS)[number]

/** The active tick for each of the given accounts. Accounts without one are absent. */
export async function getBadges(userIds: string[]) {
  const badges = new Map<string, BadgeTier>()
  // Chunked so a long id list cannot overflow the request URL.
  for (let i = 0; i < userIds.length; i += 100) {
    const { data, error } = await admin.from('verified_badges').select('user_id, kind')
      .in('user_id', userIds.slice(i, i + 100)).in('kind', [...BADGE_TIERS])
    if (error) throw new Error(error.message)
    for (const row of data ?? []) badges.set(row.user_id as string, row.kind as BadgeTier)
  }
  return badges
}

/** Assigns or changes a tick; pass null to revoke. Writes the audit log entry too. */
export async function setBadge(userId: string, tier: BadgeTier | null, adminId: string) {
  const { error } = await admin.rpc('set_verification_badge', { p_user: userId, p_tier: tier, p_admin: adminId })
  if (error) throw new Error(error.message)
}
