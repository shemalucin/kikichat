/** Holds the Settings layout while its code and the profile load. */
export function SettingsSkeleton({ failed, onRetry }: { failed?: boolean; onRetry?: () => void }) {
  const lines = (count: number) => Array.from({ length: count }, (_, i) => <i className="st-skel" key={i} />)
  return (
    <div className="settings settings-v3" aria-busy={!failed}>
      <div className="st-side"><div className="st-side-head">{lines(2)}</div><div className="st-nav st-skel-list">{lines(7)}</div></div>
      <div className="st-panel">
        <div className="st-panel-body st-skel-list">
          {failed
            ? <div role="alert"><p>Could not load your settings. Check your connection and try again.</p><button type="button" className="st-btn st-btn--primary" onClick={onRetry}>Try again</button></div>
            : <><p className="visually-hidden" role="status">Loading settings…</p>{lines(6)}</>}
        </div>
      </div>
    </div>
  )
}
