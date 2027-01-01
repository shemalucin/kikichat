import useSWR from 'swr'
import { useState } from 'react'
import { UserCog } from 'lucide-react'
import { adminFetcher, request } from '../api'
import type { AdminMember, AdminRole } from '../types'
import { EmptyState, ErrorBanner, LoadingState, PageTitle, StatusPill } from './shared'

export function RolesPage({ token, adminId }: { token: string; role: AdminRole; adminId: string }) {
  const key = ['/admin/members', token] as const
  const members = useSWR<AdminMember[]>(key, adminFetcher<AdminMember[]>, { revalidateOnFocus: false })
  const [notice, setNotice] = useState('')
  const [savingId, setSavingId] = useState('')
  const changeRole = async (member: AdminMember, nextRole: string) => {
    if (nextRole === member.role || member.user_id === adminId) return
    if (member.role === 'super_admin' && nextRole !== 'super_admin' && !window.confirm(`Demote ${member.email ?? member.user_id}? The final Super Administrator cannot be changed.`)) return
    if (nextRole === 'remove' && !window.confirm(`Remove admin access from ${member.email ?? member.user_id}? The account is not deleted.`)) return
    if (nextRole === 'super_admin' && !window.confirm(`Grant full platform control to ${member.email ?? member.user_id}?`)) return
    setSavingId(member.user_id)
    setNotice('')
    try {
      if (nextRole === 'remove') await request(`/admin/members/${member.user_id}`, token, { method: 'DELETE' })
      else await request(`/admin/members/${member.user_id}/role`, token, { method: 'PATCH', body: JSON.stringify({ role: nextRole }) })
      setNotice(nextRole === 'remove' ? 'Administrator access removed; account data was not deleted.' : `Role updated to ${nextRole.replaceAll('_', ' ')}.`)
      await members.mutate()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The role change could not be completed.')
      await members.mutate()
    } finally {
      setSavingId('')
    }
  }

  return <>
    <PageTitle title="Roles & access" description="Manage the existing admin_users roster. Role changes are checked server-side, audited, and cannot demote the final Super Administrator." />
    <ErrorBanner error={members.error} onRetry={() => void members.mutate()} />
    {notice && <p className="notice-line is-accent" role="status">{notice}</p>}
    <section className="panel">
      {members.isLoading && !members.data ? <LoadingState /> : !members.data?.length ? <EmptyState title="No administrator records" detail="No existing admin_users rows were returned. This console does not self-provision a first administrator." icon={UserCog} /> : <div className="table-wrap"><table><thead><tr><th>Administrator</th><th>Role</th><th>Added</th><th>Change access</th></tr></thead><tbody>
        {members.data.map((member) => <tr key={member.user_id}><td><strong>{member.full_name || member.username || member.email || member.user_id}</strong><small>{member.email ?? member.user_id}</small></td><td><StatusPill value={member.role} /></td><td>{new Date(member.created_at).toLocaleDateString()}</td><td><select className="table-select" value={member.role} aria-label={`Role for ${member.email ?? member.user_id}`} disabled={member.user_id === adminId || savingId === member.user_id} onChange={(event) => void changeRole(member, event.target.value)}><option value="super_admin">Super Admin</option><option value="moderator">Moderator</option><option value="support_agent">Support Agent</option><option value="remove">Remove access</option></select></td></tr>)}
      </tbody></table></div>}
      <p className="panel-description">To add an existing account, use the Users section and assign it one of the roles already supported by the database. No migration or new role value is used.</p>
    </section>
  </>
}
