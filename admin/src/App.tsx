import { useEffect, useState, type ComponentType } from 'react'
import {
  Activity, BadgeCheck, Ban, DatabaseBackup, FileText, Flag, KeyRound, LifeBuoy, Lock, LogOut,
  Megaphone, Settings as SettingsIcon, ShieldAlert, ShieldCheck, TrendingUp, Users, Wallet,
} from 'lucide-react'
import { API_URL, api, currentAdmin, isSignedIn, login, logout, onAuthChange, updateCachedAdmin, type Admin, type Permission } from './api'
import { AccountPage } from './pages/Account'
import { AccountSafetyPage } from './pages/AccountSafety'
import { AnnouncementsPage } from './pages/Announcements'
import { ContentPage } from './pages/Content'
import { DashboardPage } from './pages/Dashboard'
import { LogsPage } from './pages/Logs'
import { MonetizationPage } from './pages/Monetization'
import { ReportsPage } from './pages/Reports'
import { RolesPage } from './pages/Roles'
import { SecurityPage } from './pages/Security'
import { SettingsPage } from './pages/Settings'
import { SupportPage } from './pages/Support'
import { SystemPage } from './pages/System'
import { TrendingPage } from './pages/Trending'
import { UsersPage } from './pages/Users'
import { VerificationPage } from './pages/Verification'
import { Badge, Loading, Notice, message } from './ui'

type Route = { key: string; label: string; icon: ComponentType<{ size?: number }>; permission: Permission | null; group: string; component: ComponentType }

/** The 15 administration modules plus the admin's own account. */
const ROUTES: Route[] = [
  { key: 'dashboard', label: 'Dashboard & Analytics', icon: Activity, permission: 'dashboard:read', group: 'Overview', component: DashboardPage },
  { key: 'users', label: 'User Management', icon: Users, permission: 'users:read', group: 'People', component: UsersPage },
  { key: 'verification', label: 'Verification', icon: BadgeCheck, permission: 'verification:read', group: 'People', component: VerificationPage },
  { key: 'safety', label: 'Suspensions & Bans', icon: ShieldAlert, permission: 'users:read', group: 'People', component: AccountSafetyPage },
  { key: 'roles', label: 'Roles & Permissions', icon: ShieldCheck, permission: 'roles:read', group: 'People', component: RolesPage },
  { key: 'content', label: 'Content Moderation', icon: FileText, permission: 'moderation:read', group: 'Trust & Safety', component: ContentPage },
  { key: 'reports', label: 'Reports & Flags', icon: Flag, permission: 'reports:read', group: 'Trust & Safety', component: ReportsPage },
  { key: 'trending', label: 'Trending & Algorithm', icon: TrendingUp, permission: 'trending:read', group: 'Trust & Safety', component: TrendingPage },
  { key: 'security', label: 'Security & Spam', icon: Ban, permission: 'security:read', group: 'Trust & Safety', component: SecurityPage },
  { key: 'support', label: 'Support Tickets', icon: LifeBuoy, permission: 'support:read', group: 'Operations', component: SupportPage },
  { key: 'announcements', label: 'Announcements', icon: Megaphone, permission: 'announcements:read', group: 'Operations', component: AnnouncementsPage },
  { key: 'monetization', label: 'Ads & Monetization', icon: Wallet, permission: 'monetization:read', group: 'Operations', component: MonetizationPage },
  { key: 'settings', label: 'Platform Settings', icon: SettingsIcon, permission: 'settings:read', group: 'Platform', component: SettingsPage },
  { key: 'logs', label: 'Activity Logs', icon: Lock, permission: 'logs:read', group: 'Platform', component: LogsPage },
  { key: 'system', label: 'Backup & Health', icon: DatabaseBackup, permission: 'system:read', group: 'Platform', component: SystemPage },
  { key: 'account', label: 'Account & Password', icon: KeyRound, permission: null, group: 'Platform', component: AccountPage },
]
const GROUP_ORDER = ['Overview', 'People', 'Trust & Safety', 'Operations', 'Platform']
const ROLE_LABEL: Record<string, string> = { super_admin: 'Super Admin', moderator: 'Moderator', support_agent: 'Support Agent' }

const routeFromHash = () => {
  const key = window.location.hash.replace(/^#\/?/, '').split('?')[0] || 'dashboard'
  return ROUTES.find((route) => route.key === key)?.key ?? 'dashboard'
}
const allowed = (route: Route, admin: Admin) => !route.permission || admin.permissions.includes(route.permission)

export function App() {
  const [admin, setAdmin] = useState<Admin | null>(currentAdmin())
  const [routeKey, setRouteKey] = useState(routeFromHash)
  const [navOpen, setNavOpen] = useState(false)

  useEffect(() => onAuthChange(() => setAdmin(currentAdmin())), [])
  useEffect(() => {
    const update = () => { setRouteKey(routeFromHash()); setNavOpen(false) }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  useEffect(() => {
    if (!isSignedIn()) return
    void api<{ admin: Admin }>('/api/admin/auth/me').then((result) => { updateCachedAdmin(result.admin) }, () => { /* a 401 already cleared the session */ })
  }, [])

  if (!admin) return <LoginScreen />
  const current = ROUTES.find((route) => route.key === routeKey) ?? ROUTES[0]
  const active = allowed(current, admin) ? current : ROUTES.find((route) => allowed(route, admin)) ?? ROUTES[0]
  const Page = active.component
  const groups = GROUP_ORDER.map((group) => ({ group, items: ROUTES.filter((route) => route.group === group && allowed(route, admin)) })).filter((entry) => entry.items.length)
  const displayName = admin.profile?.full_name || admin.profile?.username || admin.email

  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="#/dashboard" style={{ textDecoration: 'none', color: 'inherit' }}>
          <img src="/logo.png" alt="" />
          <span><small>KikiChat</small><strong>Admin Panel</strong></span>
        </a>
        <button type="button" className="btn nav-toggle" aria-expanded={navOpen} aria-controls="admin-nav" onClick={() => setNavOpen(!navOpen)}>{navOpen ? 'Hide modules' : 'All modules'}</button>
        <nav id="admin-nav" className={`nav ${navOpen ? 'open' : ''}`} aria-label="Administration modules">
          {groups.map(({ group, items }) => (
            <div className="nav-group" key={group}>
              <span className="nav-label">{group}</span>
              {items.map((route) => {
                const Icon = route.icon
                const isActive = route.key === active.key
                return (
                  <a key={route.key} href={`#/${route.key}`} className={`nav-btn ${isActive ? 'active' : ''}`} aria-current={isActive ? 'page' : undefined} style={{ textDecoration: 'none' }}>
                    <Icon size={17} /><span>{route.label}</span>
                  </a>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="who">
            {admin.profile?.avatar_url ? <img src={admin.profile.avatar_url} alt="" /> : <span className="avatar-fallback">{displayName.slice(0, 1).toUpperCase()}</span>}
            <div><strong>{displayName}</strong><small>{ROLE_LABEL[admin.role] ?? admin.role}</small></div>
          </div>
          <button type="button" className="btn" onClick={() => void logout()}><LogOut size={14} aria-hidden="true" /> Sign out</button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <h1>{active.label}</h1>
          <div className="topbar-role"><Badge tone="accent">{ROLE_LABEL[admin.role] ?? admin.role}</Badge></div>
        </header>
        <main className="content">
          <Page key={active.key} />
        </main>
      </div>
    </div>
  )
}

function LoginScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      await login(email.trim(), password)
    } catch (caught) {
      setError(message(caught))
    } finally { setBusy(false) }
  }

  return (
    <div className="login-page">
      <section className="login-card">
        <div className="brand"><img src="/logo.png" alt="" /><span><small>KikiChat</small><strong>Admin Panel</strong></span></div>
        <h1>Administrator sign-in</h1>
        <p>Use the email and password of a KikiChat account that has been given an administrator role.</p>
        {error && <div style={{ marginTop: 14 }}><Notice tone="bad">{error}</Notice></div>}
        {notice && <div style={{ marginTop: 14 }}><Notice tone="good">{notice}</Notice></div>}
        <form className="login-form" onSubmit={(event) => void submit(event)}>
          <label className="field"><span>Administrator email</span><input className="input" type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>
          <label className="field"><span>Password</span><input className="input" type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your password" /></label>
          <button className="btn primary" disabled={busy} style={{ padding: '11px 14px', fontSize: 13 }}>{busy ? 'Signing in…' : 'Sign in to Admin Panel'}</button>
        </form>
        <p className="login-note">Only accounts listed in <code>admin_users</code> can enter. Sessions expire automatically and are refreshed once; passwords stay hashed in Supabase Auth. API: {API_URL || 'same origin'}.</p>
        <p className="login-note" style={{ marginTop: 8 }}><button type="button" className="btn ghost small" onClick={() => setNotice('Ask a Super Admin to add your KikiChat account email under Roles & Permissions. If you are the site owner, sign in with the owner email configured for the backend to activate Super Admin access.')}>Can&apos;t sign in?</button></p>
      </section>
    </div>
  )
}

export function AppLoading() {
  return <div className="login-page"><Loading label="Opening the Admin Panel…" /></div>
}
