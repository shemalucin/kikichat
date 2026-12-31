import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { HelpReport } from './help/HelpReport'
import { HelpTrack } from './help/HelpTrack'
import './help-center.css'

export { ApiClientError, authedCall, call, json } from './help/api'

type View = 'report' | 'track'
type Seed = { id: number; reference: string; email: string } | null

/** Public page at /recover for people who can no longer sign in. */
export function PublicRecovery() {
  const [view, setView] = useState<View>('report')
  const [seed, setSeed] = useState<Seed>(null)

  return (
    <main className="hc hcx hcx-public">
      <header className="hcx-top">
        <div className="hcx-top-inner">
          <a className="hcx-brand" href="/">
            <span className="hcx-mark" aria-hidden="true">
              k
            </span>
            <span>
              KikiChat <i aria-hidden="true">/</i> <em>Account recovery</em>
            </span>
          </a>
          <a className="hcx-back" href="/">
            <ArrowLeft size={15} aria-hidden="true" /> Back to sign in
          </a>
        </div>
      </header>

      <div className="hcx-body">
        <nav className="hcx-tabs" aria-label="Account recovery sections">
          <button
            type="button"
            className={view === 'report' ? 'is-active' : undefined}
            aria-current={view === 'report' ? 'true' : undefined}
            onClick={() => setView('report')}
          >
            Report an account problem
          </button>
          <button
            type="button"
            className={view === 'track' ? 'is-active' : undefined}
            aria-current={view === 'track' ? 'true' : undefined}
            onClick={() => setView('track')}
          >
            Track a report
          </button>
        </nav>

        <div className="hcx-view" key={view}>
          {view === 'report' ? (
            <HelpReport
              onTrack={(reference, email) => {
                setSeed({ id: Date.now(), reference, email })
                setView('track')
              }}
            />
          ) : (
            <HelpTrack seed={seed} />
          )}
        </div>
      </div>

      <footer className="hcx-foot">
        <span>KikiChat Account Recovery</span>
        <span>We never ask for your password. Reviews take at least 5 days.</span>
      </footer>
    </main>
  )
}
