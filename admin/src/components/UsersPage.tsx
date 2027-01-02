import { useState } from 'react'
import useSWR from 'swr'
import { ChevronLeft, ChevronRight, UserRound, UserRoundX } from 'lucide-react'
import { adminFetcher, request } from '../api'
import type { AdminRole, BadgeTier, UserPage, UserRow } from '../types'
import { BadgeIcon } from './BadgeIcon'
import { EmptyState, ErrorBanner, LoadingState, PageTitle, SearchField, StatusPill } from './shared'

export function UsersPage({ token, role, adminId }: { token: string; role: AdminRole; adminId: string }) {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')
  const key = [`/admin/users/page?page=${page}&perPage=50`, token] as const
  const result = useSWR<UserPage>(key, adminFetcher<UserPage>, { keepPreviousData: true, revalidateOnFocus: false })
  const canManage = role === 'super_admin' || role === 'moderator'
  const canManageRoles = role === 'super_admin'
  const rows = (result.data?.users ?? []).filter((user) => [user.full_name, user.username, user.email, user.id].some((part) => part?.toLowerCase().includes(search.trim().toLowerCase())))

  const action = async (user: UserRow, kind: 'suspend' | 'restore' | 'ban') => {
    if (kind === 'ban' && !window.confirm(`Permanently ban ${user.email ?? user.id} from future access?`)) return
    if (kind === 'restore' && !window.confirm(`Unsuspend ${user.email ?? user.id}? This restores normal access and clears any Supabase Auth ban so they can sign in again.`)) return
    const reason = kind === 'suspend' ? window.prompt(`Reason for suspending ${user.email ?? user.id}:`, 'Violation of KikiChat Community Guidelines') : ''
    if (kind === 'suspend' && (!reason || reason.trim().length < 5 || !window.confirm(`Suspend ${user.email ?? user.id} for 30 days? They will still be able to sign in to download their information and contact Help Center.`))) return
    setNotice('')
    try {
      await request(`/admin/users/${user.id}/${kind}`, token, { method: 'POST', ...(kind === 'suspend' ? { body: JSON.stringify({ reason }) } : {}) })
      setNotice(`Account action completed: ${kind}.`)
      await result.mutate()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The account action failed.')
    }
  }

  const setBadge = async (user: UserRow, tier: BadgeTier | null) => {
    const name = user.email ?? user.id
    if (!window.confirm(tier ? `Give ${name} the ${tier} tick?` : `Remove the ${user.verification} tick from ${name}?`)) return
    setNotice('')
    try {
      await request(`/admin/users/${user.id}/verification`, token, tier ? { method: 'PUT', body: JSON.stringify({ tier }) } : { method: 'DELETE' })
      setNotice(tier ? `${name} now has the ${tier} tick.` : `Tick removed from ${name}.`)
      await result.mutate()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The badge change failed.')
    }
  }

  const setRole = async (user: UserRow, nextRole: string) => {
    if (user.adminRole && nextRole === 'none') {
      if (!window.confirm(`Remove administrator access from ${user.email ?? user.id}? The account itself will remain.`)) return
      try {
        await request(`/admin/members/${user.id}`, token, { method: 'DELETE' })
        setNotice('Administrator access removed; the user account remains unchanged.')
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Role change failed.')
      }
    } else if (nextRole !== 'none') {
      if (nextRole === 'super_admin' && !window.confirm(`Grant full Super Administrator access to ${user.email ?? user.id}?`)) return
      try {
        await request(`/admin/members/${user.id}/role`, token, { method: 'PATCH', body: JSON.stringify({ role: nextRole }) })
        setNotice(`Administrator role saved for ${user.email ?? user.id}.`)
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Role change failed.')
      }
    }
    await result.mutate()
  }

  return (
    <>
      <PageTitle title="User management" description="Browse accounts, manage verification, suspend access with a reason, and restore accounts." />
      <ErrorBanner error={result.error} onRetry={() => void result.mutate()} />
      {notice && <p className="notice-line is-accent" role="status">{notice}</p>}
      <section className="panel">
        <div className="panel-toolbar"><SearchField value={search} onChange={setSearch} placeholder="Search this page by email, name, username or ID" /><span className="cell-muted">Page {page} · up to 50 accounts</span></div>
        {result.isLoading && !result.data ? <LoadingState /> : rows.length === 0 ? <EmptyState title="No matching accounts on this page" detail={search ? 'Try a different search or move to another page.' : 'No account records were returned by the backend.'} icon={UserRoundX} /> : (
          <div className="table-wrap"><table><thead><tr><th>Account</th><th>Verification</th><th>Access</th><th>State</th><th>Actions</th></tr></thead><tbody>
            {rows.map((user) => <tr key={user.id}>
              <td><strong>{user.full_name || user.username || 'KikiChat account'}{user.verification && <BadgeIcon tier={user.verification} />}</strong><small>{user.username ? `@${user.username} · ` : ''}{user.email || user.id}</small></td>
              <td>{canManage ? <select className="table-select" value={user.verification ?? ''} aria-label={`Verification tick for ${user.email ?? user.id}`} onChange={(event) => void setBadge(user, (event.target.value || null) as BadgeTier | null)}><option value="">No tick</option><option value="blue">Blue tick</option><option value="white">White tick</option></select> : <span className="cell-muted">{user.verification ? `${user.verification} tick` : 'No tick'}</span>}</td>
              <td>{canManageRoles ? <select className="table-select" value={user.adminRole ?? 'none'} aria-label={`Administrator role for ${user.email ?? user.id}`} disabled={user.id === adminId} onChange={(event) => void setRole(user, event.target.value)}><option value="none">Member</option><option value="support_agent">Support Agent</option><option value="moderator">Moderator</option><option value="super_admin">Super Admin</option></select> : <StatusPill value={user.adminRole ?? 'member'} />}</td>
              <td><StatusPill value={user.banned ? 'suspended' : 'active'} /></td>
              <td><div className="button-row">
                {canManage && !user.adminRole && <button className="button button-small button-ghost" onClick={() => void action(user, user.banned ? 'restore' : 'suspend')}><UserRound size={13} /> {user.banned ? 'Unsuspend account' : 'Suspend account'}</button>}
                {role === 'super_admin' && !user.adminRole && <button className="button button-small button-danger" onClick={() => void action(user, 'ban')}><UserRoundX size={13} /> Ban</button>}
              </div></td>
            </tr>)}
          </tbody></table></div>
        )}
        <div className="pagination"><span>{result.data?.hasMore ? 'More accounts available' : 'End of returned account pages'}</span><div className="button-row"><button className="button button-small button-ghost" disabled={page <= 1 || result.isLoading} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft size={14} /> Previous</button><button className="button button-small button-ghost" disabled={!result.data?.hasMore || result.isLoading} onClick={() => setPage((current) => current + 1)}>Next <ChevronRight size={14} /></button></div></div>
      </section>
    </>
  )
}
