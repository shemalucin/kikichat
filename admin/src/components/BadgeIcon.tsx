import type { BadgeTier } from '../types'

// Same artwork as frontend/src/platform/VerifiedBadge.tsx. The admin app is a separate, dark-only build.
const SEAL = 'M9.05 2.92Q12.00 -0.30 14.95 2.92Q19.23 2.05 19.73 6.39Q23.70 8.20 21.55 12.00Q23.70 15.80 19.73 17.61Q19.23 21.95 14.95 21.08Q12.00 24.30 9.05 21.08Q4.77 21.95 4.27 17.61Q0.30 15.80 2.45 12.00Q0.30 8.20 4.27 6.39Q4.77 2.05 9.05 2.92Z'

export function BadgeIcon({ tier }: { tier: BadgeTier }) {
  const label = `Verified account (${tier} tick)`
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" role="img" aria-label={label} style={{ marginLeft: 5, verticalAlign: '-3px', overflow: 'visible' }}>
      <title>{label}</title>
      <path d={SEAL} fill={tier === 'blue' ? '#0095f6' : '#fff'} />
      <path d="M7.7 12.3l2.9 2.9 5.7-6" fill="none" stroke={tier === 'blue' ? '#fff' : '#0b0f14'} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
