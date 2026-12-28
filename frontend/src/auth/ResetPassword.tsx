import { useState, type FormEvent } from 'react'
import { LoaderCircle, Lock } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useToast } from '../components/toast-context'
import { AuthLayout } from './AuthLayout'
import { Field, RevealButton } from './Field'
import { passwordError } from './validation'

/** Shown after someone opens the password reset link from their email. */
export function ResetPassword({ onDone }: { onDone: () => void }) {
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [shown, setShown] = useState(false)
  const [focused, setFocused] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({})

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const found = {
      password: passwordError(password),
      confirm: confirm !== password ? 'Passwords do not match.' : undefined,
    }
    setErrors(found)
    if (found.password || found.confirm) return
    setBusy(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) {
        setErrors({ form: 'We couldn’t update your password right now. Please wait a moment and try again.' })
        return
      }
      toast('success', 'Password changed.')
      onDone()
    } catch {
      setErrors({ form: 'Please check your internet connection and try again.' })
    } finally {
      setBusy(false)
    }
  }

  const focus = { onFocus: () => setFocused(true), onBlur: () => setFocused(false) }

  return (
    <AuthLayout mood={shown ? 'peeking' : focused ? 'hiding' : 'idle'}>
      <header className="au-heading">
        <h1>Choose a new password</h1>
        <p>Use one you don’t use anywhere else.</p>
      </header>
      <form onSubmit={submit} noValidate>
        <Field label="New password" icon={Lock} type={shown ? 'text' : 'password'} autoComplete="new-password" value={password}
          onChange={(event) => setPassword(event.target.value)} error={errors.password} {...focus}
          trailing={<RevealButton shown={shown} onToggle={() => setShown(!shown)} />} />
        <Field label="Confirm new password" icon={Lock} type={shown ? 'text' : 'password'} autoComplete="new-password" value={confirm}
          onChange={(event) => setConfirm(event.target.value)} error={errors.confirm} {...focus} />
        {errors.form && <div className="au-notice error" role="alert">{errors.form}</div>}
        <button className="au-submit" disabled={busy}>
          {busy && <LoaderCircle size={18} className="au-spin" />}
          {busy ? 'Saving…' : 'Save new password'}
        </button>
      </form>
      <p className="au-footnote">
        <button type="button" className="au-link" onClick={async () => { await supabase.auth.signOut({ scope: 'local' }); onDone() }}>Cancel and sign out</button>
      </p>
    </AuthLayout>
  )
}
