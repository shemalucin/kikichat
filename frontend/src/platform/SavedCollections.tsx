import { useEffect, useState } from 'react'
import { Bookmark, FolderPlus, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useToast } from '../components/toast-context'
import './saved-collections.css'

type Collection = { id: string; name: string; created_at: string }
export type SavedItemType = 'post' | 'video' | 'spotlight' | 'song'

export async function saveItem(userId: string, itemType: SavedItemType, itemId: string, metadata: Record<string, unknown> = {}) {
  return supabase.from('saved_items').upsert({
    user_id: userId, item_type: itemType, item_id: itemId, metadata
  }, { onConflict: 'user_id,item_type,item_id', ignoreDuplicates: true })
}
export async function unsaveItem(userId: string, itemType: SavedItemType, itemId: string) {
  return supabase.from('saved_items').delete().eq('user_id', userId).eq('item_type', itemType).eq('item_id', itemId)
}

export function SavedCollections({ me }: { me: string }) {
  const toast = useToast()
  const [collections, setCollections] = useState<Collection[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<Collection | null>(null)
  const [busy, setBusy] = useState(false)
  const load = async () => {
    const [{ data, error }, { data: items }] = await Promise.all([
      supabase.from('saved_collections').select('id,name,created_at').eq('user_id', me).order('created_at'),
      supabase.from('saved_items').select('collection_id').eq('user_id', me),
    ])
    if (error) { toast('error', 'Could not load your collections.'); return }
    setCollections(data ?? [])
    setCounts((items ?? []).reduce((all, item) => { const key = item.collection_id || 'saved'; all[key] = (all[key] || 0) + 1; return all }, {} as Record<string, number>))
  }
  useEffect(() => { void load() }, [me])
  const submit = async () => {
    const value = name.trim()
    if (!value) return
    setBusy(true)
    const result = editing
      ? await supabase.from('saved_collections').update({ name: value, updated_at: new Date().toISOString() }).eq('id', editing.id).eq('user_id', me)
      : await supabase.from('saved_collections').insert({ user_id: me, name: value })
    setBusy(false)
    if (result.error) { toast('error', result.error.code === '23505' ? 'A collection with that name already exists.' : 'Could not save the collection.'); return }
    setName(''); setEditing(null); await load(); toast('success', editing ? 'Collection renamed.' : 'Collection created.')
  }
  const remove = async (item: Collection) => {
    if (!window.confirm(`Delete “${item.name}”? Saved items will remain in Saved.`)) return
    const { error } = await supabase.from('saved_collections').delete().eq('id', item.id).eq('user_id', me)
    if (error) toast('error', 'Could not delete this collection.')
    else { await load(); toast('success', 'Collection deleted.') }
  }
  return <section className="saved-collections">
    <header><div><h3>Your collections</h3><p>Organize posts, videos, Spotlight clips and songs.</p></div><span><Bookmark size={17}/>{counts.saved || 0} saved</span></header>
    <form onSubmit={e => { e.preventDefault(); void submit() }} className="saved-collection-create">
      <input aria-label="Collection name" maxLength={48} placeholder="e.g. Favorites, Music, Inspiration" value={name} onChange={e => setName(e.target.value)} />
      <button type="submit" disabled={busy || !name.trim()}>{editing ? 'Save' : <><FolderPlus size={16}/> Create</>}</button>
      {editing && <button type="button" className="saved-cancel" onClick={() => { setEditing(null); setName('') }}>Cancel</button>}
    </form>
    {collections.length ? <div className="saved-collection-grid">{collections.map(item => <article key={item.id}>
      <div className="saved-folder-icon"><Bookmark size={21}/></div><div className="saved-folder-copy"><strong>{item.name}</strong><small>{counts[item.id] || 0} items</small></div>
      <button aria-label={`Rename ${item.name}`} onClick={() => { setEditing(item); setName(item.name) }}><Pencil size={16}/></button>
      <button aria-label={`Delete ${item.name}`} onClick={() => void remove(item)}><Trash2 size={16}/></button>
    </article>)}</div> : <div className="saved-collections-empty"><Bookmark size={25}/><strong>No collections yet</strong><span>Create a collection to organize your saved items.</span></div>}
  </section>
}
