import { EmojiField } from '../emoji/EmojiField'
import { useEffect, useState } from 'react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { CountryInput } from './CountryInput'
import { nameOf, type Profile } from './data'
import { translate } from './i18n'
import { usePrefs } from './prefs'
import { VerifiedName } from './VerifiedBadge'

type Row = Record<string, string | boolean | string[] | null>

export function AccountSections({ section, me, email }: { section: string; me: string; email: string }) {
  const toast = useToast()
  const prefs = usePrefs()
  const t = (value: string) => translate(value, prefs.language)
  const [row, setRow] = useState<Row | null>(null)
  const [blocked, setBlocked] = useState<Profile[]>([])
  const [muted, setMuted] = useState<Profile[]>([])
  const [restricted, setRestricted] = useState<Profile[]>([])
  const [query, setQuery] = useState('')
  const [password, setPassword] = useState('')
  const [noticePrefs,setNoticePrefs]=useState<Record<string,boolean>>({})
  const [saving,setSaving]=useState(false)
  const [failed,setFailed]=useState(false)
  const [attempt,setAttempt]=useState(0)
  const [hiddenWords,setHiddenWords]=useState('')
  const [searchResults,setSearchResults]=useState<Profile[]>([])

  useEffect(() => {
    let live = true
    void supabase.from('user_settings').select('*').eq('user_id', me).maybeSingle()
      .then(({ data, error }) => { if (live && error) setFailed(true); if (live && !error) { setRow(data ?? {}); setHiddenWords((data?.hidden_words ?? []).join(', ')) } })
    void supabase.from('notification_preferences').select('*').eq('user_id',me).maybeSingle()
      .then(({data})=>{ if(live) setNoticePrefs({
        likes:data?.likes??true,comments:data?.comments??true,follows:data?.follows??true,
        mentions:data?.mentions??true,stories:data?.stories??false,reels:data?.reels??true,
        messages:data?.messages??true,replies:data?.replies??true,follow_backs:data?.follow_backs??true,
        email_enabled:data?.email_enabled??true,push_enabled:data?.push_enabled??true,in_app_enabled:data?.in_app_enabled??true,
        system_updates:data?.system_updates??true
      }) })
    void loadPeople('blocks','blocked_id').then((items)=>{if(live)setBlocked(items)})
    void loadPeople('muted_accounts','muted_user_id').then((items)=>{if(live)setMuted(items)})
    void loadPeople('restricted_accounts','restricted_user_id').then((items)=>{if(live)setRestricted(items)})
    return () => { live = false }
  }, [me, attempt])

  async function loadPeople(table: 'blocks'|'muted_accounts'|'restricted_accounts', key: string) {
    const owner = table === 'blocks' ? 'blocker_id' : 'user_id'
    const { data } = await supabase.from(table).select(key).eq(owner, me)
    const ids = ((data ?? []) as unknown as Record<string,string>[]).map((item) => item[key]).filter(Boolean)
    if (!ids.length) return []
    const { data: people } = await supabase.from('profiles').select('*').in('id', ids)
    return (people ?? []) as Profile[]
  }

  useEffect(() => {
    if (query.trim().length < 2 || !['Muted & restricted'].includes(section)) { setSearchResults([]); return }
    let live=true
    const timer=window.setTimeout(async()=>{
      const {data}=await supabase.from('profiles').select('*').ilike('username', `${query.trim().replace(/[%_]/g,'')}%`).neq('id',me).limit(8)
      if(live)setSearchResults((data??[]) as Profile[])
    },250)
    return ()=>{live=false;window.clearTimeout(timer)}
  },[query,section,me])

  if (failed) return <p className="muted" role="alert">Could not load these settings. <button type="button" className="secondary-button" onClick={() => { setFailed(false); setAttempt((n) => n + 1) }}>Try again</button></p>
  if (!row || (section === 'Notifications' && !Object.keys(noticePrefs).length)) return <p className="muted" role="status">Loading your settings…</p>

  const save = async (change: Row) => {
    setSaving(true)
    const next = { ...row, ...change }
    const { error } = await supabase.from('user_settings').upsert({ user_id: me, ...change })
    setSaving(false)
    if (error) return toast('error', 'Could not save this setting. Please try again.')
    if (Object.prototype.hasOwnProperty.call(change, 'show_activity_status')) {
      const update = await supabase.from('profiles').update({ last_seen_at: change.show_activity_status ? new Date().toISOString() : null }).eq('id', me)
      if (update.error) toast('error', 'Your activity preference was saved, but status visibility could not be refreshed.')
    }
    setRow(next)
    toast('success', 'Changes saved.')
  }
  const toggle = (key: string, label: string, hint?: string) => (
    <label className="setting-row"><span>{t(label)}{hint && <small>{t(hint)}</small>}</span><input type="checkbox" role="switch" className="switch" checked={row[key] !== false} disabled={saving} onChange={(e) => void save({ [key]: e.target.checked })} /></label>
  )
  const select = (key: string, label: string, options: [string,string][], fallback: string) => (
    <label className="setting-row"><span>{t(label)}</span><select className="field" value={String(row[key] ?? fallback)} disabled={saving} onChange={(e)=>void save({[key]:e.target.value})}>{options.map(([v,l])=><option key={v} value={v}>{t(l)}</option>)}</select></label>
  )
  const youngest = new Date()
  youngest.setFullYear(youngest.getFullYear() - 13)
  const maxBirthDate = [youngest.getFullYear(), String(youngest.getMonth() + 1).padStart(2, '0'), String(youngest.getDate()).padStart(2, '0')].join('-')
  const minBirthDate = '1900-01-01'

  const unblock = async (id: string) => {
    const { error } = await supabase.from('blocks').delete().eq('blocker_id', me).eq('blocked_id', id)
    if (error) return toast('error', 'Could not unblock this account.')
    setBlocked((list) => list.filter((p) => p.id !== id)); toast('success','Account unblocked.')
  }
  const removePerson = async (kind: 'muted_accounts'|'restricted_accounts', id: string) => {
    const key = kind === 'muted_accounts' ? 'muted_user_id' : 'restricted_user_id'
    const { error } = await supabase.from(kind).delete().eq('user_id',me).eq(key,id)
    if(error) return toast('error','Could not update this account.')
    if(kind==='muted_accounts')setMuted((all)=>all.filter((p)=>p.id!==id));else setRestricted((all)=>all.filter((p)=>p.id!==id))
    toast('success','Changes saved.')
  }
  const addPerson = async (kind: 'muted_accounts'|'restricted_accounts', person: Profile) => {
    const key=kind==='muted_accounts'?'muted_user_id':'restricted_user_id'
    const {error}=await supabase.from(kind).insert({user_id:me,[key]:person.id})
    if(error){toast('error','Could not update this account.');return}
    if(kind==='muted_accounts')setMuted((all)=>[...all,person]);else setRestricted((all)=>[...all,person])
    setQuery('');setSearchResults([]);toast('success',kind==='muted_accounts'?'Account muted.':'Account restricted.')
  }
  const saveNotices = async (change: Record<string,boolean>) => {
    const before=noticePrefs, next={...before,...change}; setNoticePrefs(next)
    const {error}=await supabase.from('notification_preferences').upsert({user_id:me,...next})
    if(error){setNoticePrefs(before);toast('error','Could not save notification preferences.')}else toast('success','Changes saved.')
  }
  const destroy = async () => {
    const check = await supabase.auth.signInWithPassword({ email, password })
    if (check.error) return toast('error', 'That password is not correct.')
    if (!window.confirm('Permanently delete your account and its content? This cannot be undone.')) return
    const { error } = await supabase.rpc('delete_my_account')
    if (error) return toast('error', 'Could not delete your account.')
    await supabase.auth.signOut({ scope: 'local' })
  }
  const listPeople = (items: Profile[], kind: 'blocked'|'muted'|'restricted') => (
    <div className="setting-list">
      <EmojiField><input className="field" placeholder={`Search ${kind} accounts`} value={query} onChange={(e)=>setQuery(e.target.value)} /></EmojiField>
      {items.filter((p)=>`${p.username} ${nameOf(p)}`.toLowerCase().includes(query.toLowerCase())).map((p)=><div className="setting-row" key={p.id}><span><VerifiedName userId={p.id}>@{p.username}</VerifiedName></span><button className="secondary-button" onClick={()=>kind==='blocked'?void unblock(p.id):void removePerson(kind==='muted'?'muted_accounts':'restricted_accounts',p.id)}>{kind==='blocked'?t('Unblock'):t('Remove')}</button></div>)}
      {kind !== 'blocked' && searchResults.filter((p)=>!items.some((item)=>item.id===p.id)).map((p)=><div className="setting-row" key={p.id}><span><VerifiedName userId={p.id}>@{p.username}</VerifiedName></span><button className="secondary-button" onClick={()=>void addPerson(kind==='muted'?'muted_accounts':'restricted_accounts',p)}>{kind==='muted'?t('Mute'):t('Restrict')}</button></div>)}
      {!items.length&&<p className="muted">{t('No accounts yet')} ({t(kind)}).</p>}
    </div>
  )

  return (
    <div className="setting-list">
      {section === 'Personal info' && <>
        <label>{t('Date of birth')}<input className="field" type="date" min={minBirthDate} max={maxBirthDate} value={String(row.date_of_birth ?? '')} onChange={(e) => {
          const value = e.target.value
          if (value && (value < minBirthDate || value > maxBirthDate)) return toast('error', 'Enter a valid date. You must be at least 13 and born in 1900 or later.')
          void save({ date_of_birth: value || null })
        }} /></label>
        <label>{t('Country of birth')}<CountryInput value={String(row.country_of_birth ?? '')} onChange={(country) => { setRow((old) => ({ ...old!, country_of_birth: country, region: null })); void save({ country_of_birth: country, region: null }) }} /></label>
        <label>{t('Region / Province')}<input className="field" type="text" maxLength={80} autoComplete="address-level1" placeholder={t('e.g. Kigali City')} value={String(row.region ?? '')} onChange={(e)=>setRow((old)=>({...old!,region:e.target.value}))} onBlur={(e)=> {
          const region = e.target.value.trim()
          if (region && (region.length < 2 || region.length > 80)) return toast('error', 'Enter a region between 2 and 80 characters.')
          void save({ region: region || null })
        }} /></label>
        <label>{t('Phone number')}<input className="field" type="tel" maxLength={20} value={String(row.phone ?? '')} onChange={(e)=>setRow((old)=>({...old!,phone:e.target.value}))} onBlur={(e)=>void save({phone:e.target.value.trim()||null})} /></label>
      </>}
      {section === 'Privacy' && <>
        {toggle('private_account','Private account','Only followers can see your private content.')}
        {toggle('show_activity_status','Show activity status','Let people you message see when you are active.')}
        {select('who_can_message','Who can message me',[['mutual','People I follow / mutual connections'],['following','People who follow me'],['everyone','Everyone'],['none','No one']],'mutual')}
        {toggle('read_receipts','Send read receipts')}
        <h3>{t('Blocked accounts')}</h3>{listPeople(blocked,'blocked')}
      </>}
      {section === 'Blocked accounts' && listPeople(blocked,'blocked')}
      {section === 'Muted & restricted' && <>
        <h3>{t('Muted accounts')}</h3>{listPeople(muted,'muted')}
        <h3>{t('Restricted accounts')}</h3>{listPeople(restricted,'restricted')}
        <p className="muted">{t('Mute and restrict controls are available from account interaction menus. These lists are private to you.')}</p>
      </>}
      {section === 'Playback' && <>
        {toggle('Data saver mode','data_saver','Reduce mobile data usage where supported.')}
      </>}
      {section === 'Interactions' && <>
        {select('allow_comments','Who can comment',[['everyone','Everyone'],['following','People I follow'],['mutual','Mutual connections'],['none','No one']],'everyone')}
        {select('allow_tags','Who can tag or mention me',[['everyone','Everyone'],['following','People I follow'],['mutual','Mutual connections'],['none','No one']],'everyone')}
        <label>{t('Hidden words and phrases')}<small className="muted">{t('Separate words with commas. Matching terms can be filtered from supported comment and message surfaces.')}</small><textarea className="field" rows={3} value={hiddenWords} onChange={(e)=>setHiddenWords(e.target.value)} onBlur={()=>void save({hidden_words:hiddenWords.split(',').map((x)=>x.trim().toLowerCase()).filter(Boolean).slice(0,100)})}/></label>
      </>}
      {section === 'Notifications' && <>
        <p className="muted">{t('Choose which channels and social updates you want. Security and moderation notices remain enabled.')}</p>
        {([['push_enabled','Push notifications'],['email_enabled','Email notifications'],['in_app_enabled','In-app notifications'],['likes','Likes'],['comments','Comments'],['replies','Replies'],['follows','New followers'],['follow_backs','Follow backs'],['messages','Direct messages'],['mentions','Mentions'],['system_updates','System updates']] as const).map(([key,label])=><label className="setting-row" key={key}>{t(label)}<input type="checkbox" role="switch" className="switch" checked={noticePrefs[key]??true} onChange={(e)=>void saveNotices({[key]:e.target.checked})}/></label>)}
      </>}
      {section === 'Deactivate or delete' && <>
        <p className="muted">{t('For permanent deletion, confirm your password. Deletion removes your account and associated content and cannot be undone.')}</p>
        <input className="field" type="password" autoComplete="current-password" placeholder={t('Your password')} value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="secondary-button" disabled={!password} onClick={()=>void destroy()}>{t('Permanently delete my account')}</button>
        <p className="muted">{t('Temporary deactivation is not available yet; contact support if you need your account disabled.')}</p>
      </>}
    </div>
  )
}
