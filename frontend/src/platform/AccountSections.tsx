import { EmojiField } from '../emoji/EmojiField'
import { useEffect, useState } from 'react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { CountryInput } from './CountryInput'
import { nameOf, type Profile } from './data'

type Row = Record<string, string | boolean | null>

export function AccountSections({ section, me, email }: { section: string; me: string; email: string }) {
  const toast = useToast()
  const [row, setRow] = useState<Row | null>(null)
  const [blocked, setBlocked] = useState<Profile[]>([])
  const [query, setQuery] = useState('')
  const [password, setPassword] = useState('')
  const [noticePrefs,setNoticePrefs]=useState<Record<string,boolean>>({})

  useEffect(() => {
    supabase.from('user_settings').select('*').eq('user_id', me).maybeSingle()
      .then(({ data, error }) => { if (!error) setRow(data ?? {}) })
    supabase.from('notification_preferences').select('*').eq('user_id',me).maybeSingle().then(({data})=>setNoticePrefs({likes:data?.likes??true,comments:data?.comments??true,follows:data?.follows??true,mentions:data?.mentions??true,stories:data?.stories??false,reels:data?.reels??true}))
    supabase.from('blocks').select('person:profiles!blocks_blocked_id_fkey(*)').eq('blocker_id', me)
      .then(({ data }) => setBlocked(((data ?? []) as unknown as { person: Profile }[]).map((b) => b.person)))
  }, [me])
  if (!row) return <p className="muted">Loading… (needs the settings database migration)</p>

  const save = async (change: Row) => {
    const { error } = await supabase.from('user_settings').upsert({ user_id: me, ...change })
    if (error) return toast('error', 'Could not save.')
    setRow((old) => ({ ...old, ...change }))
    toast('success', 'Settings saved')
  }
  const toggle = (key: string, label: string) => (
    <label className="setting-row">{label}<input type="checkbox" role="switch" className="switch" checked={row[key] !== false} onChange={(e) => save({ [key]: e.target.checked })} /></label>
  )
  const unblock = async (id: string) => {
    const { error } = await supabase.from('blocks').delete().eq('blocker_id', me).eq('blocked_id', id)
    if (error) return toast('error', 'Could not unblock.')
    setBlocked((list) => list.filter((p) => p.id !== id))
  }
  const destroy = async () => {
    const check = await supabase.auth.signInWithPassword({ email, password })
    if (check.error) return toast('error', 'That password is not correct.')
    if (!window.confirm('Permanently delete your account? This cannot be undone.')) return
    const { error } = await supabase.rpc('delete_my_account')
    if (error) return toast('error', 'Could not delete your account.')
    await supabase.auth.signOut({ scope: 'local' })
  }

  return (
    <div className="setting-list">
      {section === 'Personal info' && <>
        <label>Date of birth<input className="field" type="date" defaultValue={String(row.date_of_birth ?? '')} onBlur={(e) => e.target.value && save({ date_of_birth: e.target.value })} /></label>
        <label>Country or region<CountryInput value={String(row.region ?? '')} onChange={(region) => save({ region })} /></label>
        <label>Phone number<input className="field" type="tel" maxLength={20} defaultValue={String(row.phone ?? '')} onBlur={(e) => e.target.value !== String(row.phone ?? '') && save({ phone: e.target.value })} /></label>
      </>}
      {section === 'Privacy' && <>
        <fieldset className="setting-row"><legend>Who can message me</legend>
          {[['mutual', 'People who follow me'], ['everyone', 'Everyone'], ['none', 'No one']].map(([value, label]) => (
            <label key={value}><input type="radio" name="who" checked={(row.who_can_message === 'following' ? 'mutual' : row.who_can_message ?? 'mutual') === value} onChange={() => save({ who_can_message: value })} /> {label}</label>
          ))}
        </fieldset>
        {toggle('read_receipts', 'Send read receipts')}
        <h3>Blocked users</h3>
        <EmojiField><input className="field" placeholder="Search blocked users" value={query} onChange={(e) => setQuery(e.target.value)} /></EmojiField>
        {blocked.filter((p) => `${p.username} ${nameOf(p)}`.toLowerCase().includes(query.toLowerCase())).map((p) => (
          <div className="setting-row" key={p.id}>@{p.username}<button className="secondary-button" onClick={() => unblock(p.id)}>Unblock</button></div>
        ))}
        {!blocked.length && <p className="muted">You haven’t blocked anyone. You can block people from their profile.</p>}
      </>}
      {section === 'Notifications' && <>
        <p className="muted">Choose which social updates appear in your notification centre. Security and AI moderation warnings are always enabled.</p>
        {([['follows','New followers'],['likes','Likes'],['comments','Comments and replies'],['mentions','Mentions'],['stories','New stories (off by default)'],['reels','New reels']] as const).map(([key,label])=><label className="setting-row" key={key}>{label}<input type="checkbox" role="switch" className="switch" checked={noticePrefs[key]??true} onChange={async(e)=>{const next={...noticePrefs,[key]:e.target.checked};setNoticePrefs(next);const {error}=await supabase.from('notification_preferences').upsert({user_id:me,...next});if(error){setNoticePrefs(noticePrefs);toast('error','Could not save notification preferences.')}else toast('success','Notification preferences saved.')}} /></label>)}
        <div className="setting-row"><span>System & AI warnings</span><strong>Always on</strong></div>
      </>}
      {section === 'Delete account' && <>
        <p className="muted">This removes your profile, posts and messages permanently.</p>
        <input className="field" type="password" autoComplete="current-password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="secondary-button" disabled={!password} onClick={destroy}>Delete my account</button>
      </>}
    </div>
  )
}
