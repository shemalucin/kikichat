import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Inbox, Loader2, X } from 'lucide-react'
import { ApiError } from './api'

export const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.'

/* ---------- Formatting ---------- */

export const formatDate = (value?: string | null) => value ? new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'
export const formatDateTime = (value?: string | null) => value ? new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'
export const timeAgo = (value?: string | null) => {
  if (!value) return '—'
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000)
  if (seconds < 60) return 'just now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`
  return formatDate(value)
}
export const number = (value?: number | null) => new Intl.NumberFormat().format(Number(value ?? 0))
export const compact = (value?: number | null) => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(Number(value ?? 0))
export const money = (cents?: number | null, currency = 'USD') => new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(cents ?? 0) / 100)

/* ---------- Data loading + mutations ---------- */

export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const latest = useRef(load)
  latest.current = load
  const run = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true)
    setError('')
    try { setData(await latest.current()) }
    catch (caught) { setError(message(caught)) }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void run() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, deps)
  return { data, setData, loading, error, setError, reload: () => run(true) }
}

export function useMutation() {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const run = async (key: string, task: () => Promise<unknown>, success?: string) => {
    if (busy) return false
    setBusy(key); setError(''); setNotice('')
    try {
      await task()
      if (success) setNotice(success)
      return true
    } catch (caught) {
      setError(message(caught))
      return false
    } finally { setBusy(null) }
  }
  return { busy, error, notice, setError, setNotice, run }
}

/* ---------- Layout building blocks ---------- */

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  )
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'good' | 'bad'; children: ReactNode }) {
  return (
    <div className={`notice notice-${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>
      {tone === 'bad' ? <AlertTriangle size={16} aria-hidden="true" /> : tone === 'good' ? <CheckCircle2 size={16} aria-hidden="true" /> : null}
      <span>{children}</span>
    </div>
  )
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="state" role="status"><Loader2 size={18} className="spin" aria-hidden="true" /> {label}</div>
}

export function Empty({ title, text }: { title: string; text?: string }) {
  return <div className="state state-empty"><Inbox size={26} aria-hidden="true" /><strong>{title}</strong>{text && <span>{text}</span>}</div>
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'info' | 'accent'; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}

export function StatCard({ label, value, hint, icon, tone = 'default' }: { label: string; value: ReactNode; hint?: string; icon?: ReactNode; tone?: 'default' | 'accent' | 'good' | 'warn' | 'bad' }) {
  return (
    <article className={`stat stat-${tone}`}>
      <span className="stat-label">{icon}{label}</span>
      <strong className="stat-value">{value}</strong>
      {hint && <small>{hint}</small>}
    </article>
  )
}

export function Pagination({ page, total, limit, onPage }: { page: number; total: number; limit: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit))
  if (pages <= 1) return null
  return (
    <nav className="pagination" aria-label="Pagination">
      <button type="button" className="btn" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={15} aria-hidden="true" /> Prev</button>
      <span>Page {page} of {pages} · {number(total)} total</span>
      <button type="button" className="btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next <ChevronRight size={15} aria-hidden="true" /></button>
    </nav>
  )
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><button type="button" className="icon-btn" aria-label="Close dialog" onClick={onClose}><X size={18} /></button></header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </section>
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
}

export function BarChart({ points, label }: { points: { day: string; count: number }[]; label: string }) {
  const max = Math.max(1, ...points.map((point) => point.count))
  const total = points.reduce((sum, point) => sum + point.count, 0)
  return (
    <div className="bars" role="img" aria-label={`${label}: ${total} in the last ${points.length} days`}>
      {points.map((point, index) => (
        <span className="bar-col" key={point.day} title={`${formatDate(point.day)}: ${point.count}`}>
          {index % Math.ceil(points.length / 7) === 0 || index === points.length - 1 ? <i>{point.count ? point.count : ''}</i> : null}
          <b style={{ height: `${Math.max(4, (point.count / max) * 100)}%` }} />
          <small>{new Date(point.day + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</small>
        </span>
      ))}
    </div>
  )
}

export const errorField = (error: unknown, field: string) => error instanceof ApiError ? error.fields?.[field] : undefined
