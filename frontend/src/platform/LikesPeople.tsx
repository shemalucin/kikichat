import { createPortal } from 'react-dom'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { X, Heart, Users } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { avatarOf, nameOf, type Profile } from './data'
import { FollowButton } from './ui'
import { MessageButton } from './MessageButton'
import { href } from './route'

type Liker = Profile & { relationshipRank: number }

export function LikesPeople({ postId, me, count }: { postId: string; me: string; count: number }) {
  const [people, setPeople] = useState<Liker[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const { data: likes, error } = await supabase.from('likes').select('user_id, created_at').eq('post_id', postId).order('created_at', { ascending: false })
    if (error) { setLoading(false); return }
    const ids = [...new Set((likes ?? []).map(row => row.user_id))]
    if (!ids.length) { setPeople([]); setLoaded(true); setLoading(false); return }
    const [{ data: profiles }, { data: follows }] = await Promise.all([
      supabase.from('profiles').select('*').in('id', ids),
      supabase.from('follows').select('follower_id,following_id').in('follower_id', [me, ...ids]).in('following_id', [me, ...ids]),
    ])
    const followedByMe = new Set((follows ?? []).filter(row => row.follower_id === me).map(row => row.following_id))
    const followsMe = new Set((follows ?? []).filter(row => row.following_id === me).map(row => row.follower_id))
    const order = new Map(ids.map((id, index) => [id, index]))
    const rank = (id: string) => id === me ? -1 : followedByMe.has(id) && followsMe.has(id) ? 0 : followedByMe.has(id) || followsMe.has(id) ? 1 : 2
    setPeople(((profiles ?? []) as Profile[]).map(person => ({ ...person, relationshipRank: rank(person.id) }))
      .sort((a, b) => a.relationshipRank - b.relationshipRank || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)))
    setLoaded(true)
    setLoading(false)
  }, [postId, me])

  useEffect(() => { void load() }, [load, count])
  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [open])

  const preview = useMemo(() => people.find(person => person.id !== me) ?? people[0], [people, me])
  const label = preview ? `Liked by ${nameOf(preview)}${count > 1 ? ' and others' : ''}` : `Liked by ${count} ${count === 1 ? 'person' : 'people'}`

  return (
    <>
      {count > 0 && (
        <button type="button" className="likes-people-trigger" onClick={() => { setOpen(true); if (!loaded) void load() }} aria-label={`See all ${count} people who liked this post`}>
          <span className="likes-people-avatars">
            {people.slice(0, 3).map(person => <img key={person.id} src={avatarOf(person)} alt="" />)}
            {!people.length && <Heart size={13} />}
          </span>
          <span>{label}</span>
        </button>
      )}
      {open && createPortal(
        <div className="likes-people-shade" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false) }}>
          <section className="likes-people-modal" role="dialog" aria-modal="true" aria-label="People who liked this post">
            <header><div><strong>Likes</strong><small>{count.toLocaleString()} {count === 1 ? 'person' : 'people'}</small></div><button type="button" aria-label="Close likes" onClick={() => setOpen(false)}><X size={20}/></button></header>
            <div className="likes-people-list">
              {loading && !people.length ? <p className="likes-people-empty">Loading people…</p>
                : !people.length ? <p className="likes-people-empty"><Users size={22}/>No likes to show.</p>
                : people.map(person => (
                  <div className="likes-person" key={person.id}>
                    <a href={href('u', person.username)} onClick={() => setOpen(false)} className="likes-person-profile">
                      <img src={avatarOf(person)} alt="" />
                      <span><strong>{nameOf(person)}</strong><small>@{person.username}{person.relationshipRank === 0 ? ' · Friends' : person.relationshipRank === 1 ? ' · Connected' : ''}</small></span>
                    </a>
                    {person.id !== me && <div className="likes-person-actions"><FollowButton me={me} userId={person.id}/><MessageButton me={me} userId={person.id}/></div>}
                  </div>
                ))}
            </div>
          </section>
        </div>, document.body)}
    </>
  )
}
