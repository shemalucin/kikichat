import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { api } from '../api'
import { Badge, Loading, Notice, PageHeader, timeAgo, useLoad, useMutation } from '../ui'

type Setting = { key: string; value: unknown; description: string; updated_at: string }

const GROUPS: { title: string; description: string; keys: string[] }[] = [
  { title: 'Branding', description: 'How KikiChat presents itself across the website and admin panel.', keys: ['platform_name', 'logo_url', 'brand_color', 'support_email'] },
  { title: 'Maintenance & access', description: 'Turn parts of the platform on or off without touching code.', keys: ['maintenance_mode', 'maintenance_message', 'registration_enabled', 'content_moderation_enabled', 'ai_support_enabled'] },
  { title: 'Legal pages', description: 'Optional text overrides for the public Terms of Service and Privacy Policy pages. Leave empty to use the built-in pages.', keys: ['terms_of_service', 'privacy_policy'] },
]
const BOOLEANS = new Set(['maintenance_mode', 'registration_enabled', 'content_moderation_enabled', 'ai_support_enabled'])
const LONG_TEXT = new Set(['terms_of_service', 'privacy_policy', 'maintenance_message'])

const LABEL: Record<string, string> = {
  platform_name: 'Platform name', logo_url: 'Logo URL', brand_color: 'Brand color', support_email: 'Support email',
  maintenance_mode: 'Maintenance mode', maintenance_message: 'Maintenance message', registration_enabled: 'New registrations',
  content_moderation_enabled: 'Automated content moderation', ai_support_enabled: 'AI help assistant',
  terms_of_service: 'Terms of Service', privacy_policy: 'Privacy Policy',
}

export function SettingsPage() {
  const { data, loading, error, reload } = useLoad(() => api<Setting[]>('/api/admin/panel/settings'), [])
  const mutation = useMutation()
  const [values, setValues] = useState<Record<string, unknown>>({})

  useEffect(() => {
    if (data) setValues(Object.fromEntries(data.map((setting) => [setting.key, setting.value])))
  }, [data])

  const save = async (key: string) => {
    const ok = await mutation.run(key, () => api(`/api/admin/panel/settings/${key}`, { method: 'PUT', body: { value: values[key] } }), `${LABEL[key] ?? key} saved.`)
    if (ok) await reload()
  }

  return (
    <div className="page">
      <PageHeader title="Platform & Site Settings" subtitle="Manage the platform name, logo, brand color, maintenance mode, registration, legal pages and support contact. Changes are stored in Supabase and applied by the website and backend." />
      {error && <Notice tone="bad">{error}</Notice>}
      {mutation.error && <Notice tone="bad">{mutation.error}</Notice>}
      {mutation.notice && <Notice tone="good">{mutation.notice}</Notice>}
      {loading && !data ? <Loading /> : data && GROUPS.map((group) => (
        <section className="card" key={group.title}>
          <div className="card-head"><div><h2>{group.title}</h2><p>{group.description}</p></div></div>
          <div className="card-body stack">
            {group.keys.filter((key) => data.some((setting) => setting.key === key)).map((key) => {
              const setting = data.find((item) => item.key === key)!
              const value = values[key]
              return (
                <div className="spread" key={key} style={{ alignItems: 'flex-start', gap: 16 }}>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div className="row"><strong style={{ fontSize: 13 }}>{LABEL[key] ?? key}</strong><span className="muted small">updated {timeAgo(setting.updated_at)}</span></div>
                    <p className="muted small" style={{ marginTop: 3 }}>{setting.description}</p>
                  </div>
                  <div style={{ flex: 1.2, minWidth: 240, display: 'grid', gap: 8 }}>
                    {BOOLEANS.has(key) ? (
                      <label className="checkbox">
                        <input type="checkbox" checked={value === true} onChange={(event) => setValues({ ...values, [key]: event.target.checked })} />
                        {value === true ? <Badge tone={key === 'maintenance_mode' ? 'warn' : 'good'}>On</Badge> : <Badge tone="neutral">Off</Badge>}
                      </label>
                    ) : LONG_TEXT.has(key) ? (
                      <textarea className="input" aria-label={LABEL[key] ?? key} rows={key === 'maintenance_message' ? 2 : 6} value={typeof value === 'string' ? value : ''} onChange={(event) => setValues({ ...values, [key]: event.target.value })} />
                    ) : (
                      <input className="input" aria-label={LABEL[key] ?? key} value={typeof value === 'string' ? value : ''} onChange={(event) => setValues({ ...values, [key]: event.target.value })} placeholder={key === 'brand_color' ? '#FF8000' : key === 'logo_url' ? 'https://…' : ''} />
                    )}
                    <div className="inline-actions" style={{ justifyContent: 'flex-end' }}>
                      <button type="button" className="btn small primary" disabled={mutation.busy === key || JSON.stringify(values[key]) === JSON.stringify(setting.value)} onClick={() => void save(key)}><Save size={13} aria-hidden="true" /> {mutation.busy === key ? 'Saving…' : 'Save'}</button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
