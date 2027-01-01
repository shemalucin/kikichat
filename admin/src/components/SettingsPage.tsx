import useSWR from 'swr'
import { useState } from 'react'
import { Settings2 } from 'lucide-react'
import { adminFetcher, request } from '../api'
import type { AdminRole, PlatformSetting } from '../types'
import { EmptyState, ErrorBanner, LoadingState, PageTitle } from './shared'

export function SettingsPage({ token }: { token: string; role: AdminRole }) {
  const key = ['/admin/settings', token] as const
  const settings = useSWR<PlatformSetting[]>(key, adminFetcher<PlatformSetting[]>, { revalidateOnFocus: false })
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState('')
  const update = async (setting: PlatformSetting, value: boolean) => {
    setSaving(setting.key)
    setNotice('')
    try {
      await request(`/admin/settings/${encodeURIComponent(setting.key)}`, token, { method: 'PUT', body: JSON.stringify({ value }) })
      await settings.mutate((current) => current?.map((item) => item.key === setting.key ? { ...item, value } : item), { revalidate: false })
      setNotice(`Saved ${setting.key.replaceAll('_', ' ')}.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The setting could not be updated.')
    } finally {
      setSaving('')
    }
  }

  return <>
    <PageTitle title="Platform settings" description="Only switches exposed by the existing backend whitelist are editable here. Each change is written and audited server-side." />
    <ErrorBanner error={settings.error} onRetry={() => void settings.mutate()} />
    <section className="panel">
      {settings.isLoading && !settings.data ? <LoadingState /> : !settings.data?.length ? <EmptyState title="No settings returned" detail="The backend has no platform settings records available." icon={Settings2} /> : settings.data.map((setting) => <label className="admin-setting" key={setting.key}><span><strong>{setting.key.replaceAll('_', ' ')}</strong><small>{setting.description || 'No description provided by the backend.'}</small></span><input type="checkbox" role="switch" checked={setting.value === true} disabled={saving === setting.key} onChange={(event) => void update(setting, event.target.checked)} /></label>)}
      {notice && <p className="notice-line is-accent" role="status">{notice}</p>}
    </section>
    <p className="panel-description">The current API accepts only maintenance mode, registration availability and content-moderation enablement. Other configuration stays unavailable until the backend supports it.</p>
  </>
}
