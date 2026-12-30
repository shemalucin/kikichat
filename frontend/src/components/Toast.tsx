import { useCallback, useState, type ReactNode } from 'react'
import { CircleAlert, CircleCheck, X } from 'lucide-react'
import { ToastContext, type ToastKind } from './toast-context'
import './Toast.css'

type Item = { id: number; kind: ToastKind; message: string }
let nextId = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([])
  const dismiss = (id: number) => setItems((current) => current.filter((item) => item.id !== id))

  const toast = useCallback((kind: ToastKind, message: string) => {
    // Internal errors (database, server, network) are never shown to people.
    if (kind === 'error' && /supabase|backend|server|database|migration|schema|relation|column|row-level|violates|constraint|PGRST|JWT|failed to fetch|NetworkError/i.test(message)) message = 'Something went wrong. Please try again.'
    const id = ++nextId
    setItems((current) => [...current.filter((item) => item.message !== message).slice(-1), { id, kind, message }])
    window.setTimeout(() => dismiss(id), 6000)
  }, [])

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map(({ id, kind, message }) => (
          <div key={id} className={`toast ${kind}`}>
            {kind === 'success' ? <CircleCheck size={18} /> : <CircleAlert size={18} />}
            <span>{message}</span>
            <button type="button" onClick={() => dismiss(id)} aria-label="Dismiss notification"><X size={15} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
