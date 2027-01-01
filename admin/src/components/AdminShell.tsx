import { useState } from 'react'
import { Activity, BarChart3, Database, FileText, Flag, Gauge, LifeBuoy, LockKeyhole, LogOut, Megaphone, Shield, ShieldCheck, Users, UserRoundCog, type LucideIcon } from 'lucide-react'
import type { AdminIdentity, AdminRole, AdminSession } from '../types'
import { OverviewPage } from './OverviewPage'
import { UsersPage } from './UsersPage'
import { ContentPage } from './ContentPage'
import { ReportsPage } from './ReportsPage'
import { RequestsPage } from './RequestsPage'
import { SupportPage } from './SupportPage'
import { RecoveryPage } from './RecoveryPage'
import { RolesPage } from './RolesPage'
import { AnnouncementsPage } from './AnnouncementsPage'
import { SettingsPage } from './SettingsPage'
import { ActivityPage } from './ActivityPage'
import { AnalyticsPage } from './AnalyticsPage'
import { SystemPage } from './SystemPage'
import { UnavailablePage } from './UnavailablePage'
import { AccountPage } from './AccountPage'

export type PanelKey = 'overview' | 'users' | 'content' | 'reports' | 'requests' | 'support' | 'recovery' | 'roles' | 'announcements' | 'settings' | 'activity' | 'analytics' | 'system' | 'ai' | 'backup' | 'account'

type NavItem = { id: PanelKey; label: string; icon: LucideIcon; roles: AdminRole[] }
const allRoles: AdminRole[] = ['super_admin', 'moderator', 'support_agent']
const managers: AdminRole[] = ['super_admin']
const moderators: AdminRole[] = ['super_admin', 'moderator']
const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: Gauge, roles: allRoles },
  { id: 'users', label: 'Users', icon: Users, roles: moderators },
  { id: 'content', label: 'Content moderation', icon: Shield, roles: moderators },
  { id: 'reports', label: 'Reports & flags', icon: Flag, roles: moderators },
  { id: 'requests', label: 'AI action requests', icon: ShieldCheck, roles: managers },
  { id: 'support', label: 'Support tickets', icon: LifeBuoy, roles: ['super_admin', 'support_agent'] },
  { id: 'recovery', label: 'Account recovery', icon: LockKeyhole, roles: managers },
  { id: 'roles', label: 'Roles & access', icon: Users, roles: managers },
  { id: 'announcements', label: 'Announcements', icon: Megaphone, roles: managers },
  { id: 'settings', label: 'Platform settings', icon: Database, roles: managers },
  { id: 'activity', label: 'Audit trail', icon: Activity, roles: moderators },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, roles: managers },
  { id: 'system', label: 'System health', icon: Database, roles: managers },
  { id: 'ai', label: 'AI service monitor', icon: ShieldCheck, roles: managers },
  { id: 'backup', label: 'Backup & storage', icon: FileText, roles: managers },
  { id: 'account', label: 'Account & password', icon: UserRoundCog, roles: allRoles },
]
const TITLES: Record<PanelKey, string> = Object.fromEntries(NAV_ITEMS.map(({ id, label }) => [id, label])) as Record<PanelKey, string>

export function AdminShell({ identity, session, onLogout }: { identity: AdminIdentity; session: AdminSession; onLogout: () => void }) {
  const [active, setActive] = useState<PanelKey>('overview')
  const nav = NAV_ITEMS.filter((item) => identity.role && item.roles.includes(identity.role))
  const panelProps = { token: session.access_token, role: identity.role! }

  return (
    <div className="admin-app">
      <aside className="sidebar">
        <a className="sidebar-brand" href="/" aria-label="KikiChat admin home"><span className="brand-mark">K</span><span><b>KikiChat</b><small>CONTROL CENTER</small></span></a>
        <div className="sidebar-label">OPERATIONS</div>
        <nav className="sidebar-nav" aria-label="Administration">
          {nav.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className={active === id ? 'nav-item is-active' : 'nav-item'} aria-current={active === id ? 'page' : undefined} onClick={() => setActive(id)}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>{active === id && <i className="nav-indicator" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="role-card"><span className="role-dot" /><div><strong>{identity.role?.replace('_', ' ')}</strong><small>Verified server role</small></div></div>
          <button type="button" className="sidebar-logout" onClick={onLogout}><LogOut size={16} /> Sign out</button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb"><span>ADMIN</span><b>/</b><strong>{TITLES[active]}</strong></div>
          <div className="topbar-actions"><span className="session-indicator"><i /> Authenticated session</span>{identity.email && <span className="admin-email">{identity.email}</span>}<button type="button" className="icon-action" aria-label="Sign out" title="Sign out" onClick={onLogout}><LogOut size={17} /></button></div>
        </header>
        <main className="page-content">
          {active === 'overview' && <OverviewPage {...panelProps} />}
          {active === 'users' && <UsersPage {...panelProps} adminId={identity.userId} />}
          {active === 'content' && <ContentPage {...panelProps} />}
          {active === 'reports' && <ReportsPage {...panelProps} />}
          {active === 'requests' && <RequestsPage {...panelProps} />}
          {active === 'support' && <SupportPage {...panelProps} />}
          {active === 'recovery' && <RecoveryPage {...panelProps} />}
          {active === 'roles' && <RolesPage {...panelProps} adminId={identity.userId} />}
          {active === 'announcements' && <AnnouncementsPage {...panelProps} />}
          {active === 'settings' && <SettingsPage {...panelProps} />}
          {active === 'activity' && <ActivityPage {...panelProps} />}
          {active === 'analytics' && <AnalyticsPage {...panelProps} />}
          {active === 'system' && <SystemPage />}
          {active === 'ai' && <UnavailablePage title="AI service monitoring" detail="The current backend supports human-reviewed AI action requests, but it has no provider health, token usage, latency or error-metrics endpoint. No sample metrics are shown." />}
          {active === 'backup' && <UnavailablePage title="Backup & storage operations" detail="The current backend has no safe backup, restore or storage-usage administration API. Destructive database operations are intentionally not exposed here." />}
          {active === 'account' && <AccountPage identity={identity} role={identity.role!} onLogout={onLogout} />}
        </main>
      </div>
    </div>
  )
}
