import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Gift, ImagePlus, MessageCircle, MoreHorizontal, Plus, Search, Send, Smile, Users, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useToast } from '../components/toast-context'
import './groups.css'

type Group = { id: string; name: string; description: string; avatar_url: string | null; owner_id: string; created_at: string }
type Member = { group_id: string; user_id: string; role: string; profile?: { id: string; username: string; full_name: string; avatar_url: string | null } }
type Message = { id: string; group_id: string; sender_id: string; content: string; message_type: string; media_path: string | null; gift_key: string | null; created_at: string; profile?: { username: string; full_name: string; avatar_url: string | null } }
type GiftItem = { gift_key: string; title: string; emoji: string; animation: string }

const QUICK_EMOJI = ['❤️','😂','🔥','🥹','😍','😭','👏','🎉','🙏','💯','✨','🤝','😎','🥳','🫶','💀','🤔','😮','🤣','😘','💪','🌹','👑','🚀']
const GIF_STARTERS = [
  { label: 'Celebration', url: 'https://media.giphy.com/media/g9582DNuQppxC/giphy.gif' },
  { label: 'Love', url: 'https://media.giphy.com/media/26BRv0ThflsHCqDrG/giphy.gif' },
  { label: 'Funny', url: 'https://media.giphy.com/media/10JhviFuU2gWD6/giphy.gif' },
  { label: 'Applause', url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif' },
]

export function GroupsPage({ me }: { me: string }) {
  const toast = useToast()
  const [groups, setGroups] = useState<Group[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [selected, setSelected] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [profiles, setProfiles] = useState<Record<string, { username: string; full_name: string; avatar_url: string | null }>>({})
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [description, setDescription] = useState('')
  const [showMembers, setShowMembers] = useState(false)
  const [memberQuery, setMemberQuery] = useState('')
  const [memberResults, setMemberResults] = useState<{ id: string; username: string; full_name: string; avatar_url: string | null }[]>([])
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [gifOpen, setGifOpen] = useState(false)
  const [giftOpen, setGiftOpen] = useState(false)
  const [giftCatalog, setGiftCatalog] = useState<GiftItem[]>([])
  const [busy, setBusy] = useState(false)
  const [mobileThread, setMobileThread] = useState(false)

  const current = groups.find((g) => g.id === selected)
  const myRole = members.find((m) => m.group_id === selected && m.user_id === me)?.role
  const canManage = myRole === 'owner' || myRole === 'admin'

  const loadGroups = useCallback(async () => {
    setLoading(true)
    const { data: mine, error } = await supabase.from('chat_group_members').select('group_id,user_id,role').eq('user_id', me)
    if (error) { toast('error', 'Could not load groups. Check group access policies.'); setLoading(false); return }
    const ids = (mine ?? []).map((m) => m.group_id)
    if (!ids.length) { setGroups([]); setMembers([]); setSelected(''); setLoading(false); return }
    const [g, m] = await Promise.all([
      supabase.from('chat_groups').select('id,name,description,avatar_url,owner_id,created_at').in('id', ids).order('updated_at', { ascending: false }),
      supabase.from('chat_group_members').select('group_id,user_id,role').in('group_id', ids),
    ])
    if (g.error || m.error) toast('error', 'Could not load your group details.')
    const groupRows = (g.data ?? []) as Group[]
    setGroups(groupRows); setMembers((m.data ?? []) as Member[])
    setSelected((old) => groupRows.some((x) => x.id === old) ? old : groupRows[0]?.id ?? '')
    setLoading(false)
  }, [me, toast])

  const loadMessages = useCallback(async () => {
    if (!selected) { setMessages([]); return }
    const { data, error } = await supabase.from('chat_group_messages')
      .select('id,group_id,sender_id,content,message_type,media_path,gift_key,created_at')
      .eq('group_id', selected).is('deleted_at', null).order('created_at', { ascending: true }).limit(100)
    if (error) { toast('error', 'Could not load group messages.'); return }
    const rows = (data ?? []) as Message[]
    const ids = [...new Set(rows.map((x) => x.sender_id))]
    const { data: people } = ids.length ? await supabase.from('profiles').select('id,username,full_name,avatar_url').in('id', ids) : { data: [] }
    const byId = Object.fromEntries((people ?? []).map((p) => [p.id, p]))
    setProfiles((old) => ({ ...old, ...byId }))
    setMessages(rows.map((m) => ({ ...m, profile: byId[m.sender_id] })))
  }, [selected, toast])

  useEffect(() => { void loadGroups() }, [loadGroups])
  useEffect(() => {
    if (!selected) return
    void loadMessages()
    const channel = supabase.channel('group-thread-' + selected)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_group_messages', filter: 'group_id=eq.' + selected }, () => void loadMessages())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_group_members', filter: 'group_id=eq.' + selected }, () => { void loadGroups() })
      .subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [selected, loadMessages, loadGroups])
  useEffect(() => {
    void supabase.from('chat_gift_catalog').select('gift_key,title,emoji,animation').eq('is_active', true).order('sort_order').then(({ data }) => setGiftCatalog((data ?? []) as GiftItem[]))
  }, [])

  const send = async (body = draft, type = 'text', giftKey: string | null = null) => {
    const content = body.trim()
    if (!selected || busy || (!content && type === 'text')) return
    setBusy(true)
    const payload = { group_id: selected, sender_id: me, content, message_type: type, gift_key: giftKey }
    const { error } = await supabase.from('chat_group_messages').insert(payload)
    setBusy(false)
    if (error) { toast('error', 'Message not sent: ' + error.message); return }
    setDraft(''); setEmojiOpen(false); setGifOpen(false); setGiftOpen(false)
    void loadMessages()
  }

  const createGroup = async () => {
    if (groupName.trim().length < 2) return toast('error', 'Group name must have at least 2 characters.')
    setBusy(true)
    const { data, error } = await supabase.from('chat_groups').insert({ name: groupName.trim(), description: description.trim(), owner_id: me }).select('id').single()
    if (error || !data) { setBusy(false); return toast('error', 'Could not create group: ' + (error?.message ?? 'Unknown error')) }
    const { error: memberError } = await supabase.from('chat_group_members').upsert({ group_id: data.id, user_id: me, role: 'owner' }, { onConflict: 'group_id,user_id' })
    setBusy(false)
    if (memberError) toast('error', 'Group created, but owner membership needs attention: ' + memberError.message)
    setCreating(false); setGroupName(''); setDescription('')
    await loadGroups(); setSelected(data.id); setMobileThread(true)
  }

  const searchPeople = async (value: string) => {
    setMemberQuery(value)
    if (value.trim().length < 2) { setMemberResults([]); return }
    const { data } = await supabase.from('profiles').select('id,username,full_name,avatar_url')
      .neq('id', me).or('username.ilike.%' + value.trim() + '%,full_name.ilike.%' + value.trim() + '%').limit(8)
    setMemberResults((data ?? []) as typeof memberResults)
  }
  const addMember = async (person: typeof memberResults[number]) => {
    const { error } = await supabase.from('chat_group_members').insert({ group_id: selected, user_id: person.id, role: 'member' })
    if (error) toast('error', error.code === '23505' ? 'This person is already in the group.' : 'Could not add member: ' + error.message)
    else { toast('success', person.full_name + ' added to group.'); setMembers((old) => [...old, { group_id: selected, user_id: person.id, role: 'member' }]); setMemberQuery(''); setMemberResults([]) }
  }
  const removeMember = async (userId: string) => {
    const { error } = await supabase.from('chat_group_members').delete().match({ group_id: selected, user_id: userId })
    if (error) toast('error', 'Could not remove member.')
    else setMembers((old) => old.filter((m) => !(m.group_id === selected && m.user_id === userId)))
  }
  const leaveGroup = async () => {
    const { error } = await supabase.from('chat_group_members').delete().match({ group_id: selected, user_id: me })
    if (error) toast('error', 'Could not leave this group.')
    else { setMobileThread(false); setSelected(''); void loadGroups() }
  }

  const roster = useMemo(() => members.filter((m) => m.group_id === selected), [members, selected])
  useEffect(() => {
    const missing = roster.map((m) => m.user_id).filter((id) => !profiles[id])
    if (!missing.length) return
    let live = true
    void supabase.from('profiles').select('id,username,full_name,avatar_url').in('id', missing).then(({ data }) => {
      if (live && data) setProfiles((old) => ({ ...old, ...Object.fromEntries(data.map((p) => [p.id, p])) }))
    })
    return () => { live = false }
  }, [roster, profiles])
  const formatTime = (value: string) => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const initials = (value: string) => value.split(/\s+/).slice(0, 2).map((x) => x[0] ?? '').join('').toUpperCase()

  return <div className={'groups-page' + (mobileThread ? ' thread-open' : '')}>
    <aside className="groups-list">
      <header className="groups-list-head"><div><span className="groups-eyebrow">KIKICHAT COMMUNITY</span><h1>Group chats</h1><p>Your people, one conversation.</p></div><button className="groups-icon-btn" onClick={() => setCreating(true)} aria-label="Create group"><Plus size={20}/></button></header>
      <label className="groups-search"><Search size={17}/><input placeholder="Find a group" onChange={(e) => { const q=e.target.value.toLowerCase(); document.querySelectorAll<HTMLElement>('.groups-row').forEach((el) => { el.hidden=!el.dataset.name?.includes(q) }) }}/></label>
      <div className="groups-list-scroll">
        {loading ? <p className="groups-empty">Loading your groups…</p> : groups.length ? groups.map((g) => <button key={g.id} data-name={g.name.toLowerCase()} className={'groups-row' + (selected === g.id ? ' active' : '')} onClick={() => { setSelected(g.id); setMobileThread(true) }}>
          <span className="groups-avatar">{g.avatar_url ? <img src={g.avatar_url} alt=""/> : <Users size={22}/>}</span><span className="groups-row-copy"><strong>{g.name}</strong><small>{g.description || 'Group conversation'}</small><em>{members.filter((m) => m.group_id === g.id).length} members</em></span>
        </button>) : <div className="groups-empty-state"><span><Users size={28}/></span><strong>No groups yet</strong><p>Create a group and bring your friends together.</p><button onClick={() => setCreating(true)}>Create your first group</button></div>}
      </div>
    </aside>
    <main className="groups-thread">
      {current ? <>
        <header className="groups-thread-head">
          <button className="groups-back" onClick={() => setMobileThread(false)} aria-label="Back to groups"><ArrowLeft size={19}/></button>
          <span className="groups-avatar">{current.avatar_url ? <img src={current.avatar_url} alt=""/> : <Users size={22}/>}</span>
          <div className="groups-thread-title"><strong>{current.name}</strong><small>{roster.length} members · {canManage ? 'Admin' : 'Member'}</small></div>
          <button className="groups-icon-btn" onClick={() => setShowMembers((v) => !v)} aria-label="Group members"><Users size={19}/></button>
          <button className="groups-icon-btn" onClick={() => setShowMembers((v) => !v)} aria-label="More group details"><MoreHorizontal size={20}/></button>
        </header>
        <div className="groups-messages">
          {messages.length ? messages.map((m) => {
            const sender = m.profile ?? profiles[m.sender_id]
            const gift = giftCatalog.find((g) => g.gift_key === m.gift_key)
            return <article key={m.id} className={'groups-message' + (m.sender_id === me ? ' mine' : '')}>
              {m.sender_id !== me && <span className="groups-message-avatar">{sender?.avatar_url ? <img src={sender.avatar_url} alt=""/> : initials(sender?.full_name ?? sender?.username ?? '?')}</span>}
              <div className="groups-message-body">{m.sender_id !== me && <small className="groups-sender">{sender?.full_name ?? sender?.username ?? 'Member'}</small>}
                {m.message_type === 'gift' && gift ? <div className="groups-gift-card"><span>{gift.emoji}</span><strong>{gift.title}</strong></div>
                  : m.message_type === 'gif' ? <img className="groups-gif" src={m.content} alt="GIF message" loading="lazy"/>
                  : <p>{m.content}</p>}
                <time>{formatTime(m.created_at)}</time>
              </div>
            </article>
          }) : <div className="groups-welcome"><span><MessageCircle size={30}/></span><h2>Start the conversation</h2><p>Say hello to everyone in {current.name}.</p></div>}
        </div>
        <footer className="groups-composer">
          {emojiOpen && <div className="groups-picker groups-emoji-picker">{QUICK_EMOJI.map((e) => <button key={e} onClick={() => setDraft((v) => v + e)}>{e}</button>)}</div>}
          {gifOpen && <div className="groups-picker groups-gif-picker"><div className="groups-picker-title"><strong>GIF moments</strong><button onClick={() => setGifOpen(false)}><X size={16}/></button></div><div className="groups-gif-grid">{GIF_STARTERS.map((g) => <button key={g.label} onClick={() => void send(g.url, 'gif')}><img src={g.url} alt=""/><span>{g.label}</span></button>)}</div><p>Choose a GIF to send it to the group.</p></div>}
          {giftOpen && <div className="groups-picker groups-gift-picker"><div className="groups-picker-title"><strong>Send a gift</strong><button onClick={() => setGiftOpen(false)}><X size={16}/></button></div><div className="groups-gift-grid">{giftCatalog.map((g) => <button key={g.gift_key} onClick={() => void send('', 'gift', g.gift_key)}><span>{g.emoji}</span><small>{g.title}</small></button>)}</div></div>}
          <div className="groups-composer-tools"><button onClick={() => { setEmojiOpen((v) => !v); setGifOpen(false); setGiftOpen(false) }} aria-label="Emoji"><Smile size={19}/></button><button onClick={() => { setGifOpen((v) => !v); setEmojiOpen(false); setGiftOpen(false) }} aria-label="GIFs"><span>GIF</span></button><button onClick={() => { setGiftOpen((v) => !v); setEmojiOpen(false); setGifOpen(false) }} aria-label="Gifts"><Gift size={19}/></button><span>Keep it kind and fun</span></div>
          <form onSubmit={(e) => { e.preventDefault(); void send() }}><input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={'Message ' + current.name + '…'} maxLength={4000}/><button type="submit" disabled={!draft.trim() || busy} aria-label="Send message"><Send size={18}/></button></form>
        </footer>
        {showMembers && <div className="groups-members-panel"><header><strong>Members · {roster.length}</strong><button onClick={() => setShowMembers(false)}><X size={18}/></button></header>
          {canManage && <div className="groups-add-member"><input value={memberQuery} onChange={(e) => void searchPeople(e.target.value)} placeholder="Search people to add…"/>{memberResults.map((p) => <button key={p.id} onClick={() => void addMember(p)}><span>{p.avatar_url ? <img src={p.avatar_url} alt=""/> : initials(p.full_name)}</span><span>{p.full_name}<small>@{p.username}</small></span><Plus size={16}/></button>)}</div>}
          <div className="groups-member-list">{roster.map((m) => { const p=profiles[m.user_id]; return <div key={m.user_id}><span className="groups-message-avatar">{p?.avatar_url ? <img src={p.avatar_url} alt=""/> : initials(p?.full_name ?? p?.username ?? 'Member')}</span><span>{p?.full_name ?? p?.username ?? 'Member'}<small>{m.role}</small></span>{canManage && m.user_id !== me && <button onClick={() => void removeMember(m.user_id)} title="Remove member"><X size={15}/></button>}</div>})}</div>
          <button className="groups-leave" onClick={() => void leaveGroup()}>Leave group</button>
        </div>}
      </> : <div className="groups-no-selection"><Users size={40}/><h2>Your group space</h2><p>Select a group or create one to start chatting.</p><button onClick={() => setCreating(true)}><Plus size={17}/> Create group</button></div>}
    </main>
    {creating && <div className="groups-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target===e.currentTarget) setCreating(false) }}><form className="groups-modal" onSubmit={(e) => { e.preventDefault(); void createGroup() }}><header><div><span className="groups-eyebrow">NEW SPACE</span><h2>Create a group</h2></div><button type="button" onClick={() => setCreating(false)}><X size={20}/></button></header><label>Group name<input autoFocus value={groupName} onChange={(e) => setGroupName(e.target.value)} maxLength={60} placeholder="e.g. Weekend Crew"/></label><label>Description<textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="What is this group about?"/></label><button className="groups-primary" disabled={busy || groupName.trim().length<2}>{busy ? 'Creating…' : 'Create group'}</button></form></div>}
  </div>
}
