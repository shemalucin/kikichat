import { InstallButton } from '../components/InstallButton'
import { API_URL } from '../config'
import { usePresence } from './presence'
import { lazy, Suspense } from 'react'
import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ChevronRight, Heart, Home, MessageCircle, Plus, Search, Settings as Gear, ShieldCheck, Sparkles, User } from 'lucide-react'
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
import { useUnreadTotal } from './unread'
import { useActivityBadge } from './activity'
import './platform.css'

const ChatPage = lazy(() => import('./ChatPage').then((m) => ({ default: m.ChatPage })))
const Settings = lazy(() => import('./Settings').then((m) => ({ default: m.Settings })))
const Spotlight = lazy(() => import('./Spotlight').then((m) => ({ default: m.Spotlight })))
const NotificationsPage = lazy(() => import('./NotificationsPage').then((m) => ({ default: m.NotificationsPage })))
const AdminDashboard = lazy(() => import('./AdminDashboard').then((m) => ({ default: m.AdminDashboard })))
const HelpCenter = lazy(() => import('./HelpCenter').then((m) => ({ default: m.HelpCenter })))
const CreatePost = lazy(() => import('./CreatePost').then((m) => ({ default: m.CreatePost })))

const NAV = [
  { name: 'Home', page: 'home', icon: Home },
  { name: 'Chat', page: 'chat', icon: MessageCircle, hasPreview: true },
  { name: 'Notifications', page: 'notifications', icon: Heart },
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
  const unreadChats = useUnreadTotal(me)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [adminAccess, setAdminAccess] = useState(false)
  const [showAdminChoice, setShowAdminChoice] = useState(false)
  const unreadActivity = useActivityBadge(me)
  const badges: Record<string, { count: number; what: string }> = {
    chat: { count: unreadChats, what: 'messages' },
    notifications: { count: unreadActivity, what: 'notifications' },
  }

  const loadProfile = useCallback(async () => {
    const { data } = await supabase.from('profiles').select('*').eq('id', me).maybeSingle()
    setProfile(data)
  }, [me])

  useEffect(() => { loadProfile() }, [loadProfile])
  useEffect(() => {
    let live = true
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return
      try {
        const response = await fetch(API_URL + '/api/admin/me', { headers: { Authorization: 'Bearer ' + data.session.access_token } })
        const result = await response.json().catch(() => null)
        if (!live || !response.ok || !result?.admin) return
        setAdminAccess(true)
        const key = 'kikichat.admin-choice.' + me
        if (!sessionStorage.getItem(key)) setShowAdminChoice(true)
      } catch { /* Keep admin navigation hidden when the service is unavailable. */ }
    })
    return () => { live = false }
  }, [me])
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
          <button className="icon-button header-activity" aria-label={unreadActivity ? `Notifications, ${unreadActivity} unread` : 'Notifications'} onClick={() => go('notifications')}>
            <Heart size={21} />
            {unreadActivity > 0 && <b className="nav-badge" aria-hidden="true">{unreadActivity > 99 ? '99+' : unreadActivity}</b>}
          </button>
          <a href={href('profile')} aria-label="Your profile"><img src={avatarOf(profile)} alt="" /></a>
          <span className="header-install"><InstallButton /></span>
          <HeaderMenu onLogout={logout} admin={adminAccess} />
        </div>
      </header>
      <Onboarding me={me} />
      <aside className="sidebar">
        <nav>
          {NAV.map(({ name, page, icon: Icon, hasPreview }) => (
            <div key={page} className={`nav-${page} ${hasPreview ? 'sidebar-chat-wrap' : ''}`}>
              <button className={base.page === page ? 'active' : ''} title={name} aria-current={base.page === page ? 'page' : undefined} onClick={() => go(page)}>
                {badges[page] ? <i className="nav-icon"><Icon size={23} />{badges[page].count > 0 && <b className="nav-badge" aria-label={`${badges[page].count} unread ${badges[page].what}`}>{badges[page].count > 99 ? '99+' : badges[page].count}</b>}</i> : <Icon size={23} />}<span>{name}</span>
              </button>
            </div>
          ))}
          {adminAccess && <div className="nav-admin"><button className={base.page === 'admin' ? 'active' : ''} onClick={() => go('admin')}><ShieldCheck size={23}/><span>Admin Panel</span></button></div>}
        </nav>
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
        {base.page === 'admin' && adminAccess ? <AdminDashboard onWebsite={() => go('home')} />
          : base.page === 'help' ? <HelpCenter onBack={() => go('settings')} />
          : base.page === 'search' ? <SearchPage query={base.arg} me={me} />
          : base.page === 'create' ? <CreatePost key={base.arg} me={me} initial={base.arg} />
          : base.page === 'chat' ? <ChatPage me={me} open={base.arg} />
          : base.page === 'spotlight' ? <Spotlight me={me} />
          : base.page === 'notifications' ? <NotificationsPage me={me} active={route.page !== 'p'} />
          : base.page === 'profile' ? <ProfilePage key={`me-${base.arg}`} me={me} initialTab={base.arg || 'Posts'} onChanged={loadProfile} />
          : base.page === 'settings' ? <Settings me={me} email={session.user.email ?? ''} profile={profile} onChanged={loadProfile} />
          : base.page === 'u' ? <ProfilePage key={base.arg} me={me} username={base.arg} onChanged={loadProfile} />
          : <HomeFeed me={me} profile={profile} />}
        </Suspense>
      </main>
      {route.page === 'p' && <PostModal key={route.arg} id={route.arg.split('~')[0]} focus={route.arg.split('~')[1]} me={me} />}
      {showAdminChoice && <div className="admin-choice-backdrop" role="dialog" aria-modal="true" aria-labelledby="admin-choice-title"><section className="admin-choice-card"><span className="admin-choice-mark"><ShieldCheck size={26}/></span><h2 id="admin-choice-title">Welcome, KikiChat Admin</h2><p>Choose where you want to continue.</p><button onClick={() => { sessionStorage.setItem('kikichat.admin-choice.' + me, 'seen'); setShowAdminChoice(false); go('home') }}>Go to Website</button><button className="primary" onClick={() => { sessionStorage.setItem('kikichat.admin-choice.' + me, 'seen'); setShowAdminChoice(false); go('admin') }}>Go to Admin Panel</button></section></div>}
    </div>
  )
}

