import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Bunny } from './auth/Bunny'
import { AuthScreen } from './auth/AuthScreen'
import { ResetPassword } from './auth/ResetPassword'
import { useToast } from './components/toast-context'
import { linkError, openedFromRecoveryLink, supabase } from './lib/supabase'
import { Platform } from './platform/Platform'
import './App.css'

const RECOVERY_KEY = 'kikichat.recovery'
if (openedFromRecoveryLink) sessionStorage.setItem(RECOVERY_KEY, '1')
let linkErrorShown = false

export default function App() {
  const toast = useToast()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [recovering, setRecovering] = useState(() => sessionStorage.getItem(RECOVERY_KEY) === '1')

  useEffect(() => {
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'INITIAL_SESSION') return
      if (event === 'PASSWORD_RECOVERY') {
        sessionStorage.setItem(RECOVERY_KEY, '1')
        setRecovering(true)
      }
      if (event === 'SIGNED_OUT') {
        sessionStorage.removeItem(RECOVERY_KEY)
        setRecovering(false)
      }
      setSession(nextSession)
    })

    const restore = async () => {
      let { data: { session: stored } } = await supabase.auth.getSession()
      if (stored) {
        // Confirm the saved session is still valid on the server, not just present in the browser.
        const { error } = await supabase.auth.getUser()
        if (error && [401, 403, 404].includes(error.status ?? 0)) {
          await supabase.auth.signOut({ scope: 'local' })
          stored = null
        }
      }
      setSession(stored)
      setLoading(false)
    }
    restore()
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!linkError || linkErrorShown) return
    linkErrorShown = true
    toast('error', /denied|cancel/i.test(linkError) ? 'Google sign-in was cancelled.' : `${linkError}. Please try again.`)
    window.history.replaceState(null, '', window.location.pathname)
  }, [toast])

  if (loading) return (
    <main className="loading-screen" role="status" aria-live="polite" aria-busy="true">
      <Bunny mood="idle" />
      <span>Getting your space ready</span>
      <div className="loading-track"><i /></div>
    </main>
  )
  if (!session) return <AuthScreen />
  if (recovering) {
    return <ResetPassword onDone={() => { sessionStorage.removeItem(RECOVERY_KEY); setRecovering(false) }} />
  }
  return <Platform key={session.user.id} session={session} />
}
