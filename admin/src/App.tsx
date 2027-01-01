import useSWR, { mutate as mutateCache } from 'swr'
import { useState } from 'react'
import { AdminShell } from './components/AdminShell'
import { LoginScreen } from './components/LoginScreen'
import { AdminApiError, adminFetcher, readSession, signIn, signOut } from './api'
import type { AdminIdentity, AdminSession } from './types'

export function AdminApp() {
  const [session, setSession] = useState<AdminSession | null>(() => readSession())
  const [loginError, setLoginError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const identityKey = session ? ['/admin/me', session.access_token] as const : null
  const identity = useSWR<AdminIdentity, AdminApiError>(
    identityKey,
    adminFetcher<AdminIdentity>,
    { revalidateOnFocus: false, shouldRetryOnError: false },
  )

  const handleLogin = async (identifier: string, password: string) => {
    setSubmitting(true)
    setLoginError('')
    try {
      const result = await signIn(identifier, password)
      await mutateCache(['/admin/me', result.session.access_token], result.identity, { revalidate: false })
      setSession(result.session)
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Sign-in could not be completed.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleLogout = async () => {
    await signOut(session).catch(() => undefined)
    setSession(null)
    setLoginError('')
  }

  if (!session) return <LoginScreen onSubmit={handleLogin} busy={submitting} error={loginError} />

  if (identity.isLoading || (!identity.data && !identity.error)) {
    return <main className="auth-state"><span className="loader-mark">K</span><p>Verifying administrator access…</p></main>
  }

  if (identity.error) {
    return (
      <main className="auth-state">
        <span className="loader-mark">K</span>
        <h1>Admin session unavailable</h1>
        <p>{identity.error.message}</p>
        <button className="button button-primary" onClick={() => void handleLogout()}>Return to sign in</button>
      </main>
    )
  }

  if (!identity.data?.admin || !identity.data.role) {
    return (
      <main className="auth-state">
        <span className="loader-mark">K</span>
        <h1>Administrator access required</h1>
        <p>This account is not provisioned as a KikiChat administrator. No role was changed.</p>
        <button className="button button-primary" onClick={() => void handleLogout()}>Sign out</button>
      </main>
    )
  }

  return <AdminShell identity={identity.data} session={session} onLogout={handleLogout} />
}
