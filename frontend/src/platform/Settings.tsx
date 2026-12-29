import { EmojiField } from '../emoji/EmojiField'
import { useEffect, useState, type FormEvent } from 'react'
import { Bell, ChevronRight, Database, FileText, KeyRound, Languages, LifeBuoy, LockKeyhole, Mail, MessageCircle, MonitorSmartphone, Palette, PlayCircle, ShieldBan, ShieldCheck, UserRound, VolumeX, type LucideIcon } from 'lucide-react'
import { go } from './route'
import { useToast } from '../components/toast-context'
import { api } from '../lib/api'
import { supabase } from '../lib/supabase'
import { AccountSections } from './AccountSections'
import { avatarOf, safeUrl, type Profile } from './data'
import { DEFAULTS, normalizeLanguage, setPrefs, usePrefs, type Prefs } from './prefs'
import { LanguagePicker } from './LanguagePicker'
import { translate } from './i18n'

const GROUPS = [
  { title: 'Account', items: [
    { name: 'Edit profile', icon: UserRound, about: 'Name, username, bio, avatar and links' },
    { name: 'Personal info', icon: UserRound, about: 'Private contact and personal details' },
    { name: 'Email', icon: Mail, about: 'Change and confirm your email address' },
    { name: 'Password', icon: KeyRound, about: 'Password and login protection' },
    { name: 'Account status', icon: ShieldCheck, about: 'Verification and account standing' },
    { name: 'Sessions', icon: MonitorSmartphone, about: 'Current login and sign out everywhere' },
    { name: 'Your data', icon: Database, about: 'Download a copy of your information' },
    { name: 'Deactivate or delete', icon: Database, about: 'Take a break or permanently close your account' },
  ] },
  { title: 'Security & privacy', items: [
    { name: 'Privacy', icon: LockKeyhole, about: 'Private account, activity status and message controls' },
    { name: 'Blocked accounts', icon: ShieldBan, about: 'Review people you have blocked' },
    { name: 'Muted & restricted', icon: VolumeX, about: 'Manage quieter interactions' },
    { name: 'Two-factor authentication', icon: ShieldCheck, about: 'Add an extra sign-in verification step' },
  ] },
  { title: 'Notifications', items: [
    { name: 'Notifications', icon: Bell, about: 'Push, email and in-app alerts' },
  ] },
  { title: 'Interactions & content', items: [
    { name: 'Interactions', icon: MessageCircle, about: 'Comments, tags, mentions and hidden words' },
    { name: 'Playback', icon: PlayCircle, about: 'Autoplay and data usage' },
  ] },
  { title: 'Preferences & display', items: [
    { name: 'Appearance', icon: Palette, about: 'Theme, accent, text size and layout' },
    { name: 'Language & accessibility', icon: Languages, about: 'Language, motion and readability' },
  ] },
  { title: 'Help, legal & about', items: [
    { name: 'Help Center', icon: LifeBuoy, about: 'Get help from KikiChat support' },
    { name: 'Legal & about', icon: FileText, about: 'Terms, privacy and app information' },
  ] },
] as const
type SettingItem = { name: string; icon: LucideIcon; about: string }
const SECTIONS: SettingItem[] = GROUPS.reduce<SettingItem[]>((all, group) => all.concat(group.items as readonly SettingItem[]), [])
function usernameProblem(name: string) {
  if (name.length < 3 || name.length > 30) return 'Use 3 to 30 characters.'
  if (!/^[a-z0-9_.]+$/.test(name)) return 'Only letters, numbers, periods and underscores.'
  if (/^\.|\.$|\.\./.test(name)) return 'Periods can’t be first, last or doubled.'
  return ''
}

const COLOURS = ['orange', 'blue', 'pink', 'green', 'purple']

function TwoFactorSettings() {
  const toast = useToast()
  const [factor, setFactor] = useState('')
  const [qr, setQr] = useState('')
  const [secret, setSecret] = useState('')
  const [challenge, setChallenge] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { void supabase.auth.mfa.listFactors().then(({ data }) => { const item = data?.totp?.find((x) => x.status === 'verified'); if (item) setFactor(item.id) }) }, [])
  const start = async () => {
    setBusy(true)
    const result = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'KikiChat authenticator' })
    setBusy(false)
    if (result.error) return toast('error', 'Could not start two-factor setup.')
    setFactor(result.data.id); setQr(result.data.totp.qr_code); setSecret(result.data.totp.secret)
    const next = await supabase.auth.mfa.challenge({ factorId: result.data.id })
    if (next.error) return toast('error', 'Could not create a verification challenge.')
    setChallenge(next.data.id)
  }
  const verify = async () => {
    if (!factor || !challenge || !code.trim()) return
    setBusy(true)
    const result = await supabase.auth.mfa.verify({ factorId: factor, challengeId: challenge, code: code.trim() })
    setBusy(false)
    if (result.error) return toast('error', 'That verification code was not accepted.')
    setQr(''); setSecret(''); setChallenge(''); setCode('')
    toast('success', 'Two-factor authentication enabled.')
  }
  const disable = async () => {
    if (!factor) return
    setBusy(true)
    const result = await supabase.auth.mfa.unenroll({ factorId: factor })
    setBusy(false)
    if (result.error) return toast('error', 'Could not disable two-factor authentication.')
    setFactor(''); toast('success', 'Two-factor authentication disabled.')
  }
  return <div className="setting-list">
    {factor && !qr ? <><div className="setting-row"><span>Authenticator app</span><strong>Enabled</strong></div><button className="secondary-button" disabled={busy} onClick={() => void disable()}>Turn off 2FA</button></>
      : qr ? <><img className="settings-qr" src={qr.startsWith('data:') ? qr : undefined} alt="Scan this QR code with your authenticator app" /><p className="muted">If you cannot scan it, enter this secret manually: <strong>{secret}</strong></p><input className="field" inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit verification code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}/><button className="primary-button" disabled={busy || code.length < 6} onClick={() => void verify()}>Verify and enable</button></>
      : <><p className="muted">Two-factor authentication is currently off.</p><button className="primary-button" disabled={busy} onClick={() => void start()}>Set up authenticator</button></>}
  </div>
}

export function Settings({ me, email, profile, onChanged }: { me: string; email: string; profile: Profile | null; onChanged: () => Promise<void> }) {
  const toast = useToast()
  const [section, setSection] = useState<(typeof SECTIONS)[number]['name']>('Edit profile')
  const prefs = usePrefs()
  const t = (value: string) => translate(value, prefs.language)
  const save = (change: Partial<Prefs>) => {
    const previous = prefs
    const next = { ...prefs, ...change }
    setPrefs(next)
    void supabase.from('user_settings').upsert({
      user_id: me, theme: next.theme, language: next.language,
      reduce_motion: !next.motion, text_scale: next.text,
      accent_color: next.accent, feed_width: next.feed,
      autoplay_videos: next.autoplay
    }).then(({ error }) => {
      if (error) { setPrefs(previous); toast('error', 'Could not save your preferences.') }
      else toast('success', 'Changes saved.')
    })
  }
  const [form, setForm] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [mobileDetail, setMobileDetail] = useState(false)

  useEffect(() => {
    let live = true
    void supabase.from('user_settings').select('theme,language,reduce_motion,text_scale,autoplay_videos,accent_color,feed_width').eq('user_id', me).maybeSingle().then(({ data }) => {
      if (!live || !data) return
      const next = { ...prefs, theme: data.theme ?? 'dark', language: normalizeLanguage(data.language ?? 'en'),
        motion: !(data.reduce_motion ?? false), text: data.text_scale ?? 'normal', autoplay: data.autoplay_videos ?? true,
        accent: data.accent_color ?? 'orange', feed: data.feed_width ?? 'standard' }
      setPrefs(next)
    })
    return () => { live = false }
  }, [me])

  useEffect(() => {
    if (profile) setForm({ full_name: profile.full_name, username: profile.username, biography: profile.biography ?? '', website: profile.website ?? '' })
  }, [profile])

  const field = (name: string, label: string, type = 'text', auto = 'off') => (
    <label>{t(label)}
      {type === 'text' && name === 'full_name' ? <EmojiField><input className="field" aria-label={t(label)} autoComplete={auto} value={form[name] ?? ''} onChange={(e) => setForm({ ...form, [name]: e.target.value })} /></EmojiField>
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
    if (!form.emailPassword) throw new Error('Enter your current password to confirm this change.')
    const check = await supabase.auth.signInWithPassword({ email, password: form.emailPassword })
    if (check.error) throw new Error('Your current password is not correct.')
    const { error } = await supabase.auth.updateUser({ email: form.email?.trim() }, { emailRedirectTo: window.location.origin })
    if (error) throw error
    setForm((old) => ({ ...old, emailPassword: '' }))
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
    <div className="setting-row"><span>{t(label)}</span>
      <div className="segmented">{options.map((o) => <button type="button" key={o} aria-pressed={prefs[key] === o} onClick={() => save({ [key]: o })}>{t(o)}</button>)}</div>
    </div>
  )
  const toggle = (label: string, key: 'motion' | 'autoplay', hint: string) => (
    <label className="setting-row"><span>{t(label)}<small>{t(hint)}</small></span>
      <input type="checkbox" role="switch" className="switch" checked={prefs[key]} onChange={(e) => save({ [key]: e.target.checked })} />
    </label>
  )

  return (
    <div className="settings settings-v2">
      <nav className={mobileDetail ? "settings-nav mobile-hidden" : "settings-nav"} aria-label="Settings">
        <h1>{t('Settings')}</h1>
        <p className="settings-nav-subtitle">{t('Manage your KikiChat experience')}</p>
        {GROUPS.map((group) => <div className="settings-group" key={group.title}>
          <h3>{t(group.title)}</h3>
          {group.items.map(({ name, icon: Icon, about }) => <button key={name} className={section === name ? 'active' : ''} onClick={() => { if (name === 'Help Center') go('help'); else { setSection(name); setMobileDetail(true) } }}>
            <Icon size={18} /><span><strong>{t(name)}</strong><small>{t(about)}</small></span><ChevronRight size={16} className="settings-chevron" />
          </button>)}
        </div>)}
        <button className="settings-logout" onClick={async () => { const { error } = await supabase.auth.signOut({ scope: 'local' }); if (error) toast('error', 'Could not sign out. Try again.'); else toast('success', 'Signed out.') }}>{t('Log out')}</button>
      </nav>
      <section className={mobileDetail ? "settings-detail mobile-detail" : "settings-detail"}>
        <button type="button" className="settings-mobile-back" onClick={() => setMobileDetail(false)}>← {t('All settings')}</button>
        <h2>{t(section)}</h2>
        <p className="muted">{t(SECTIONS.find((item) => item.name === section)!.about)}</p>
        {section === 'Account status' && <div className="setting-list">
          <div className="setting-row"><span>{t('Account standing')}<small>{t("Your account's current platform status")}</small></span><strong>{(profile as (Profile & { account_status?: string }) | null)?.account_status ?? 'Active'}</strong></div>
          <div className="setting-row"><span>{t('Moderation warnings')}<small>{t('Warnings currently associated with your account')}</small></span><strong>{(profile as (Profile & { warning_count?: number }) | null)?.warning_count ?? 0}</strong></div>
          <p className="muted">Verification badges are issued by KikiChat after review. Contact support through the Help Center if you believe your status is incorrect.</p>
        </div>}
        {section === 'Interactions' && <div className="setting-list">
          <p className="muted">Choose who can interact with your posts and profile. These controls are stored with your account.</p>
          <AccountSections key="interaction-controls" section="Interactions" me={me} email={email} />
        </div>}
        {section === 'Language & accessibility' && <div className="setting-list">
          <LanguagePicker value={prefs.language} onChange={(language) => save({ language })} />
          <label className="setting-row">{t('Reduce motion')}<input type="checkbox" role="switch" className="switch" checked={!prefs.motion} onChange={(e) => save({ motion: !e.target.checked })} /></label>
          <label className="setting-row">{t('Larger text')}<input type="checkbox" role="switch" className="switch" checked={prefs.text === 'large'} onChange={(e) => save({ text: e.target.checked ? 'large' : 'normal' })} /></label>
          <p className="muted">Accessibility preferences are saved to this account and applied on this device.</p>
        </div>}
        {section === 'Legal & about' && <div className="setting-list">
          <a className="settings-link-row" href="/terms" target="_blank" rel="noreferrer"><span>{t('Terms of Service')}</span><ChevronRight size={17}/></a>
          <a className="settings-link-row" href="/privacy" target="_blank" rel="noreferrer"><span>{t('Privacy Policy')}</span><ChevronRight size={17}/></a>
          <div className="setting-row"><span>KikiChat</span><strong>{t('Community platform')}</strong></div>
          <button className="secondary-button" type="button" onClick={() => go('help')}>{t('Report a problem / Help Center')}</button>
        </div>}
        {section === 'Two-factor authentication' && <div className="setting-list">
          <p className="muted">Use an authenticator app to add a second sign-in step. If MFA is not configured for this project, Supabase will report that when you start setup.</p>
          <TwoFactorSettings />
        </div>}
        {section === 'Help Center' && <div className="setting-list"><p className="muted">Get guided help for account access, security, reports and app issues.</p><button type="button" className="primary-button" onClick={() => go('help')}>Open Help Center</button></div>}
        {section === 'Edit profile' && (
          <form onSubmit={saveProfile}>
            <div className="setting-row">
              <img className="settings-avatar" src={avatarOf(profile)} alt="Your avatar" />
              <label className="secondary-button">{t('Change photo')}<input type="file" hidden accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => { uploadAvatar(e.target.files?.[0]); e.target.value = '' }} /></label>
            </div>
            {field('full_name', 'Full name', 'text', 'name')}
            <label>{t('Username')}
              <input className="field" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30} value={wanted} aria-invalid={!usernameOk}
                onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s/g, '') })} />
              <small className="muted" role="status" style={{ color: status && !usernameOk && status !== 'Checking…' ? '#ff6b81' : undefined }}>{status || '3–30 characters: letters, numbers, periods and underscores.'}</small>
            </label>
            <label>{t('Bio')}
              <EmojiField><textarea aria-label="Bio" className="field" rows={3} maxLength={160} value={form.biography ?? ''} onChange={(e) => setForm({ ...form, biography: e.target.value })} /></EmojiField>
              <small className="muted">{(form.biography ?? '').length}/160</small>
            </label>
            {field('website', 'Website')}
            <button className="primary-button" disabled={busy || !profile || !usernameOk}>{t('Save changes')}</button>
          </form>
        )}
        {['Personal info', 'Privacy', 'Notifications', 'Blocked accounts', 'Muted & restricted', 'Deactivate or delete'].includes(section) && <AccountSections key={section} section={section} me={me} email={email} />}
        {section === 'Appearance' && (
          <div className="setting-list">
            <label className="setting-row"><span>{t('Theme')}<small>{t('Choose how KikiChat looks on this device')}</small></span><select className="field" value={prefs.theme} onChange={(e)=>save({theme:e.target.value as Prefs['theme']})}><option value="dark">Dark</option><option value="light">Light</option><option value="system">System</option></select></label>
            <div className="setting-row"><span>{t('Accent colour')}</span>
              <div className="swatches">{COLOURS.map((c) => <button type="button" key={c} data-colour={c} aria-label={c} aria-pressed={prefs.accent === c} onClick={() => save({ accent: c })} />)}</div>
            </div>
            {choice('Text size', 'text', ['small', 'normal', 'large'])}
            {choice('Feed width', 'feed', ['compact', 'standard'])}
            {toggle('Animations', 'motion', 'Turn off to reduce movement')}
            <button type="button" className="secondary-button" onClick={() => save(DEFAULTS)}>Reset to defaults</button>
          </div>
        )}
        {section === 'Playback' && (
          <div className="setting-list">{toggle('Autoplay videos', 'autoplay', 'Muted videos play as you scroll')}
            <AccountSections key="playback-options" section="Playback" me={me} email={email} /></div>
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
            {field('emailPassword', 'Current password', 'password', 'current-password')}
            <button className="primary-button" disabled={busy || !form.email || !form.emailPassword}>Change email</button>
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
            <p className="muted">This browser session is active. Supabase does not expose a safe per-device session inventory to the public client, so you can revoke all other sessions at once.</p>
            <button className="primary-button" disabled={busy}>Log out of all devices</button>
          </form>
        )}
      </section>
    </div>
  )
}
