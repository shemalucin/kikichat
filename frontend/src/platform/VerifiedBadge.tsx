import type { ReactNode } from 'react'
import { useBadge, type BadgeTier } from './verification'
import './verified-badge.css'

const SEAL = 'M9.05 2.92Q12.00 -0.30 14.95 2.92Q19.23 2.05 19.73 6.39Q23.70 8.20 21.55 12.00Q23.70 15.80 19.73 17.61Q19.23 21.95 14.95 21.08Q12.00 24.30 9.05 21.08Q4.77 21.95 4.27 17.61Q0.30 15.80 2.45 12.00Q0.30 8.20 4.27 6.39Q4.77 2.05 9.05 2.92Z'
const LABEL: Record<BadgeTier, string> = { blue: 'Verified account (blue tick)', white: 'Verified account (white tick)' }

export function BadgeIcon({ tier }: { tier: BadgeTier }) {
  return (
    <svg className={`kiki-tick kiki-tick--${tier}`} viewBox="0 0 24 24" role="img" aria-label={LABEL[tier]} focusable="false">
      <title>{LABEL[tier]}</title>
      <path className="kiki-tick-seal" d={SEAL} />
      <path className="kiki-tick-check" d="M7.7 12.3l2.9 2.9 5.7-6" />
    </svg>
  )
}

/**
 * A name followed by the account's tick, if it has one. Long names are truncated
 * without losing the tick; pass `wrap` where the name should break onto new lines instead.
 */
export function VerifiedName({ userId, wrap, children }: { userId?: string | null; wrap?: boolean; children: ReactNode }) {
  const tier = useBadge(userId)
  if (!tier) return <>{children}</>
  if (wrap) return <>{children}&#8288;<BadgeIcon tier={tier} /></>
  // <bdi> rather than <span>: many existing layouts restyle every descendant span.
  return (
    <bdi className="kiki-name">
      <bdi className="kiki-name-text">{children}</bdi>
      <BadgeIcon tier={tier} />
    </bdi>
  )
}
