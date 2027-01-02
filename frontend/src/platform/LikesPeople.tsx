import { createPortal } from 'react-dom'
import { useCallback, useEffect, useState } from 'react'
import { X, Heart, Users, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { avatarOf, nameOf, type Profile } from './data'
import { FollowButton } from './ui'
import { MessageButton } from './MessageButton'
import { href } from './route'
import { VerifiedName } from './VerifiedBadge'

type Liker = Profile & { relationshipRank: number }
type LikeJoin = { user_id: string; profiles: Profile | Profile[] | null }

const joinedProfile = (row: LikeJoin) => Array.isArray(row.profiles) ? row.profiles[0] ?? null : row.profiles

function orderByRelationship(profiles: Profile[], ids: string[], follows: { follower_id: string; following_id: string }[], me: string): Liker[] {
  const followedByMe = new Set(follows.filter(row => row.follower_id === me).map(row => row.following_id))
  const followsMe = new Set(follows.filter(row => row.following_id === me).map(row => row.follower_id))
  const order = new Map(ids.map((id, index) => [id, index]))
  const rank = (id: string) => id === me ? -1 : followedByMe.has(id) && followsMe.has(id) ? 0 : followedByMe.has(id) || followsMe.has(id) ? 1 : 2
  return profiles.map(person => ({ ...person, relationshipRank: rank(person.id) }))
    .sort((a, b) => a.relationshipRank - b.relationshipRank || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
}

const LIKE_PROFILE_FIELDS = 'id,username,full_name,biography,avatar_url,website'

export function LikesPeople({ postId, me, count }: { postId: string; me: string; count: number }) {
  const [previewPeople, setPreviewPeople] = useState<Liker[]>([])
  const [people, setPeople] = useState<Liker[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)

  // The feed only needs a small preview. Load at most eight joined profiles,
  // rather than downloading every liker and issuing three queries for every card.
  useEffect(() => {
    let live = true
    if (!count) {
      setPreviewPeople([])
      return () => { live = false }
    }
    const loadPreview = async () => {
      const { data, error } = await supabase.from('likes')
        .select(`user_id,profiles!likes_user_id_fkey(${LIKE_PROFILE_FIELDS})`)
        .eq('post_id', postId).order('created_at', { ascending: false }).limit(8)
      if (error || !live) return
      const rows = (data ?? []) as unknown as LikeJoin[]
      const ids = [...new Set(rows.map(row => row.user_id))]
      const profiles = rows.map(joinedProfile).filter((person): person is Profile => Boolean(person))
      const followResult = ids.length
        ? await supabase.from('follows').select('follower_id,following_id')
            .in('follower_id', [me, ...ids]).in('following_id', [me, ...ids])
        : { data: [], error: null }
      if (!live || followResult.error) return
      setPreviewPeople(orderByRelationship(profiles, ids, followResult.data ?? [], me))
    }
    void loadPreview()
    return () => { live = false }
  }, [postId, me, count])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(false)
    const { data, error } = await supabase.from('likes')
      .select(`user_id,profiles!likes_user_id_fkey(${LIKE_PROFILE_FIELDS})`)
      .eq('post_id', postId).order('created_at', { ascending: false })
    if (error) {
      setLoadError(true)
      setLoading(false)
      return
    }
    const rows = (data ?? []) as unknown as LikeJoin[]
    const ids = [...new Set(rows.map(row => row.user_id))]
    const profiles = rows.map(joinedProfile).filter((person): person is Profile => Boolean(person))
    const followResult = ids.length
      ? await supabase.from('follows').select('follower_id,following_id')
          .in('follower_id', [me, ...ids]).in('following_id', [me, ...ids])
      : { data: [], error: null }
    if (followResult.error) {
      setLoadError(true)
      setLoading(false)
      return
    }
    setPeople(orderByRelationship(profiles, ids, followResult.data ?? [], me))
    setLoading(false)
  }, [postId, me])

  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [open])

  const preview = previewPeople.find(person => person.id !== me) ?? previewPeople[0]
  const label = preview
    ? preview.id === me ? 'Liked by you' : `Liked by ${nameOf(preview)}${count > 1 ? ' and others' : ''}`
    : `Liked by ${count.toLocaleString()} ${count === 1 ? 'person' : 'people'}`

  return (
    <>
      {count > 0 && (
        <button type="button" className="likes-people-trigger" onClick={() => { setOpen(true); void load() }} aria-label={`See all ${count} people who liked this post`}>
          <span className="likes-people-avatars">
            {previewPeople.slice(0, 3).map(person => <img key={person.id} src={avatarOf(person)} alt="" />)}
            {!previewPeople.length && <Heart size={13} />}
          </span>
          <span>{label}</span>
        </button>
      )}
      {open && createPortal(
        <div className="likes-people-shade" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false) }}>
          <section className="likes-people-modal" role="dialog" aria-modal="true" aria-label="People who liked this post">
            <header><div><strong>Likes</strong><small>{count.toLocaleString()} {count === 1 ? 'person' : 'people'}</small></div><button type="button" aria-label="Close likes" onClick={() => setOpen(false)}><X size={20}/></button></header>
            <div className="likes-people-list">
              {loading ? <p className="likes-people-empty">Loading people…</p>
                : loadError ? <div className="likes-people-empty"><button type="button" onClick={() => void load()}><RefreshCw size={15}/> Try again</button></div>
                : !people.length ? <p className="likes-people-empty"><Users size={22}/>No likes to show.</p>
                : people.map(person => (
                  <div className="likes-person" key={person.id}>
                    <a href={href('u', person.username)} onClick={() => setOpen(false)} className="likes-person-profile">
                      <img src={avatarOf(person)} alt="" />
                      <span><strong><VerifiedName userId={person.id}>{nameOf(person)}</VerifiedName></strong><small>@{person.username}{person.relationshipRank === 0 ? ' · Friends' : person.relationshipRank === 1 ? ' · Connected' : ''}</small></span>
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
