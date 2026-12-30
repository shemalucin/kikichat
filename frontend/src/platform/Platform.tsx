import { API_URL, fetchWithRetry } from '../config'
import { usePresence } from './presence'
import { lazy, Suspense } from 'react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { BarChart3, Bell, ChevronRight, Compass, FileText, Home, MessageCircle, Plus, Search, Settings as Gear, Users, ShieldCheck, Sparkles, User, LifeBuoy } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { avatarOf, type Profile } from './data'
import { go, href, useRoute } from './route'
import { SearchBox } from './SearchBox'
import { Onboarding } from './Onboarding'
import { HeaderMenu } from './HeaderMenu'
import { SidebarMoreMenu } from './SidebarMoreMenu'
import { HeaderNotifications } from './HeaderNotifications'
import { useUnreadTotal } from './unread'
import { useActivityBadge } from './activity'
import { getPrefs, setPrefs, usePrefs } from './prefs'
import { translate } from './i18n'
import './platform.css'
import './refined-ui.css'
import './platform-completion.css'
import './black-orange.css'

const LegalPage = lazy(() => import('./LegalPage').then((m) => ({ default: m.LegalPage })))
const HomeFeed = lazy(() => import('./HomeFeed').then((m) => ({ default: m.HomeFeed })))
const PostModal = lazy(() => import('./PostModal').then((m) => ({ default: m.PostModal })))
const ProfilePage = lazy(() => import('./ProfilePage').then((m) => ({ default: m.ProfilePage })))
const SearchPage = lazy(() => import('./Search').then((m) => ({ default: m.SearchPage })))
const ChatPage = lazy(() => import('./ChatPage').then((m) => ({ default: m.ChatPage })))
const GroupChatPage = lazy(() => import('./GroupChatPage').then((m) => ({ default: m.GroupChatPage })))
const Settings = lazy(() => import('./Settings').then((m) => ({ default: m.Settings })))
const Spotlight = lazy(() => import('./Spotlight').then((m) => ({ default: m.Spotlight })))
const NotificationsPage = lazy(() => import('./NotificationsPage').then((m) => ({ default: m.NotificationsPage })))
const AdminDashboard = lazy(() => import('./AdminDashboard').then((m) => ({ default: m.AdminDashboard })))
const CreatePost = lazy(() => import('./CreatePost').then((m) => ({ default: m.CreatePost })))
const CreatorInsights = lazy(() => import('./CreatorInsights').then((m) => ({ default: m.CreatorInsights })))
const ExplorePage = lazy(() => import('./ExplorePage').then((m) => ({ default: m.ExplorePage })))
const DraftsPage = lazy(() => import('./DraftsPage').then((m) => ({ default: m.DraftsPage })))
const HelpCenterPage = lazy(() => import('./HelpCenterPage').then((m) => ({ default: m.HelpCenterPage })))

const NAV_GROUPS = [
  { label: 'MAIN', items: [
    { name: 'Home', page: 'home', icon: Home },
    { name: 'Explore', page: 'explore', icon: Compass },
    { name: 'Chat', page: 'chat', icon: MessageCircle, hasPreview: true },
    { name: 'Groups', page: 'groups', icon: Users },
    { name: 'Notifications', page: 'notifications', icon: Bell },
  ] },
  { label: 'CREATE & DISCOVER', items: [
    { name: 'Post', page: 'create', icon: Plus },
    { name: 'Spotlight', page: 'spotlight', icon: Sparkles },
  ] },
  { label: 'CREATOR TOOLS', items: [
    { name: 'Dashboard', page: 'insights', icon: BarChart3 },
    { name: 'Drafts', page: 'drafts', icon: FileText },
  ] },
  { label: 'YOUR ACCOUNT', items: [
    { name: 'Profile', page: 'profile', icon: User },
    { name: 'Settings', page: 'settings', icon: Gear },
  ] },
  { label: 'SUPPORT', items: [
    { name: 'Help Center', page: 'help', icon: LifeBuoy },
  ] },
]

export function Platform({ session }: { session: Session }) {
  const me = session.user.id
  const toast = useToast()
  const { route, base } = useRoute()
  const isHelpCenter = base.page === 'help'
  const prefs = usePrefs()
  const t = (value: string) => translate(value, prefs.language)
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
    void supabase.from('user_settings').select('theme,language,reduce_motion,text_scale,autoplay_videos,accent_color,feed_width').eq('user_id', me).maybeSingle().then(({ data }) => {
      if (!live || !data) return
      setPrefs({ ...getPrefs(), theme: data.theme ?? 'dark', language: data.language ?? getPrefs().language,
        motion: !(data.reduce_motion ?? false), text: data.text_scale ?? 'normal', autoplay: data.autoplay_videos ?? true,
        accent: data.accent_color ?? 'orange', feed: data.feed_width ?? 'standard' })
    })
    return () => { live = false }
  }, [me])
  useEffect(() => {
    let live = true
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return
      try {
        const response = await fetchWithRetry(API_URL + '/api/admin/me', { headers: { Authorization: 'Bearer ' + data.session.access_token } })
        const result = await response.json().catch(() => null)
        if (!live || !response.ok || !result?.admin) return
        setAdminAccess(true)
        const key = 'kikichat.admin-choice.' + me
        if (!sessionStorage.getItem(key)) setShowAdminChoice(true)
      } catch { /* Keep admin navigation hidden when the service is unavailable. */ }
    })
    return () => { live = false }
  }, [me])
  // Home stays mounted after the first visit, so its images and videos are not loaded again.
  const isHome = !['help', 'terms', 'privacy', 'search', 'create', 'chat', 'groups', 'spotlight', 'insights', 'explore', 'drafts', 'notifications', 'profile', 'settings', 'u'].includes(base.page) && !(base.page === 'admin' && adminAccess)
  const homeSeen = useRef(false)
  const homeScroll = useRef(0)
  if (isHome) homeSeen.current = true
  useLayoutEffect(() => {
    window.scrollTo(0, isHome ? homeScroll.current : 0)
    if (!isHome) return
    const remember = () => { homeScroll.current = window.scrollY }
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [isHome, base.page, base.arg])

  const logout = async () => {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) toast('error', 'Could not sign out. Try again.')
    else toast('success', 'Signed out.')
  }

  return (
    <div className="platform">
      {!isHelpCenter && <header className="topbar">
        <a className="brand" href={href('')}><span className="brand-mark"><img src="/logo.png" alt="Kiki" /></span><span>Kiki<span>Chat</span></span></a>
        <div className="topbar-search">{base.page !== 'search' && <SearchBox />}</div>
        <div className="header-actions">
          <button className="icon-button search-toggle" aria-label="Search" onClick={() => go('search')}><Search size={21} /></button>
          <HeaderNotifications me={me} count={unreadActivity} />
          <a href={href('profile')} aria-label="Your profile"><img src={avatarOf(profile)} alt="" /></a>
          <HeaderMenu onLogout={logout} admin={adminAccess} />
        </div>
      </header>}
      {!isHelpCenter && <><Onboarding me={me} />
      <aside className="sidebar">
        <nav>
          {NAV_GROUPS.map((group) => (
            <section className="sidebar-nav-group" key={group.label} aria-label={group.label}>
              <h2 className="sidebar-group-label">{group.label}</h2>
              {group.items.map(({ name, page, icon: Icon, hasPreview }) => (
                <div key={page} className={`nav-${page} ${hasPreview ? 'sidebar-chat-wrap' : ''}`}>
                  <button className={base.page === page ? 'active' : ''} title={t(name)} aria-current={base.page === page ? 'page' : undefined} onClick={() => go(page)}>
                    {badges[page] ? <i className="nav-icon"><Icon size={23} />{badges[page].count > 0 && <b className="nav-badge" aria-label={`${badges[page].count} unread ${badges[page].what}`}>{badges[page].count > 99 ? '99+' : badges[page].count}</b>}</i> : <Icon size={23} />}<span>{t(name)}</span>
                  </button>
                </div>
              ))}
            </section>
          ))}
          {adminAccess && <div className="nav-admin"><button className={base.page === 'admin' ? 'active' : ''} onClick={() => go('admin')}><ShieldCheck size={23}/><span>Admin Panel</span></button></div>}
        </nav>
        <div className="sidebar-bottom">
          <SidebarMoreMenu onLogout={logout} />
          <div className="earn-card">
            <Sparkles size={22} />
            <strong>Spotlight</strong>
            <span>Discover trending Reels from the community</span>
            <button onClick={() => go('spotlight')}>Explore <ChevronRight size={14} /></button>
          </div>
        </div>
      </aside></>}
      <main className="main-content">
        <Suspense fallback={<p className="muted page">Loading…</p>}>
        {base.page === 'help' ? <HelpCenterPage />
          : base.page === 'terms' ? <LegalPage kind="terms" />
          : base.page === 'privacy' ? <LegalPage kind="privacy" />
          : base.page === 'admin' && adminAccess ? <AdminDashboard onWebsite={() => go('home')} />
          : base.page === 'search' ? <SearchPage query={base.arg} me={me} />
          : base.page === 'create' ? <CreatePost key={base.arg} me={me} initial={base.arg} />
          : base.page === 'chat' ? <ChatPage me={me} open={base.arg} />
          : base.page === 'groups' ? <GroupChatPage me={me} />
          : base.page === 'spotlight' ? <Spotlight me={me} />
          : base.page === 'insights' ? <CreatorInsights />
          : base.page === 'explore' ? <ExplorePage me={me} />
          : base.page === 'drafts' ? <DraftsPage />
          : base.page === 'notifications' ? <NotificationsPage me={me} active={route.page !== 'p'} />
          : base.page === 'profile' ? <ProfilePage key={`me-${base.arg}`} me={me} initialTab={base.arg || 'Posts'} onChanged={loadProfile} />
          : base.page === 'settings' ? <Settings me={me} email={session.user.email ?? ''} profile={profile} onChanged={loadProfile} />
          : base.page === 'u' ? <ProfilePage key={base.arg} me={me} username={base.arg} onChanged={loadProfile} />
          : null}
        </Suspense>
        {homeSeen.current && <div hidden={!isHome}><Suspense fallback={null}><HomeFeed me={me} profile={profile} /></Suspense></div>}
      </main>
      {route.page === 'p' && <PostModal key={route.arg} id={route.arg.split('~')[0]} focus={route.arg.split('~')[1]} me={me} />}
      {showAdminChoice && <div className="admin-choice-backdrop" role="dialog" aria-modal="true" aria-labelledby="admin-choice-title"><section className="admin-choice-card"><span className="admin-choice-mark"><ShieldCheck size={26}/></span><h2 id="admin-choice-title">Welcome, KikiChat Admin</h2><p>Choose where you want to continue.</p><button onClick={() => { sessionStorage.setItem('kikichat.admin-choice.' + me, 'seen'); setShowAdminChoice(false); go('home') }}>Go to Website</button><button className="primary" onClick={() => { sessionStorage.setItem('kikichat.admin-choice.' + me, 'seen'); setShowAdminChoice(false); go('admin') }}>Go to Admin Panel</button></section></div>}
    </div>
  )
}

