import { lazy, Suspense, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Bunny } from './auth/Bunny'
import { API_URL } from './config'
import { Download, LifeBuoy, LogOut, ShieldAlert } from 'lucide-react'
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


function SuspendedAccount({ profile, session, onSignOut }: { profile: any; session: Session; onSignOut: () => void }) {
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const download = async () => {
    setDownloading(true); setError('')
    try {
      const response = await fetch(`${API_URL}/api/auth/data-export`, { headers: { Authorization: `Bearer ${session.access_token}` } })
      if (!response.ok) throw new Error('Your information could not be prepared. Please try again.')
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a'); a.href = url; a.download = 'kikichat-my-information.json'; a.click()
      URL.revokeObjectURL(url)
    } catch (e) { setError(e instanceof Error ? e.message : 'Download failed.') }
    finally { setDownloading(false) }
  }
  return <main style={{minHeight:'100vh',background:'#000',color:'#fff',display:'grid',placeItems:'center',padding:24}}>
    <section style={{width:'min(100%,560px)',textAlign:'center',display:'grid',gap:18}}>
      {profile?.avatar_url ? <img src={profile.avatar_url} alt="Your profile" style={{width:92,height:92,borderRadius:'50%',objectFit:'cover',margin:'0 auto',border:'2px solid #555'}}/> : <div style={{width:92,height:92,borderRadius:'50%',border:'2px solid #555',display:'grid',placeItems:'center',margin:'0 auto'}}><ShieldAlert size={40}/></div>}
      <div><p style={{color:'#aaa',fontWeight:700}}>KIKICHAT ACCOUNT STATUS</p><h1 style={{fontSize:32,margin:'8px 0'}}>Your account has been suspended</h1><p style={{color:'#ccc',lineHeight:1.6}}>Hi {profile?.full_name || profile?.username || 'there'}, access to KikiChat features is temporarily restricted.</p></div>
      <div style={{background:'#171717',borderRadius:16,padding:18,textAlign:'left'}}><b>Reason for suspension</b><p style={{color:'#ddd',lineHeight:1.5}}>{profile?.suspension_reason || 'Please contact the Help Center for more information.'}</p>{profile?.suspended_until && <small style={{color:'#aaa'}}>Review date: {new Date(profile.suspended_until).toLocaleString()}</small>}</div>
      <button onClick={download} disabled={downloading} style={{background:'#fff',color:'#000',border:0,borderRadius:12,padding:15,fontWeight:800,cursor:'pointer',display:'flex',gap:10,justifyContent:'center',alignItems:'center'}}><Download size={18}/>{downloading?'Preparing your information…':'Download your information'}</button>
      {error&&<p role="alert" style={{color:'#ff8888'}}>{error}</p>}
      <a href="/help" style={{color:'#fff',fontWeight:800,display:'flex',justifyContent:'center',gap:9,alignItems:'center'}}><LifeBuoy size={18}/> Help Center — contact an administrator</a>
      <button onClick={onSignOut} style={{background:'transparent',color:'#bbb',border:'1px solid #555',borderRadius:12,padding:12,cursor:'pointer',display:'flex',justifyContent:'center',gap:8,alignItems:'center'}}><LogOut size={16}/> Sign out</button>
      <small style={{color:'#777'}}>Your account data remains yours. You can download an export and contact support to request a review.</small>
    </section>
  </main>
}

export default function App() {
  const toast = useToast()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [recovering, setRecovering] = useState(() => sessionStorage.getItem(RECOVERY_KEY) === '1')
  const [accountGate, setAccountGate] = useState<{status:string; profile:any} | null>(null)
  const [statusChecked, setStatusChecked] = useState(false)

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
    let active = true
    if (!session?.access_token) { setAccountGate(null); setStatusChecked(true); return }
    setStatusChecked(false)
    fetch(`${API_URL}/api/auth/account-status`, { headers: { Authorization: `Bearer ${session.access_token}` } })
      .then(async response => { if (!response.ok) throw new Error('Could not verify account status'); return response.json() })
      .then(result => { if (active) setAccountGate({ status: result.status, profile: result.profile }) })
      .catch(() => { if (active) setAccountGate({ status: 'unavailable', profile: null }) })
      .finally(() => { if (active) setStatusChecked(true) })
    return () => { active = false }
  }, [session?.access_token])

  useEffect(() => {
    if (!linkError || linkErrorShown) return
    linkErrorShown = true
    toast('error', /denied|cancel/i.test(linkError) ? 'Google sign-in was cancelled.' : `${linkError}. Please try again.`)
    window.history.replaceState(null, '', window.location.pathname)
  }, [toast])

  const publicPath = window.location.pathname.replace(/\/$/, '')
  if (publicPath === '/about') return <Suspense fallback={<main className="loading-screen"><span>Loading About KikiChat…</span></main>}><AboutPage /></Suspense>
  if (publicPath === '/privacy') return <Suspense fallback={<main className="loading-screen"><span>Loading Privacy Policy…</span></main>}><LegalPage kind="privacy" /></Suspense>
  if (publicPath === '/terms') return <Suspense fallback={<main className="loading-screen"><span>Loading Terms of Service…</span></main>}><LegalPage kind="terms" /></Suspense>
  if (publicPath === '/help' || publicPath === '/help-center') return <Suspense fallback={<main className="loading-screen"><span>Loading Help Center…</span></main>}><HelpCenterPage /></Suspense>
  if (loading) return (
    <main className="loading-screen" role="status" aria-live="polite" aria-busy="true">
      <Bunny mood="idle" />
      <span>Getting your space ready</span>
      <div className="loading-track"><i /></div>
    </main>
  )
  if (!session) return <Suspense fallback={<main className="loading-screen" role="status"><Bunny mood="idle" /><span>Opening your sign-in…</span></main>}><AuthScreen /></Suspense>
  if (session && !statusChecked) return <main className="loading-screen"><Bunny mood="idle"/><span>Checking account status…</span></main>
  if (session && accountGate?.status === 'suspended') return <SuspendedAccount profile={accountGate.profile} session={session} onSignOut={() => void supabase.auth.signOut()} />
  if (session && accountGate?.status === 'unavailable') return <main className="loading-screen"><p>We could not verify your account status.</p><button onClick={() => window.location.reload()}>Try again</button></main>
  if (recovering) {
    return <Suspense fallback={<main className="loading-screen" role="status"><Bunny mood="idle" /><span>Preparing password reset…</span></main>}>
      <ResetPassword onDone={() => { sessionStorage.removeItem(RECOVERY_KEY); setRecovering(false) }} />
    </Suspense>
  }
  return <Suspense fallback={<main className="loading-screen" role="status"><Bunny mood="idle" /><span>Getting your space ready</span><div className="loading-track"><i /></div></main>}>
    <Platform key={session.user.id} session={session} />
  </Suspense>
}
