import { RichText } from '../emoji/RichText'
import { useCallback, useEffect, useState } from 'react'
import { Image as ImageIcon } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { PremiumBadge } from './PremiumBadge'
import { supabase } from '../lib/supabase'
import { go } from './route'
import { asPosts, safeUrl, avatarOf, isVideo, nameOf, onChange, POST_FIELDS, type Post, type Profile } from './data'
import { Empty, FollowButton, PostGrid } from './ui'
import { FollowPanel } from './FollowPanel'
import { ProfileMenu } from './ProfileMenu'
import { MessageButton } from './MessageButton'
import { SavedCollections } from './SavedCollections'
import { SongGrid } from './SongGrid'

/** Your own profile (no username) or anyone else's. */
export function ProfilePage({ me, username, initialTab = 'Posts', onChanged }: {
  me: string; username?: string; initialTab?: string; onChanged: () => Promise<void>
}) {
  const toast = useToast()
  const [profile, setProfile] = useState<Profile | null>()
  const [tab, setTab] = useState(initialTab)
  const [posts, setPosts] = useState<Post[]>([])
  const [saved, setSaved] = useState<Post[]>([])
  const [liked, setLiked] = useState<Post[]>([])
  const [counts, setCounts] = useState({ followers: 0, following: 0 })
  const [followPanel, setFollowPanel] = useState<{ type: 'followers' | 'following' } | null>(null)
  const load = useCallback(async () => {
    const lookup = supabase.from('profiles').select('*')
    const { data: person } = await (username ? lookup.eq('username', username) : lookup.eq('id', me)).maybeSingle()
    setProfile(person)
    if (!person) return
    const mine = person.id === me
    const [postsResult, savedResult, followers, following] = await Promise.all([
      supabase.from('posts').select(POST_FIELDS).eq('user_id', person.id).order('created_at', { ascending: false }),
      mine ? supabase.from('saved_items').select('item_id,item_type,created_at').eq('user_id', me).in('item_type', ['post','video','spotlight']).order('created_at', { ascending: false }) : null,
      supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', person.id),
      supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', person.id),
    ])
    setPosts(asPosts(postsResult.data))
    if (mine) {
      // Loaded after the main posts are already on screen.
      const likes = await supabase.from('likes').select(`posts(${POST_FIELDS})`).eq('user_id', me).order('created_at', { ascending: false }).limit(60)
      setLiked(((likes.data ?? []) as unknown as { posts: Post | null }[]).flatMap((row) => row.posts ?? []))
    }
    if (mine) { const ids = (savedResult?.data ?? []).map((row: any) => row.item_id); if (ids.length) { const savedPosts = await supabase.from('posts').select(POST_FIELDS).in('id', ids); const byId = new Map(asPosts(savedPosts.data).map(post => [post.id, post])); setSaved(ids.flatMap((id: string) => byId.has(id) ? [byId.get(id)!] : [])) } else setSaved([]) }
    setCounts({ followers: followers.count || 0, following: following.count || 0 })
  }, [me, username])
  useEffect(() => { load(); return onChange(load) }, [load])

  if (profile === undefined) return <div className="page narrow"><p className="muted">Loading profile…</p></div>
  if (profile === null) return <div className="page narrow"><Empty title="Profile not found" text="This account may no longer exist." /></div>
  const mine = profile.id === me

  const uploadAvatar = async (file: File) => {
    const path = `${me}/avatar.${file.name.split('.').pop() || 'jpg'}`
    const { error } = await supabase.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type })
    if (error) return toast('error', 'Upload failed. Use a JPG, PNG or WebP image under 5 MB.')
    const publicUrl = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
    // The version query makes the browser fetch the new photo instead of the cached one.
    const { error: updateError } = await supabase.from('profiles').update({ avatar_url: `${publicUrl}?v=${Date.now()}` }).eq('id', me)
    if (updateError) return toast('error', 'Could not save your photo.')
    await Promise.all([load(), onChanged()])
    toast('success', 'Photo updated.')
  }

  const songs = posts.filter((post) => Boolean(post.audio_track_id))
  const tabs = ['Posts', 'Videos', 'Images', ...(mine || songs.length ? ['Songs'] : []), ...(mine ? ['Saved', 'Liked'] : [])]
  const visible = tab === 'Saved' && mine ? saved
    : tab === 'Liked' && mine ? liked
    : tab === 'Videos' ? posts.filter(isVideo)
    : tab === 'Images' ? posts.filter((post) => post.media_type === 'image')
    : tab === 'Songs' ? songs
    : posts
  const showAudioBadge = tab !== 'Images' && tab !== 'Videos'

  return (
    <div className="profile-page">
      <section className={`card profile-card ${tab === 'Liked' ? 'is-liked-view' : ''}`}>
        <header>
          <label className={`profile-avatar ${mine ? 'editable' : ''}`}>
            <img src={avatarOf(profile)} alt="" />
            {mine && (
              <>
                <input className="visually-hidden" type="file" accept="image/*" aria-label="Change profile photo" onChange={(event) => event.target.files?.[0] && uploadAvatar(event.target.files[0])} />
                <span><ImageIcon size={14} /></span>
              </>
            )}
          </label>
          <div className="profile-details">
            <h2>{nameOf(profile)} <PremiumBadge userId={profile.id} /></h2>
            <span>@{profile.username}</span>
            {profile.biography && <p><RichText text={profile.biography}/></p>}
            {safeUrl(profile.website) && <a className="profile-website" href={safeUrl(profile.website)!.href} target="_blank" rel="noreferrer">{safeUrl(profile.website)!.hostname}</a>}
          </div>
          {mine
            ? <button className="secondary-button" onClick={() => go('settings')}>Edit Profile</button>
            : <div className="profile-actions"><FollowButton me={me} userId={profile.id} /><MessageButton me={me} userId={profile.id} /></div>}
          <ProfileMenu key={profile.id} me={me} userId={profile.id} username={profile.username} />
        </header>
        <div className="profile-stats">
          <div><strong>{posts.length}</strong><span>Posts</span></div>
          <div className="clickable" onClick={() => setFollowPanel({ type: 'followers' })}>
            <strong>{counts.followers}</strong><span>Followers</span>
          </div>
          <div className="clickable" onClick={() => setFollowPanel({ type: 'following' })}>
            <strong>{counts.following}</strong><span>Following</span>
          </div>
        </div>
        <nav className="tabs">{tabs.map((name) => (
          <button key={name} className={tab === name ? 'active' : ''} onClick={() => setTab(name)}>{name}</button>
        ))}</nav>
        {tab === 'Saved' && mine && <SavedCollections me={me} />}
        {visible.length
          ? tab === 'Songs' ? <SongGrid posts={visible} /> : <PostGrid posts={visible} showAudioBadge={showAudioBadge} />
          : <Empty title={`No ${tab.toLowerCase()} yet`} />}
      </section>
      {followPanel && profile && (
        <FollowPanel
          me={me}
          profileId={profile.id}
          type={followPanel.type}
          onClose={() => setFollowPanel(null)}
        />
      )}
    </div>
  )
}
