import { EmojiField } from '../emoji/EmojiField'
import { useEffect, useState, type FormEvent } from 'react'
import { Database, KeyRound, LifeBuoy, Mail, MonitorSmartphone, Palette, PlayCircle, UserRound } from 'lucide-react'
import { go } from './route'
import { useToast } from '../components/toast-context'
import { api } from '../lib/api'
import { supabase } from '../lib/supabase'
import { AccountSections } from './AccountSections'
import { avatarOf, safeUrl, type Profile } from './data'
import { DEFAULTS, getPrefs, setPrefs, type Prefs } from './prefs'

const SECTIONS = [
  { name: 'Edit profile', icon: UserRound, about: 'How others see you' },
  { name: 'Appearance', icon: Palette, about: 'Colour, text size and layout' },
  { name: 'Playback', icon: PlayCircle, about: 'Video behaviour' },
  { name: 'Email', icon: Mail, about: 'Where we reach you' },
  { name: 'Password', icon: KeyRound, about: 'Keep your account safe' },
  { name: 'Sessions', icon: MonitorSmartphone, about: 'Signed-in devices' },
  { name: 'Your data', icon: Database, about: 'Download a copy' },
  { name: 'Personal info', icon: UserRound, about: 'Private: only you can see this' },
  { name: 'Privacy', icon: KeyRound, about: 'Messaging, read receipts and blocking' },
  { name: 'Notifications', icon: Mail, about: 'Choose what you hear about' },
  { name: 'Delete account', icon: Database, about: 'Permanent' },
  { name: 'Help Center', icon: LifeBuoy, about: 'Get help from KikiChat support' },
] as const
function usernameProblem(name: string) {
  if (name.length < 3 || name.length > 30) return 'Use 3 to 30 characters.'
  if (!/^[a-z0-9_.]+$/.test(name)) return 'Only letters, numbers, periods and underscores.'
  if (/^\.|\.$|\.\./.test(name)) return 'Periods can’t be first, last or doubled.'
  return ''
}

const COLOURS = ['orange', 'blue', 'pink', 'green', 'purple']

export function Settings({ me, email, profile, onChanged }: { me: string; email: string; profile: Profile | null; onChanged: () => Promise<void> }) {
  const toast = useToast()
  const [section, setSection] = useState<(typeof SECTIONS)[number]['name']>('Edit profile')
  const [prefs, setState] = useState(getPrefs)
  const save = (change: Partial<Prefs>) => { const next = { ...prefs, ...change }; setPrefs(next); setState(next) }
  const [form, setForm] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [mobileDetail, setMobileDetail] = useState(false)

  useEffect(() => {
    if (profile) setForm({ full_name: profile.full_name, username: profile.username, biography: profile.biography ?? '', website: profile.website ?? '' })
  }, [profile])

  const field = (name: string, label: string, type = 'text', auto = 'off') => (
    <label>{label}
      {type === 'text' && name === 'full_name' ? <EmojiField><input className="field" aria-label={label} autoComplete={auto} value={form[name] ?? ''} onChange={(e) => setForm({ ...form, [name]: e.target.value })} /></EmojiField>
        : <input className="field" type={type} autoComplete={auto} value={form[name] ?? ''} onChange={(e) => setForm({ ...form, [name]: e.target.value })} />}
    </label>
  )

  /** Runs one save, showing its error or success message. */
  const run = (action: () => Promise<string>) => async (event?: FormEvent) => {
    event?.preventDefault()
    setBusy(true)
    try { toast('success', await action()) } catch (error) { toast('error', (error as Error).message) }
    setBusy(false)
  }

  const [taken, setTaken] = useState({ name: '', used: false })
  const wanted = form.username ?? ''
  const changed = wanted !== (profile?.username ?? '')
  const problem = changed ? usernameProblem(wanted) : ''
  useEffect(() => {
    if (!changed || problem) return
    let live = true
    const timer = setTimeout(async () => {
      // _ is a wildcard in LIKE, so it is escaped.
      const { data, error } = await supabase.from('profiles').select('id').ilike('username', wanted.replace(/_/g, '\\_')).neq('id', me).limit(1)
      if (live && !error) setTaken({ name: wanted, used: data.length > 0 })
    }, 350)
    return () => { live = false; clearTimeout(timer) }
  }, [wanted, changed, problem, me])
  const checked = taken.name === wanted
  const status = !changed ? '' : problem || (!checked ? 'Checking…' : taken.used ? 'That username is taken.' : 'Username is available.')
  const usernameOk = !changed || (!problem && checked && !taken.used)

  const saveProfile = run(async () => {
    const username = form.username.trim().toLowerCase()
    if (username !== profile?.username && usernameProblem(username)) throw new Error(usernameProblem(username))
    const typed = form.website.trim()
    const website = typed ? safeUrl(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`)?.href : ''
    if (website === undefined) throw new Error('Enter a valid website address.')
    const { error } = await supabase.from('profiles')
      .update({ full_name: form.full_name.trim(), username, biography: form.biography.trim(), website }).eq('id', me)
    if (error?.code === '23505') throw new Error('That username is taken.')
    if (error?.code === 'PGRST204') throw new Error('Run the profile_website database file first.')
    if (error) throw new Error('Could not save your profile.')
    await onChanged()
    return 'Profile saved.'
  })

  const changeEmail = run(async () => {
    const { error } = await supabase.auth.updateUser({ email: form.email?.trim() }, { emailRedirectTo: window.location.origin })
    if (error) throw error
    return 'Check your email to confirm the change.'
  })

  const changePassword = run(async () => {
    const next = form.next ?? ''
    if (next.length < 8 || !/[a-z]/i.test(next) || !/\d/.test(next)) throw new Error('Use 8 or more characters with a letter and a number.')
    if (next !== form.repeat) throw new Error('The new passwords do not match.')
    const check = await supabase.auth.signInWithPassword({ email, password: form.current ?? '' })
    if (check.error) throw new Error('Your current password is not correct.')
    const { error } = await supabase.auth.updateUser({ password: next })
    if (error) throw error
    setForm((old) => ({ ...old, current: '', next: '', repeat: '' }))
    return 'Password changed.'
  })

  const sendReset = run(async () => (await api.forgotPassword(email)).message)

  const logoutAll = run(async () => {
    const { error } = await supabase.auth.signOut({ scope: 'global' })
    if (error) throw new Error('Could not sign out of all devices.')
    return 'Signed out on all devices.'
  })

  const uploadAvatar = (file?: File) => run(async () => {
    if (!file) throw new Error('Choose a picture.')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5_000_000) throw new Error('Use a JPG, PNG or WebP under 5 MB.')
    const path = `${me}/avatar.${file.type.split('/')[1]}`
    const { error } = await supabase.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type })
    if (error) throw new Error('Could not upload the picture.')
    const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
    const update = await supabase.from('profiles').update({ avatar_url: `${url}?v=${Date.now()}` }).eq('id', me)
    if (update.error) throw new Error('Could not save the picture.')
    await onChanged()
    return 'Picture updated.'
  })()

  const download = run(async () => {
    const results = await Promise.all([
      supabase.from('profiles').select('*').eq('id', me),
      supabase.from('posts').select('*').eq('user_id', me),
      supabase.from('follows').select('*').or(`follower_id.eq.${me},following_id.eq.${me}`),
    ])
    if (results.some((r) => r.error)) throw new Error('Could not collect your data.')
    const [account, posts, follows] = results.map((r) => r.data)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify({ email, account, posts, follows }, null, 2)], { type: 'application/json' }))
    link.download = 'kikichat-data.json'
    link.click()
    URL.revokeObjectURL(link.href)
    return 'Download started.'
  })

  const choice = (label: string, key: 'text' | 'feed', options: string[]) => (
    <div className="setting-row"><span>{label}</span>
      <div className="segmented">{options.map((o) => <button type="button" key={o} aria-pressed={prefs[key] === o} onClick={() => save({ [key]: o })}>{o}</button>)}</div>
    </div>
  )
  const toggle = (label: string, key: 'motion' | 'autoplay', hint: string) => (
    <label className="setting-row"><span>{label}<small>{hint}</small></span>
      <input type="checkbox" role="switch" className="switch" checked={prefs[key]} onChange={(e) => save({ [key]: e.target.checked })} />
    </label>
  )

  return (
    <div className="settings settings-v2">
      <nav className={mobileDetail ? "settings-nav mobile-hidden" : "settings-nav"} aria-label="Settings">
        <h1>Settings</h1>
        {SECTIONS.map(({ name, icon: Icon }) => <button key={name} className={section === name ? 'active' : ''} onClick={() => { if (name === 'Help Center') go('help'); else { setSection(name); setMobileDetail(true) } }}><Icon size={18} />{name}</button>)}
      </nav>
      <section className={mobileDetail ? "settings-detail mobile-detail" : "settings-detail"}>
        <button type="button" className="settings-mobile-back" onClick={() => setMobileDetail(false)}>← All settings</button>
        <h2>{section}</h2>
        <p className="muted">{SECTIONS.find((item) => item.name === section)!.about}</p>
        {section === 'Help Center' && <div className="setting-list"><p className="muted">Get guided help for account access, security, reports and app issues.</p><button type="button" className="primary-button" onClick={() => go('help')}>Open Help Center</button></div>}
        {section === 'Edit profile' && (
          <form onSubmit={saveProfile}>
            <div className="setting-row">
              <img className="settings-avatar" src={avatarOf(profile)} alt="Your avatar" />
              <label className="secondary-button">Change photo<input type="file" hidden accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => { uploadAvatar(e.target.files?.[0]); e.target.value = '' }} /></label>
            </div>
            {field('full_name', 'Full name', 'text', 'name')}
            <label>Username
              <input className="field" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30} value={wanted} aria-invalid={!usernameOk}
                onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s/g, '') })} />
              <small className="muted" role="status" style={{ color: status && !usernameOk && status !== 'Checking…' ? '#ff6b81' : undefined }}>{status || '3–30 characters: letters, numbers, periods and underscores.'}</small>
            </label>
            <label>Bio
              <EmojiField><textarea aria-label="Bio" className="field" rows={3} maxLength={160} value={form.biography ?? ''} onChange={(e) => setForm({ ...form, biography: e.target.value })} /></EmojiField>
              <small className="muted">{(form.biography ?? '').length}/160</small>
            </label>
            {field('website', 'Website')}
            <button className="primary-button" disabled={busy || !profile || !usernameOk}>Save changes</button>
          </form>
        )}
        {['Personal info', 'Privacy', 'Notifications', 'Delete account'].includes(section) && <AccountSections key={section} section={section} me={me} email={email} />}
        {section === 'Appearance' && (
          <div className="setting-list">
            <div className="setting-row"><span>Accent colour</span>
              <div className="swatches">{COLOURS.map((c) => <button type="button" key={c} data-colour={c} aria-label={c} aria-pressed={prefs.accent === c} onClick={() => save({ accent: c })} />)}</div>
            </div>
            {choice('Text size', 'text', ['small', 'normal', 'large'])}
            {choice('Feed width', 'feed', ['compact', 'standard'])}
            {toggle('Animations', 'motion', 'Turn off to reduce movement')}
            <button type="button" className="secondary-button" onClick={() => save(DEFAULTS)}>Reset to defaults</button>
          </div>
        )}
        {section === 'Playback' && (
          <div className="setting-list">{toggle('Autoplay videos', 'autoplay', 'Muted videos play as you scroll')}</div>
        )}
        {section === 'Your data' && (
          <form onSubmit={download}>
            <p className="muted">Get your profile, posts and follows as a JSON file.</p>
            <button className="primary-button" disabled={busy}>Download my data</button>
          </form>
        )}
        {section === 'Email' && (
          <form onSubmit={changeEmail}>
            <p className="muted">Current email: {email}</p>
            {field('email', 'New email', 'email', 'email')}
            <button className="primary-button" disabled={busy || !form.email}>Change email</button>
          </form>
        )}
        {section === 'Password' && (
          <form onSubmit={changePassword}>
            {field('current', 'Current password', 'password', 'current-password')}
            {field('next', 'New password', 'password', 'new-password')}
            {field('repeat', 'Repeat new password', 'password', 'new-password')}
            <button className="primary-button" disabled={busy}>Change password</button>
            <button type="button" className="secondary-button" disabled={busy} onClick={() => sendReset()}>Email me a reset link</button>
          </form>
        )}
        {section === 'Sessions' && (
          <form onSubmit={logoutAll}>
            <p className="muted">Sign out everywhere, including this device.</p>
            <button className="primary-button" disabled={busy}>Log out of all devices</button>
          </form>
        )}
      </section>
    </div>
  )
}
