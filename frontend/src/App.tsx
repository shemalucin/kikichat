import { lazy as lazyRecovery } from 'react'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Bunny } from './auth/Bunny'
import { useToast } from './components/toast-context'
import { connectionConfigured, linkError, openedFromRecoveryLink, supabase } from './lib/supabase'
import './App.css'

const AuthScreen = lazy(() => import('./auth/AuthScreen').then((m) => ({ default: m.AuthScreen })))
const ResetPassword = lazy(() => import('./auth/ResetPassword').then((m) => ({ default: m.ResetPassword })))
const Platform = lazy(() => import('./platform/Platform').then((m) => ({ default: m.Platform })))
const AboutPage = lazy(() => import('./platform/AboutPage').then((m) => ({ default: m.AboutPage })))
const LegalPage = lazy(() => import('./platform/LegalPage').then((m) => ({ default: m.LegalPage })))
const HelpCenterPage = lazy(() => import('./platform/HelpCenterPage').then((m) => ({ default: m.HelpCenterPage })))

const RECOVERY_KEY = 'kikichat.recovery'
if (openedFromRecoveryLink) sessionStorage.setItem(RECOVERY_KEY, '1')
let linkErrorShown = false

const PublicRecovery = lazyRecovery(() => import('./platform/Recovery').then(m => ({ default: m.PublicRecovery })))

export default function App() {
  const toast = useToast()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [recovering, setRecovering] = useState(() => sessionStorage.getItem(RECOVERY_KEY) === '1')

  useEffect(() => {
    if(!connectionConfigured){setLoading(false);return}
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

  const publicPath = window.location.pathname.replace(/\/$/, '')
  if (publicPath === '/recover') return <Suspense fallback={null}><PublicRecovery /></Suspense>
  if (publicPath === '/about') return <Suspense fallback={<main className="loading-screen"><span>Loading About KikiChat…</span></main>}><AboutPage /></Suspense>
  if (publicPath === '/privacy') return <Suspense fallback={<main className="loading-screen"><span>Loading Privacy Policy…</span></main>}><LegalPage kind="privacy" /></Suspense>
  if (publicPath === '/help' || publicPath === '/help-center') return <Suspense fallback={<main className="loading-screen"><span>Loading Help Center…</span></main>}><HelpCenterPage /></Suspense>
  if (loading) return (
    <main className="loading-screen" role="status" aria-live="polite" aria-busy="true">
      <Bunny mood="idle" />
      <span>Getting your space ready</span>
      <div className="loading-track"><i /></div>
    </main>
  )
  if (!session) return <Suspense fallback={<main className="loading-screen" role="status"><Bunny mood="idle" /><span>Opening your sign-in…</span></main>}><AuthScreen /></Suspense>
  if (recovering) {
    return <Suspense fallback={<main className="loading-screen" role="status"><Bunny mood="idle" /><span>Preparing password reset…</span></main>}>
      <ResetPassword onDone={() => { sessionStorage.removeItem(RECOVERY_KEY); setRecovering(false) }} />
    </Suspense>
  }
  return <Suspense fallback={<main className="loading-screen" role="status"><Bunny mood="idle" /><span>Getting your space ready</span><div className="loading-track"><i /></div></main>}>
    <Platform key={session.user.id} session={session} />
  </Suspense>
}
