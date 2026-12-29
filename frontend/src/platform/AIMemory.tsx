import { useEffect, useState } from 'react'

type Memory = { id: string; kind: string; content: string }
type Request = (path: string, init?: RequestInit) => Promise<any>

export function AIMemory({ request }: { request: Request }) {
  const [enabled, setEnabled] = useState(false)
  const [items, setItems] = useState<Memory[]>([])
  const [style, setStyle] = useState('balanced')
  const [error, setError] = useState('')
  const run = async (task: () => Promise<void>) => {
    setError('')
    try { await task() } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.') }
  }
  const load = () => run(async () => { const data = await request('/memory'); setEnabled(data.enabled); setStyle(data.style); setItems(data.memories) })
  const remove = (id = '') => run(async () => { await request('/memory' + (id && '/' + id), { method: 'DELETE' }); setItems((old) => id ? old.filter((m) => m.id !== id) : []) })

  useEffect(() => { void load() }, [])

  return <div style={{ padding: 14, overflowY: 'auto', maxHeight: '45%', borderBottom: '1px solid #f97316' }}>
    <label><input type="checkbox" checked={enabled} onChange={(e) => { const on = e.target.checked; void run(async () => { await request('/memory', { method: 'PUT', body: JSON.stringify({ enabled: on }) }); setEnabled(on) }) }}/> Personalization: let my AI remember useful details</label>
    <p><label>Reply length <select value={style} onChange={(e) => { const next = e.target.value; void run(async () => { await request('/memory', { method: 'PUT', body: JSON.stringify({ style: next }) }); setStyle(next) }) }}><option value="short">Short</option><option value="balanced">Balanced</option><option value="detailed">Detailed</option></select></label></p>
    <p><small>Learns only from what you write to this assistant, never from chats with other people. Starting a new chat keeps saved memories.</small></p>
    {error && <p role="alert">{error}</p>}
    {items.map((m) => <div key={m.id} style={{ display: 'flex', gap: 8, marginBottom: 6 }}><span style={{ flex: 1 }}>{m.content}</span><button type="button" onClick={() => void remove(m.id)}>Delete</button></div>)}
    {items.length ? <button type="button" onClick={() => void remove()}>Delete all</button> : <small>No saved memories.</small>}
  </div>
}
