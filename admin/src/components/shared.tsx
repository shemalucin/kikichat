import type { ComponentType, ReactNode } from 'react'
import { AlertCircle, LoaderCircle, RefreshCw, Search as SearchIcon } from 'lucide-react'
import { AdminApiError } from '../api'

export function PageTitle({ kicker = 'KIKICHAT / OPERATIONS', title, description, action }: { kicker?: string; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="page-heading">
      <div><span className="micro-label">{kicker}</span><h1>{title}</h1><p>{description}</p></div>
      {action && <div className="heading-actions">{action}</div>}
    </div>
  )
}

export function ErrorBanner({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null
  const message = error instanceof AdminApiError ? error.message : error instanceof Error ? error.message : 'The request failed.'
  return <div className="error-banner" role="alert"><span><AlertCircle size={14} /> {message}</span>{onRetry && <button className="button button-small button-ghost" onClick={onRetry}><RefreshCw size={13} /> Retry</button>}</div>
}

export function LoadingState({ label = 'Loading live data…' }: { label?: string }) {
  return <div className="page-loading" role="status" aria-live="polite"><LoaderCircle size={16} className="spin" /> {label}</div>
}

export function EmptyState({ title, detail, icon: Icon }: { title: string; detail: string; icon?: ComponentType<{ size?: number }> }) {
  return <div className="empty-state">{Icon && <Icon size={22} />}<strong>{title}</strong><p>{detail}</p></div>
}

export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="search-field"><SearchIcon size={15} aria-hidden="true" /><input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={placeholder} /></label>
}

export function StatusPill({ value }: { value: string }) {
  const state = value.toLowerCase().replaceAll(' ', '_')
  return <span className="status-pill" data-state={state}>{value.replaceAll('_', ' ')}</span>
}

export function formatDate(value?: string | null) {
  if (!value) return '—'
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString()
}
