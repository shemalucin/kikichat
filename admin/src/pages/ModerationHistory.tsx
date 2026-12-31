import { api } from '../api'
import { Badge, Empty, formatDateTime, Loading, Modal, Notice, useLoad } from '../ui'

type Event = { id: string; kind: 'action' | 'violation' | 'appeal'; at: string; title: string; detail: string; by: string }
type Target = { id: string; username: string; full_name?: string | null; account_status?: string; moderation_note?: string | null }

const TONE = { action: 'accent', violation: 'bad', appeal: 'info' } as const

/** Every administrator action, recorded violation and appeal for one account, newest first. */
export function HistoryModal({ user, onClose }: { user: Target; onClose: () => void }) {
  const { data, loading, error } = useLoad(() => api<{ events: Event[] }>(`/api/admin/panel/users/${user.id}/history`), [user.id])
  return (
    <Modal title={`Moderation history · @${user.username}`} onClose={onClose}>
      {error && <Notice tone="bad">{error}</Notice>}
      {user.moderation_note && <Notice>Current note: {user.moderation_note}</Notice>}
      {loading && !data ? <Loading /> : !data?.events.length ? <Empty title="No moderation history" text="No administrator actions, violations or appeals are recorded for this account." /> : (
        <div className="timeline">
          {data.events.map((event) => (
            <div key={event.id}>
              <div className="spread">
                <span className="inline-actions"><Badge tone={TONE[event.kind]}>{event.kind}</Badge><strong style={{ textTransform: 'capitalize' }}>{event.title}</strong></span>
                <span className="muted small nowrap">{formatDateTime(event.at)}</span>
              </div>
              {event.detail && <p className="muted small" style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{event.detail}</p>}
              <span className="muted small">by {event.by}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}
