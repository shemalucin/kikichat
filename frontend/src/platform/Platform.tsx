import { InstallButton } from '../components/InstallButton'
import { usePresence } from './presence'
import { lazy, Suspense } from 'react'
import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Bell, ChevronRight, Home, MessageCircle, Plus, Search, Settings as Gear, Sparkles, User } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { avatarOf, type Profile } from './data'
import { HomeFeed } from './HomeFeed'
import { PostModal } from './PostModal'
import { ProfilePage } from './ProfilePage'
import { go, href, useRoute } from './route'
import { SearchBox, SearchPage } from './Search'
import { Onboarding } from './Onboarding'
import { HeaderMenu } from './HeaderMenu'
import './platform.css'

const ChatPage = lazy(() => import('./ChatPage').then((m) => ({ default: m.ChatPage })))
const Settings = lazy(() => import('./Settings').then((m) => ({ default: m.Settings })))
const Spotlight = lazy(() => import('./Spotlight').then((m) => ({ default: m.Spotlight })))
const NotificationsPage = lazy(() => import('./NotificationsPage').then((m) => ({ default: m.NotificationsPage })))
const CreatePost = lazy(() => import('./CreatePost').then((m) => ({ default: m.CreatePost })))

const NAV = [
  { name: 'Home', page: 'home', icon: Home },
  { name: 'Chat', page: 'chat', icon: MessageCircle, hasPreview: true },
  { name: 'Post', page: 'create', icon: Plus },
  { name: 'Spotlight', page: 'spotlight', icon: Sparkles },
  { name: 'Profile', page: 'profile', icon: User },
  { name: 'Settings', page: 'settings', icon: Gear },
]

export function Platform({ session }: { session: Session }) {
  const me = session.user.id
  const toast = useToast()
  const { route, base } = useRoute()
  usePresence(me)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [unreadCount, setUnreadCount] = useState(0)

  const loadProfile = useCallback(async () => {
    const { data } = await supabase.from('profiles').select('*').eq('id', me).maybeSingle()
    setProfile(data)
  }, [me])

  const loadUnreadCount = useCallback(async () => {
    const { count } = await supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('recipient_id', me)
      .eq('read', false)
    setUnreadCount(count || 0)
  }, [me])

  useEffect(() => {
    loadProfile()
    loadUnreadCount()
    const channel = supabase.channel('unread-count')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${me}` }, loadUnreadCount)
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [loadProfile, loadUnreadCount, me])
  useEffect(() => { window.scrollTo(0, 0) }, [base.page, base.arg])

  const logout = async () => {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) toast('error', 'Could not sign out. Try again.')
    else toast('success', 'Signed out.')
  }

  return (
    <div className="platform">
      <header className="topbar">
        <a className="brand" href={href('')}><span className="brand-mark"><img src="/logo.png" alt="Kiki" /></span><span>Kiki<span>Chat</span></span></a>
        <div className="topbar-search">{base.page !== 'search' && <SearchBox />}</div>
        <div className="header-actions">
          <button className="icon-button search-toggle" aria-label="Search" onClick={() => go('search')}><Search size={21} /></button>
          <button className="icon-button" aria-label="Notifications" onClick={() => go('notifications')}>
            <Bell size={21} />
            {unreadCount > 0 && <i className="dot">{unreadCount > 9 ? '9+' : unreadCount}</i>}
          </button>
          <a href={href('profile')} aria-label="Your profile"><img src={avatarOf(profile)} alt="" /></a>
          <span className="header-install"><InstallButton /></span>
          <HeaderMenu onLogout={logout} />
        </div>
      </header>
      <Onboarding me={me} />
      <aside className="sidebar">
        <nav>
          {NAV.map(({ name, page, icon: Icon, hasPreview }) => (
            <div key={page} className={`nav-${page} ${hasPreview ? 'sidebar-chat-wrap' : ''}`}>
              <button className={base.page === page ? 'active' : ''} title={name} aria-current={base.page === page ? 'page' : undefined} onClick={() => go(page)}>
                <Icon size={23} /><span>{name}</span>
              </button>
            </div>
          ))}
        </nav>
        <div className="sidebar-notice">
          <button className={base.page === 'notifications' ? 'active' : ''} aria-label="Notifications" title="Notifications" onClick={() => go('notifications')}>
            <Bell size={23} /><span>Notifications</span>
            {unreadCount > 0 && <i className="dot" />}
          </button>
        </div>
        <div className="sidebar-bottom">
          <div className="earn-card">
            <Sparkles size={22} />
            <strong>Spotlight</strong>
            <span>Discover trending Reels from the community</span>
            <button onClick={() => go('spotlight')}>Explore <ChevronRight size={14} /></button>
          </div>
          <InstallButton />
        </div>
      </aside>
      <main className="main-content">
        <Suspense fallback={<p className="muted page">Loading…</p>}>
        {base.page === 'search' ? <SearchPage query={base.arg} me={me} />
          : base.page === 'create' ? <CreatePost key={base.arg} me={me} initial={base.arg} />
          : base.page === 'chat' ? <ChatPage me={me} open={base.arg} />
          : base.page === 'spotlight' ? <Spotlight me={me} />
          : base.page === 'notifications' ? <NotificationsPage me={me} />
          : base.page === 'profile' ? <ProfilePage key={`me-${base.arg}`} me={me} initialTab={base.arg || 'Posts'} onChanged={loadProfile} />
          : base.page === 'settings' ? <Settings me={me} email={session.user.email ?? ''} profile={profile} onChanged={loadProfile} />
          : base.page === 'u' ? <ProfilePage key={base.arg} me={me} username={base.arg} onChanged={loadProfile} />
          : <HomeFeed me={me} profile={profile} />}
        </Suspense>
      </main>
      {route.page === 'p' && <PostModal key={route.arg} id={route.arg} me={me} />}
    </div>
  )
}

