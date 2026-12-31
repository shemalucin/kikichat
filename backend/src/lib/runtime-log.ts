export type ErrorEntry = {
  at: string
  status: number
  code: string
  message: string
  method?: string
  path?: string
}

const LIMIT = 100
const entries: ErrorEntry[] = []

/** Keeps the most recent server errors in memory so the admin System module can show them. */
export function recordError(entry: Omit<ErrorEntry, 'at'>) {
  entries.push({ ...entry, at: new Date().toISOString(), message: entry.message.slice(0, 500), path: entry.path?.slice(0, 300) })
  if (entries.length > LIMIT) entries.shift()
}

export const recentErrors = () => [...entries].reverse()

export function recordProcessError(label: string, reason: unknown) {
  const message = reason instanceof Error ? `${label}: ${reason.message}` : `${label}: ${String(reason)}`
  recordError({ status: 0, code: 'process_error', message })
}
