import { useEffect, useState } from 'react'
import { BadgeCheck, ShieldCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'

/** Blue "verified" and orange "KikiChat Premium" badges granted from the Admin Panel. */
export function PremiumBadge({ userId }: { userId?: string | null }) {
  const [badges, setBadges] = useState<string[]>([])
  useEffect(() => {
    let live = true
    if (!userId) { setBadges([]); return }
    void supabase.from('verified_badges').select('kind').eq('user_id', userId)
      .then(({ data, error }) => { if (live) setBadges(error || !data ? [] : data.map((row) => String((row as { kind: string }).kind))) })
    return () => { live = false }
  }, [userId])
  if (!userId) return null
  return (
    <>
      {badges.includes('verified') && (
        <span className="kiki-premium-badge kiki-verified-badge" title="Verified KikiChat account" aria-label="Verified KikiChat account">
          <ShieldCheck size={15} aria-hidden="true" /><span>Verified</span>
        </span>
      )}
      {badges.includes('premium') && (
        <span className="kiki-premium-badge" title="KikiChat Premium" aria-label="KikiChat Premium">
          <BadgeCheck size={15} aria-hidden="true" /><span>KikiChat Premium</span>
        </span>
      )}
    </>
  )
}
