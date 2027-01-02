import { RichText } from '../emoji/RichText'
import { useCallback, useEffect, useState } from 'react'
import { Clapperboard, Grid3X3, Image as ImageIcon } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { PremiumBadge } from './PremiumBadge'
import { supabase } from '../lib/supabase'
import { go } from './route'
import { asPosts, safeUrl, avatarOf, isVideo, nameOf, onChange, POST_FIELDS, type Post, type Profile } from './data'
import { Empty, FollowButton, PostGrid } from './ui'
import { FollowPanel } from './FollowPanel'
import { ProfileMenu } from './ProfileMenu'
import { MessageButton } from './MessageButton'
import { VerifiedName } from './VerifiedBadge'

/** Your own profile (no username) or anyone else's. */
export function ProfilePage({ me, username, initialTab = 'Posts', onChanged }: {
  me: string; username?: string; initialTab?: string; onChanged: () => Promise<void>
}) {
  const toast = useToast()
  const [profile, setProfile] = useState<Profile | null>()
  const [tab, setTab] = useState(initialTab === 'Videos' ? 'Videos' : 'Posts')
  const [posts, setPosts] = useState<Post[]>([])
  const [counts, setCounts] = useState({ followers: 0, following: 0 })
  const [hasActiveStory, setHasActiveStory] = useState(false)
  const [followPanel, setFollowPanel] = useState<{ type: 'followers' | 'following' } | null>(null)
  const load = useCallback(async () => {
    const lookup = supabase.from('profiles').select('*')
    const { data: person } = await (username ? lookup.eq('username', username) : lookup.eq('id', me)).maybeSingle()
    setProfile(person)
    if (!person) return
    const [postsResult, followers, following, activeStory] = await Promise.all([
      supabase.from('posts').select(POST_FIELDS).eq('user_id', person.id).order('created_at', { ascending: false }),
      supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', person.id),
      supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', person.id),
      supabase.from('stories').select('id', { count: 'exact', head: true }).eq('user_id', person.id).gt('expires_at', new Date().toISOString()),
    ])
    setPosts(asPosts(postsResult.data))
    setCounts({ followers: followers.count || 0, following: following.count || 0 })
    setHasActiveStory((activeStory.count ?? 0) > 0)
  }, [me, username])
  useEffect(() => { load(); return onChange(load) }, [load])

  if (profile === undefined) return <div className="page narrow"><p className="muted">Loading profile…</p></div>
  if (profile === null) return <div className="page narrow"><Empty title="Profile not found" text="This account may no longer exist." /></div>

  const mine = profile.id === me

  const uploadAvatar = async (file: File) => {
    const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1] || 'jpg'
    const path = `${me}/avatar-${Date.now()}-${crypto.randomUUID()}.${extension}`
    const upload = await supabase.storage.from('avatars').upload(path, file, {
      cacheControl: '3600', contentType: file.type, upsert: false,
    })
    if (upload.error) return toast('error', upload.error.message || 'Could not upload your profile photo.')
    const publicUrl = supabase.storage.from('avatars').getPublicUrl(upload.data.path).data.publicUrl + `?v=${Date.now()}`
    const { error: updateError } = await supabase.from('profiles').update({ avatar_url: publicUrl }).eq('id', me)
    if (updateError) return toast('error', 'Could not save your photo.')
    await Promise.all([load(), onChanged()])
    toast('success', 'Photo updated.')
  }

  const visible = tab === 'Videos' ? posts.filter(isVideo) : posts

  return (
    <div className="profile-page">
      <section className="profile-card">
        <header>
          <label className={`profile-avatar ${mine ? 'editable' : ''} ${hasActiveStory ? 'has-active-story' : ''}`}>
            <img src={avatarOf(profile)} alt="" />
            {mine && (
              <>
                <input className="visually-hidden" type="file" accept="image/*" aria-label="Change profile photo" onChange={(event) => event.target.files?.[0] && uploadAvatar(event.target.files[0])} />
                <span><ImageIcon size={14} /></span>
              </>
            )}
          </label>
          <div className="profile-details">
            <h2><VerifiedName userId={profile.id} wrap>{nameOf(profile)}</VerifiedName> <PremiumBadge userId={profile.id} /></h2>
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
        <nav className="profile-tabs" aria-label="Profile content" role="tablist">
          <button type="button" role="tab" aria-label="Posts" aria-selected={tab === 'Posts'} title="Posts" className={tab === 'Posts' ? 'active' : ''} onClick={() => setTab('Posts')}><Grid3X3 size={21} strokeWidth={2.4} /></button>
          <button type="button" role="tab" aria-label="Videos" aria-selected={tab === 'Videos'} title="Videos" className={tab === 'Videos' ? 'active' : ''} onClick={() => setTab('Videos')}><Clapperboard size={21} strokeWidth={2.4} /></button>
        </nav>
        {visible.length ? <PostGrid posts={visible} /> : <Empty title={`No ${tab.toLowerCase()} yet`} />}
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
