import { InstallButton } from '../components/InstallButton'
import type { ReactNode } from 'react'
import { Bunny, type BunnyMood } from './Bunny'
import './auth.css'

export function AuthLayout({ mood, children }: { mood: BunnyMood; children: ReactNode }) {
  return (
    <main className="au-page">
      <div className="au-layout">
        <aside className="au-stage">
          <p className="au-brand"><img src="/logo.png" alt="" width="40" height="40" />Kiki<span>Chat</span></p>
          <div className="au-mascot"><Bunny mood={mood} /></div>
          <div className="au-slogan">
            <strong>Share your world</strong>
            <span>Post videos and photos, follow people you like, and grow together.</span>
          </div>
          <InstallButton />
        </aside>
        <section className="au-panel" aria-label="Account access">{children}</section>
      </div>
    </main>
  )
}
