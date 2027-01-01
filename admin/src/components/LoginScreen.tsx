import { useState, type FormEvent } from 'react'
import { ArrowRight, KeyRound, ShieldCheck } from 'lucide-react'

type Props = {
  onSubmit: (identifier: string, password: string) => Promise<void>
  busy: boolean
  error: string
}

export function LoginScreen({ onSubmit, busy, error }: Props) {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void onSubmit(identifier.trim(), password)
  }

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-brand"><span className="brand-mark">K</span><span>KikiChat <i>Admin</i></span></div>
        <div className="login-heading">
          <span className="eyebrow"><ShieldCheck size={14} /> Secure console</span>
          <h1 id="login-title">Administrator<br /><span>sign in.</span></h1>
          <p>Use your existing KikiChat administrator account. Access is checked by the backend for every protected operation.</p>
        </div>
        <form className="login-form" onSubmit={submit}>
          <label>
            <span>Email or username</span>
            <input type="text" autoComplete="username" required maxLength={254} value={identifier} onChange={(event) => setIdentifier(event.target.value)} placeholder="name@kikichat.com" />
          </label>
          <label>
            <span>Password</span>
            <div className="password-control"><KeyRound size={16} /><input type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" /></div>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary login-submit" type="submit" disabled={busy || !identifier.trim() || !password}>
            {busy ? 'Verifying access…' : 'Sign in securely'} {!busy && <ArrowRight size={17} />}
          </button>
        </form>
        <div className="login-foot"><ShieldCheck size={15} /><span>Only accounts already present in the server-side administrator roster can enter. Public administrator registration is disabled.</span></div>
      </section>
      <div className="login-side" aria-hidden="true">
        <div className="side-orbit"><span /><span /><span /></div>
        <p className="side-kicker">KIKICHAT / TRUST &amp; OPERATIONS</p>
        <h2>Keep the<br /><em>community</em><br />safe.</h2>
        <p className="side-note">One secure place for moderation, support and platform operations.</p>
        <span className="side-version">ADMIN CONTROL CENTER · 01</span>
      </div>
    </main>
  )
}
