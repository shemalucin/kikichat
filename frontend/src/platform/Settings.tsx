import { AiAssist } from './AiAssist'
import { EmojiField } from '../emoji/EmojiField'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft, BadgeCheck, BarChart3, Bell, ChevronRight, CreditCard, Database, FileText, IdCard, KeyRound, Languages,
  LockKeyhole, Mail, MessageCircle, MonitorSmartphone, Palette, PlayCircle, Search, ShieldBan, ShieldCheck, Sparkles,
  Cloud, Trash2, UserRound, VolumeX, type LucideIcon,
} from 'lucide-react'
import { useToast } from '../components/toast-context'
import { api } from '../lib/api'
import { supabase } from '../lib/supabase'
import { AccountSections } from './AccountSections'
import { disconnectGoogleDrive, getGoogleDriveConnectUrl, getGoogleDriveStatus, type GoogleDriveStatus } from './driveMedia'
import { avatarOf, safeUrl, type Profile } from './data'
import { DEFAULTS, normalizeLanguage, setPrefs, usePrefs, type Prefs } from './prefs'
import { LanguagePicker } from './LanguagePicker'
import { translate } from './i18n'
import { VerifiedName } from './VerifiedBadge'

type SettingItem = { name: string; label: string; icon: LucideIcon; about: string }

const GROUPS: { title: string; items: SettingItem[] }[] = [
  { title: 'Your account', items: [
    { name: 'Edit profile', label: 'Edit Profile', icon: UserRound, about: 'Profile picture, name, username, bio and links' },
    { name: 'Personal info', label: 'Account Information', icon: IdCard, about: 'Contact and personal details' },
    { name: 'Account status', label: 'Account Status', icon: BadgeCheck, about: 'Verification and account standing' },
    { name: 'Your data', label: 'Data and Storage', icon: Database, about: 'Download a copy of your information' },
    { name: 'Deactivate or delete', label: 'Account Management', icon: Trash2, about: 'Deactivate or permanently delete your account' },
  ] },
  { title: 'Security & privacy', items: [
    { name: 'Password', label: 'Password and Security', icon: KeyRound, about: 'Change your password and request reset links' },
    { name: 'Email', label: 'Email', icon: Mail, about: 'Change and confirm your email address' },
    { name: 'Two-factor authentication', label: 'Two-Factor Authentication', icon: LockKeyhole, about: 'Add an extra sign-in verification step' },
    { name: 'Sessions', label: 'Login Activity', icon: MonitorSmartphone, about: 'Active session and signing out everywhere' },
    { name: 'Privacy', label: 'Privacy', icon: ShieldCheck, about: 'Private account, activity status and message controls' },
    { name: 'Blocked accounts', label: 'Blocked Accounts', icon: ShieldBan, about: 'Review people you have blocked' },
    { name: 'Muted & restricted', label: 'Muted & Restricted', icon: VolumeX, about: 'Manage quieter interactions' },
  ] },
  { title: 'Notifications', items: [
    { name: 'Notifications', label: 'Notifications', icon: Bell, about: 'Push, email and in-app alerts' },
  ] },
  { title: 'Professional & creator', items: [
    { name: 'Professional account', label: 'Professional Account', icon: Sparkles, about: 'Creator tools, verification and account type' },
    { name: 'Creator tools', label: 'Creator Tools', icon: BarChart3, about: 'Insights, drafts and scheduled publishing' },
    { name: 'Ads and payments', label: 'Ads and Payments', icon: CreditCard, about: 'Advertising on KikiChat and how to reach us' },
  ] },
  { title: 'Storage', items: [
    { name: 'Google Drive', label: 'Google Drive', icon: Cloud, about: 'Connect your Google account for post and story media uploads' },
    { name: 'Supabase Storage', label: 'Supabase Storage', icon: Database, about: 'Profile pictures and KikiChat application data' },
  ] },
  { title: 'Content & preferences', items: [
    { name: 'Interactions', label: 'Interactions', icon: MessageCircle, about: 'Comments, tags, mentions and hidden words' },
    { name: 'Playback', label: 'Playback', icon: PlayCircle, about: 'Autoplay and data usage' },
    { name: 'Language & accessibility', label: 'Language', icon: Languages, about: 'Language, motion and readability' },
    { name: 'Appearance', label: 'Appearance', icon: Palette, about: 'Theme, text size and layout' },
  ] },
  { title: 'Support', items: [
    { name: 'Legal & about', label: 'About & Legal', icon: FileText, about: 'Terms, privacy and app information' },
  ] },
]

const ALL_ITEMS: SettingItem[] = GROUPS.flatMap((group) => group.items)

function usernameProblem(name: string) {
  if (name.length < 3 || name.length > 30) return 'Use 3 to 30 characters.'
  if (!/^[a-z0-9_.]+$/.test(name)) return 'Only letters, numbers, periods and underscores.'
  if (/^\.|\.$|\.\./.test(name)) return 'Periods can’t be first, last or doubled.'
  return ''
}

const formFrom = (profile: Profile): Record<string, string> => ({
  full_name: profile.full_name, username: profile.username, biography: profile.biography ?? '', website: profile.website ?? '',
})

const ACCOUNT_SECTIONS = ['Personal info', 'Privacy', 'Notifications', 'Blocked accounts', 'Muted & restricted', 'Deactivate or delete']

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
    {factor && !qr ? <><div className="setting-row"><span>Authenticator app</span><strong className="st-on">Enabled</strong></div><button className="secondary-button" disabled={busy} onClick={() => void disable()}>Turn off 2FA</button></>
      : qr ? <><img className="settings-qr" src={qr.startsWith('data:') ? qr : undefined} alt="Scan this QR code with your authenticator app" /><p className="muted">If you cannot scan it, enter this secret manually: <strong>{secret}</strong></p><input className="field" inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit verification code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} /><button className="primary-button" disabled={busy || code.length < 6} onClick={() => void verify()}>Verify and enable</button></>
      : <><p className="muted">Two-factor authentication is currently off.</p><button className="primary-button" disabled={busy} onClick={() => void start()}>Set up authenticator</button></>}
  </div>
}

export function Settings({ me, email, profile, onChanged }: { me: string; email: string; profile: Profile | null; onChanged: () => Promise<void> }) {
  const toast = useToast()
  const [section, setSection] = useState('Edit profile')
  const [query, setQuery] = useState('')
  const [mobileDetail, setMobileDetail] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const prefs = usePrefs()
  const t = (value: string) => translate(value, prefs.language)
  const activeItem = ALL_ITEMS.find((item) => item.name === section) ?? ALL_ITEMS[0]
  const ActiveIcon = activeItem.icon
  const term = query.trim().toLowerCase()
  const visibleGroups = GROUPS
    .map((group) => ({ ...group, items: group.items.filter((item) => !term || `${item.label} ${item.about} ${item.name}`.toLowerCase().includes(term)) }))
    .filter((group) => group.items.length > 0)

  const choose = (name: string) => {
    setSection(name)
    setMobileDetail(true)
  }
  useEffect(() => { panelRef.current?.scrollTo({ top: 0 }) }, [section])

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
  // Seeded from the profile so fields never paint empty and then fill in.
  const [form, setForm] = useState<Record<string, string>>(() => profile ? formFrom(profile) : {})
  const [busy, setBusy] = useState(false)
  const [driveStatus, setDriveStatus] = useState<GoogleDriveStatus | null>(null)
  const [driveChecking, setDriveChecking] = useState(false)
  const [driveBusy, setDriveBusy] = useState(false)
  const [driveError, setDriveError] = useState('')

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
    if (profile) setForm((old) => ({ ...old, ...formFrom(profile) }))
  }, [profile])

  useEffect(() => {
    const url = new URL(window.location.href)
    const result = url.searchParams.get('drive')
    if (!result) return
    setSection('Google Drive')
    setMobileDetail(true)
    if (result === 'connected') toast('success', 'Google Drive connected. You can now upload post and story media.')
    else if (result === 'account_mismatch') toast('error', 'Choose the Google account with the same email you use to sign in to KikiChat.')
    else if (result === 'cancelled') toast('error', 'Google Drive connection was cancelled.')
    else toast('error', 'Google Drive could not finish connecting. Please try again.')
    url.searchParams.delete('drive')
    window.history.replaceState(window.history.state, '', url.toString())
  }, [me, toast])

  useEffect(() => {
    if (section !== 'Google Drive') return
    let live = true
    setDriveChecking(true)
    setDriveError('')
    void getGoogleDriveStatus()
      .then((status) => { if (live) setDriveStatus(status) })
      .catch((error) => { if (live) setDriveError((error as Error).message || 'Could not check Google Drive.') })
      .finally(() => { if (live) setDriveChecking(false) })
    return () => { live = false }
  }, [section, me])

  const connectDrive = async () => {
    setDriveBusy(true)
    setDriveError('')
    try {
      const url = await getGoogleDriveConnectUrl(window.location.hash || '#/settings')
      window.location.assign(url)
    } catch (error) {
      setDriveError((error as Error).message || 'Could not connect Google Drive.')
      setDriveBusy(false)
    }
  }

  const disconnectDrive = async () => {
    if (!window.confirm('Disconnect Google Drive from this KikiChat account? New photo and video uploads will be blocked until it is connected again.')) return
    setDriveBusy(true)
    setDriveError('')
    try {
      await disconnectGoogleDrive()
      setDriveStatus((current) => current ? { ...current, connected: false, email: null, connectedAt: null } : current)
      toast('success', 'Google Drive disconnected.')
    } catch (error) {
      setDriveError((error as Error).message || 'Could not disconnect Google Drive.')
    } finally {
      setDriveBusy(false)
    }
  }

  const field = (name: string, label: string, type = 'text', auto = 'off') => (
    <label className="st-label">{t(label)}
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
    const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1]
    const path = `${me}/avatar-${Date.now()}-${crypto.randomUUID()}.${extension}`
    const upload = await supabase.storage.from('avatars').upload(path, file, {
      cacheControl: '3600', contentType: file.type, upsert: false,
    })
    if (upload.error) throw new Error(upload.error.message || 'Could not upload your photo.')
    const url = supabase.storage.from('avatars').getPublicUrl(upload.data.path).data.publicUrl + `?v=${Date.now()}`
    const update = await supabase.from('profiles').update({ avatar_url: url }).eq('id', me)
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
    <div className={`settings settings-v3${mobileDetail ? ' detail' : ''}`}>
      <aside className="st-side">
        <div className="st-side-head">
          <h1>{t('Settings')}</h1>
          <label className="st-search">
            <Search size={17} aria-hidden="true" />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('Search settings')} aria-label={t('Search settings')} />
          </label>
        </div>
        <nav className="st-nav" aria-label={t('Settings sections')}>
          {visibleGroups.length === 0 && <p className="st-noresults">{t('No settings match')} “{query.trim()}”.</p>}
          {visibleGroups.map((group) => (
            <section className="st-group" key={group.title}>
              <h3>{t(group.title)}</h3>
              {group.items.map((item) => {
                const Icon = item.icon
                const active = section === item.name
                return (
                  <button type="button" key={item.name} className={active ? 'st-item active' : 'st-item'} aria-current={active ? 'true' : undefined} onClick={() => choose(item.name)}>
                    <span className="st-item-icon" aria-hidden="true"><Icon size={18} /></span>
                    <span className="st-item-text"><strong>{t(item.label)}</strong><small>{t(item.about)}</small></span>
                    <ChevronRight size={16} className="st-item-chevron" aria-hidden="true" />
                  </button>
                )
              })}
            </section>
          ))}
          <section className="st-group st-group--email">
            <h3>{t('Signed in as')}</h3>
            <p className="st-email">{email}</p>
          </section>
        </nav>
      </aside>

      <section className="st-panel" aria-label={t(activeItem.label)}>
        <header className="st-panel-head">
          <button type="button" className="st-back" onClick={() => setMobileDetail(false)}><ArrowLeft size={18} aria-hidden="true" /> {t('Settings')}</button>
          <div className="st-panel-heading">
            <span className="st-panel-icon" aria-hidden="true"><ActiveIcon size={22} /></span>
            <div>
              <h2>{t(activeItem.label)}</h2>
              <p>{t(activeItem.about)}</p>
            </div>
          </div>
        </header>

        <div className="st-panel-body" ref={panelRef}>
          {section === 'Edit profile' && (
            <form className="st-form" onSubmit={saveProfile}>
              <section className="st-card st-photo-row">
                <img className="st-avatar" src={avatarOf(profile)} alt={t('Your profile picture')} />
                <div className="st-photo-copy">
                  <strong><VerifiedName userId={profile?.id}>{profile?.username ? `@${profile.username}` : t('Your profile')}</VerifiedName></strong>
                  <label className="st-btn st-btn--ghost">{t('Change photo')}<input type="file" hidden accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => { uploadAvatar(e.target.files?.[0]); e.target.value = '' }} /></label>
                  <small className="st-hint">{t('JPG, PNG or WebP, up to 5 MB.')}</small>
                </div>
              </section>

              <section className="st-card st-fields">
                <label className="st-label">{t('Username')}
                  <input className="field" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30} value={wanted} aria-invalid={!usernameOk}
                    onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s/g, '') })} />
                  <small className={status && !usernameOk && status !== 'Checking…' ? 'st-status st-status--error' : 'st-status'} role="status">{status || t('3–30 characters: letters, numbers, periods and underscores.')}</small>
                </label>
                <label className="st-label">{t('Full name')}
                  <EmojiField><input className="field" aria-label={t('Full name')} autoComplete="name" value={form.full_name ?? ''} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></EmojiField>
                </label>
                <label className="st-label">{t('Website')}
                  <input className="field" type="text" autoComplete="url" placeholder="yourwebsite.com" value={form.website ?? ''} onChange={(e) => setForm({ ...form, website: e.target.value })} />
                </label>
                <label className="st-label">{t('Bio')}
                  <EmojiField><textarea aria-label="Bio" className="field" rows={3} maxLength={160} value={form.biography ?? ''} onChange={(e) => setForm({ ...form, biography: e.target.value })} /></EmojiField>
                  <small className="st-counter">{(form.biography ?? '').length}/160</small>
                </label>
<AiAssist value={form.biography ?? ''} onChange={(v) => setForm({ ...form, biography: v })} context="bio" limit={160} />
              </section>

              <div className="st-form-foot">
                <button className="st-btn st-btn--primary" disabled={busy || !profile || !usernameOk}>{busy ? t('Saving…') : t('Save changes')}</button>
              </div>
            </form>
          )}

          {section === 'Account status' && <div className="setting-list">
            <div className="setting-row"><span>{t('Account standing')}<small>{t("Your account's current platform status")}</small></span><strong>{(profile as (Profile & { account_status?: string }) | null)?.account_status ?? 'Active'}</strong></div>
            <div className="setting-row"><span>{t('Moderation warnings')}<small>{t('Warnings currently associated with your account')}</small></span><strong>{(profile as (Profile & { warning_count?: number }) | null)?.warning_count ?? 0}</strong></div>
            <p className="muted">Verification badges are issued by KikiChat after review.</p>
          </div>}

          {section === 'Your data' && (
            <form className="st-card st-form" onSubmit={download}>
              <div className="st-card-copy"><strong>{t('Your KikiChat data')}</strong><p className="muted">{t('Get your profile, posts and follows as a JSON file.')}</p></div>
              <div className="st-form-foot"><button className="st-btn st-btn--primary" disabled={busy}>{busy ? t('Preparing…') : t('Download my data')}</button></div>
            </form>
          )}

          {section === 'Email' && (
            <form className="st-card st-form" onSubmit={changeEmail}>
              <div className="setting-row"><span>{t('Current email')}<small>{t('Used for sign-in and security notices')}</small></span><strong>{email}</strong></div>
              {field('email', 'New email', 'email', 'email')}
              {field('emailPassword', 'Current password', 'password', 'current-password')}
              <div className="st-form-foot"><button className="st-btn st-btn--primary" disabled={busy || !form.email || !form.emailPassword}>{busy ? t('Saving…') : t('Change email')}</button></div>
            </form>
          )}

          {section === 'Password' && (
            <form className="st-card st-form" onSubmit={changePassword}>
              {field('current', 'Current password', 'password', 'current-password')}
              {field('next', 'New password', 'password', 'new-password')}
              {field('repeat', 'Repeat new password', 'password', 'new-password')}
              <small className="st-hint">{t('Use 8 or more characters with a letter and a number.')}</small>
              <div className="st-form-foot">
                <button className="st-btn st-btn--primary" disabled={busy}>{busy ? t('Saving…') : t('Change password')}</button>
                <button type="button" className="st-btn st-btn--ghost" disabled={busy} onClick={() => sendReset()}>{t('Email me a reset link')}</button>
              </div>
            </form>
          )}

          {section === 'Two-factor authentication' && <div className="setting-list">
            <p className="muted">Use an authenticator app to add a second sign-in step. If MFA is not configured for this project, Supabase will report that when you start setup.</p>
            <TwoFactorSettings />
          </div>}

          {section === 'Sessions' && (
            <form className="st-card st-form" onSubmit={logoutAll}>
              <div className="st-card-copy"><strong>{t('Where you’re logged in')}</strong><p className="muted">{t('This browser session is active. Supabase does not expose a safe per-device session inventory to the public client, so you can revoke all other sessions at once.')}</p></div>
              <div className="st-form-foot"><button className="st-btn st-btn--primary" disabled={busy}>{busy ? t('Working…') : t('Log out of all devices')}</button></div>
            </form>
          )}

          {section === 'Professional account' && (
            <div className="setting-list">
              <div className="st-banner">
                <span className="st-banner-icon" aria-hidden="true"><Sparkles size={20} /></span>
                <div><strong>{t('Creator tools are built in')}</strong><p>{t('Every KikiChat account can use insights, scheduled posts and the creator dashboard — there is no paid professional tier to switch to.')}</p></div>
              </div>
              <div className="setting-row"><span>{t('Account standing')}<small>{t('Verification badges are issued by KikiChat after review')}</small></span><strong>{(profile as (Profile & { account_status?: string }) | null)?.account_status ?? 'Active'}</strong></div>
              <a className="settings-link-row" href="#/insights"><span><BarChart3 size={17} aria-hidden="true" /> {t('Open creator dashboard')}</span><ChevronRight size={17} aria-hidden="true" /></a>
              <a className="settings-link-row" href="#/profile"><span><UserRound size={17} aria-hidden="true" /> {t('View my profile')}</span><ChevronRight size={17} aria-hidden="true" /></a>
            </div>
          )}

          {section === 'Creator tools' && (
            <div className="setting-list">
              <p className="muted">{t('Tools for publishing and understanding your audience.')}</p>
              <a className="settings-link-row" href="#/insights"><span><BarChart3 size={17} aria-hidden="true" /> {t('Creator dashboard — views, reach, likes and top posts')}</span><ChevronRight size={17} aria-hidden="true" /></a>
              <a className="settings-link-row" href="#/drafts"><span><FileText size={17} aria-hidden="true" /> {t('Drafts and scheduled posts')}</span><ChevronRight size={17} aria-hidden="true" /></a>
              <a className="settings-link-row" href="#/create/video"><span><PlayCircle size={17} aria-hidden="true" /> {t('Upload a video or Reel')}</span><ChevronRight size={17} aria-hidden="true" /></a>
            </div>
          )}

          {section === 'Ads and payments' && (
            <div className="setting-list">
              <div className="st-banner">
                <span className="st-banner-icon" aria-hidden="true"><CreditCard size={20} /></span>
                <div><strong>{t('No ads, no stored payment details')}</strong><p>{t('KikiChat does not show ads and does not keep payment methods on your account. For business or sponsorship questions, message the administrators in the Help Center.')}</p></div>
              </div>
              <a className="settings-link-row" href="#/help"><span><MessageCircle size={17} aria-hidden="true" /> {t('Open the Help Center')}</span><ChevronRight size={17} aria-hidden="true" /></a>
            </div>
          )}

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

          {section === 'Google Drive' && <div className="setting-list">
            <div className="st-banner">
              <span className="st-banner-icon" aria-hidden="true"><Cloud size={20} /></span>
              <div><strong>Save new posts and stories to your Google Drive</strong><p>KikiChat creates a private <b>KikiChat Media</b> folder in the Google Drive that belongs to your account. New photos, videos and uploaded audio are stored there before they are published.</p></div>
            </div>
            <div className="setting-row">
              <span>Connection status<small>{driveStatus?.connected ? 'Google Drive is linked to your KikiChat account.' : 'Connect before creating a photo or video post or story.'}</small></span>
              <strong className={driveStatus?.connected ? 'st-on' : ''}>{driveChecking ? 'Checking…' : driveStatus?.connected ? 'Connected' : 'Not connected'}</strong>
            </div>
            <div className="setting-row">
              <span>Google account<small>Must be the same verified email used to sign in to KikiChat.</small></span>
              <strong>{driveStatus?.email || 'Not connected'}</strong>
            </div>
            <div className="setting-row">
              <span>KikiChat login email<small>This address is checked during Google authorization.</small></span>
              <strong>{email}</strong>
            </div>
            {driveError && <p className="auth-error" role="alert">{driveError}</p>}
            {!driveStatus?.connected
              ? <button type="button" className="primary-button" disabled={driveChecking || driveBusy || !driveStatus || driveStatus.configured === false} onClick={() => void connectDrive()}>
                  {driveBusy ? 'Opening Google…' : driveStatus?.configured === false ? 'Google Drive is not configured' : 'Connect Google Drive'}
                </button>
              : <button type="button" className="secondary-button" disabled={driveBusy} onClick={() => void disconnectDrive()}>
                  {driveBusy ? 'Please wait…' : 'Disconnect Google Drive'}
                </button>}
            <div className="st-banner">
              <span className="st-banner-icon" aria-hidden="true"><ShieldCheck size={20} /></span>
              <div><strong>Your media is not sent by email</strong><p>Your email address is used only to verify that the Google account matches your KikiChat login. KikiChat uploads media directly to Google Drive through its backend. No media files are attached to signup, notification or post emails.</p></div>
            </div>
            <p className="muted">Keep this Google Drive connected while your posts and stories use media stored there. If you disconnect it, those media files may not display again until you reconnect the same Google account.</p>
          </div>}

          {section === 'Supabase Storage' && <div className="setting-list">
            <div className="st-banner">
              <span className="st-banner-icon" aria-hidden="true"><Database size={20} /></span>
              <div><strong>Supabase stores KikiChat account and social data</strong><p>Profiles, posts, captions, likes, comments, replies, follows, notifications and settings remain in Supabase Database. Profile pictures and some legacy media files remain in Supabase Storage.</p></div>
            </div>
            <div className="setting-row"><span>Profile pictures<small>Supabase Storage bucket: avatars</small></span><strong className="st-on">Enabled</strong></div>
            <div className="setting-row"><span>New post and story photos/videos<small>Saved in your connected Google Drive</small></span><strong className="st-on">Google Drive</strong></div>
            <p className="muted">Existing media is not automatically moved. New photos and videos selected for posts and stories use Google Drive after your account is connected.</p>
          </div>}

          {section === 'Legal & about' && <div className="setting-list">
            <a className="settings-link-row" href="#/terms" target="_blank" rel="noreferrer"><span>{t('Terms of Service')}</span><ChevronRight size={17} /></a>
            <a className="settings-link-row" href="#/privacy" target="_blank" rel="noreferrer"><span>{t('Privacy Policy')}</span><ChevronRight size={17} /></a>
            <div className="setting-row"><span>KikiChat</span><strong>{t('Community platform')}</strong></div>
          </div>}

          {ACCOUNT_SECTIONS.includes(section) && <AccountSections key={section} section={section} me={me} email={email} />}

          {section === 'Appearance' && (
            <div className="setting-list">
              <label className="setting-row"><span>{t('Theme')}<small>{t('Choose how KikiChat looks on this device')}</small></span><select className="field" value={prefs.theme} onChange={(e) => save({ theme: e.target.value as Prefs['theme'] })}><option value="dark">Dark</option><option value="light">Light</option><option value="system">System</option></select></label>
              <div className="setting-row"><span>{t('Accent colour')}</span>
                <div className="swatches"><button type="button" data-colour="orange" aria-label="orange" aria-pressed={prefs.accent === 'orange'} onClick={() => save({ accent: 'orange' })} /></div>
              </div>
              {choice('Text size', 'text', ['small', 'normal', 'large'])}
              {choice('Feed width', 'feed', ['compact', 'standard'])}
              {toggle('Animations', 'motion', 'Turn off to reduce movement')}
              <button type="button" className="st-btn st-btn--ghost" onClick={() => save(DEFAULTS)}>{t('Reset to defaults')}</button>
            </div>
          )}

          {section === 'Playback' && (
            <div className="setting-list">{toggle('Autoplay videos', 'autoplay', 'Muted videos play as you scroll')}
              <AccountSections key="playback-options" section="Playback" me={me} email={email} /></div>
          )}
        </div>
      </section>
    </div>
  )
}
