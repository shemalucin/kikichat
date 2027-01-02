import { RichText } from '../emoji/RichText'
import { href } from './route'
import { PremiumBadge } from './PremiumBadge'
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type TouchEvent } from 'react'
import { ArrowDown, ArrowLeft, Check, CheckCheck, Clock, Copy, Images, MessageCircle, MoreHorizontal, MoreVertical, Palette, Pencil, Reply, Search, Trash2, X, UserPlus, FolderInput, Ban, Eye, Users } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { uploadDriveMedia, deleteDriveMedia } from './driveMedia'
import { avatarOf, nameOf, notifyChange, onChange } from './data'
import type { Message, Profile } from './chatTypes'
import { leftAt, useOnlineIds } from './presence'
import { setOpenChat } from './unread'
import { activeAgo, clock, dayLabel, listPreview, preview, shortAgo } from './chat/format'
import { MessageMedia } from './chat/MessageMedia'
import { Composer } from './chat/Composer'
import { useWallpaper, WallpaperPicker } from './chat/wallpapers'
import { prepareUpload } from '../lib/media'
import { VerifiedName } from './VerifiedBadge'
import './chat.css'

type Person = Profile & { last_seen_at?: string | null }
type Row = { person: Person; conv?: string; at: string; last?: Message; unread: number; followed: boolean; folder: 'primary' | 'general' }
type Reaction = { message_id: string; user_id: string; emoji: string }
type Local = Message & { peer: string; failed?: boolean; file?: File }
type Inbox = { conversation_id: string; person_id: string; last_message: Message | null; unread: number }

const EMOJI = ['👍', '❤️', '😂', '😮', '😢', '🔥']
const MAX_FILES = 10

export function ChatPage({ me, open }: { me: string; open?: string }) {
  const toast = useToast()
  const online = useOnlineIds()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [myProfile, setMyProfile] = useState<Profile | null>(null)
  const [query, setQuery] = useState('')
  const [peer, setPeer] = useState(open ?? '')
  const [messages, setMessages] = useState<Message[]>([])
  const [pending, setPending] = useState<Local[]>([])
  const [reactions, setReactions] = useState<Reaction[]>([])
  const [text, setText] = useState('')
  const [reply, setReply] = useState<Message | null>(null)
  const [edit, setEdit] = useState<Message | null>(null)
  const [active, setActive] = useState('')
  const [typing, setTyping] = useState(false)
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [limit, setLimit] = useState(40)
  const [files, setFiles] = useState<File[]>([])
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [away, setAway] = useState(false)
  const [confirm, setConfirm] = useState('')
  const [shared, setShared] = useState<Message[] | null>(null)
  const [dropping, setDropping] = useState(false)
  const wallpaper = useWallpaper(me, peer)
  const [menu, setMenu] = useState(false)
  const [activeTab, setActiveTab] = useState<'primary'|'general'|'requests'>('primary')
  const [accountMenu, setAccountMenu] = useState(false)
  const [picking, setPicking] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  const [newQuery, setNewQuery] = useState('')
  const [rowMenu, setRowMenu] = useState('')
  const [photoOpen, setPhotoOpen] = useState(false)
  const [groupPeer, setGroupPeer] = useState('')
  const [groups, setGroups] = useState<Array<{id:string;name:string;owner_id:string}>>([])
  const [groupsBusy, setGroupsBusy] = useState(false)
  const room = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const bottom = useRef(true)
  const height = useRef(0)
  const typed = useRef(0)
  const size = useRef(40)
  const reload = useRef<() => void>(() => {})
  const idle = useRef(0)
  const stopTyping = useCallback(() => {
    window.clearTimeout(idle.current)
    if (!typed.current) return
    typed.current = 0
    void room.current?.send({ type: 'broadcast', event: 'stop_typing', payload: { from: me } })
  }, [me])
  const creating = useRef(new Map<string, Promise<string>>())
  const pressTimer = useRef<ReturnType<typeof window.setTimeout> | null>(null)
  const touchOrigin = useRef<{ x: number; y: number; id: string } | null>(null)
  const suppressMessageClick = useRef(false)

  const beginMessageTouch = (event: TouchEvent, message: Message) => {
    if (message.is_deleted) return
    const touch = event.touches[0]
    touchOrigin.current = { x: touch.clientX, y: touch.clientY, id: message.id }
    suppressMessageClick.current = false
    if (pressTimer.current) window.clearTimeout(pressTimer.current)
    pressTimer.current = window.setTimeout(() => {
      suppressMessageClick.current = true
      setActive(message.id)
    }, 480)
  }
  const moveMessageTouch = (event: React.TouchEvent) => {
    const origin = touchOrigin.current
    if (!origin) return
    const touch = event.touches[0]
    const dx = touch.clientX - origin.x
    const dy = touch.clientY - origin.y
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) {
      if (pressTimer.current) window.clearTimeout(pressTimer.current)
      pressTimer.current = null
    }
    // A deliberate right-swipe replies to the message under the finger.
    if (dx > 64 && Math.abs(dy) < 48) {
      const target = shown.find((item) => item.id === origin.id)
      if (target && !target.is_deleted && allowed) {
        suppressMessageClick.current = true
        setReply(target); setEdit(null); setActive('')
        touchOrigin.current = null
      }
    }
  }
  const endMessageTouch = () => {
    if (pressTimer.current) window.clearTimeout(pressTimer.current)
    pressTimer.current = null
    touchOrigin.current = null
  }

  const loadList = useCallback(async () => {
    const [profiles, inbox, preferences] = await Promise.all([
      supabase.from('profiles').select('*').neq('id', me),
      supabase.rpc('chat_inbox'),
      supabase.from('chat_inbox_preferences').select('peer_id,folder,hidden_at').eq('user_id', me),
    ])
    if (profiles.error || inbox.error || preferences.error) { toast('error', 'Could not load your chats.'); return }
    const follows = await supabase.from('follows').select('following_id').eq('follower_id', me)
    if (follows.error) { toast('error', 'Could not load your contacts.'); return }
    const followedIds = new Set((follows.data ?? []).map((x) => x.following_id))
    const prefs = new Map((preferences.data ?? []).map((x) => [x.peer_id, x]))
    const chats = inbox.data as Inbox[]
    const chatByPeer = new Map(chats.map((c) => [c.person_id, c]))
    const next: Row[] = (profiles.data as Person[]).flatMap((person) => {
      const pref = prefs.get(person.id)
      if (pref?.hidden_at) return []
      const c = chatByPeer.get(person.id)
      return [{ person, followed: followedIds.has(person.id), folder: pref?.folder === 'general' ? 'general' : 'primary',
        conv: c?.conversation_id, last: c?.last_message ?? undefined, at: c?.last_message?.created_at ?? '',
        unread: Number(c?.unread ?? 0) }]
    })
    setRows(next.sort((a, b) => b.at.localeCompare(a.at) || nameOf(a.person).localeCompare(nameOf(b.person))))
  }, [me, toast])

  useEffect(() => { void supabase.from('profiles').select('*').eq('id', me).maybeSingle().then(({data}) => setMyProfile(data as Profile | null)) }, [me])

  useEffect(() => {
    void loadList()
    // A burst of changes causes one reload.
    let wait = 0
    const soon = () => { window.clearTimeout(wait); wait = window.setTimeout(() => void loadList(), 250) }
    const ch = supabase.channel(`list-${crypto.randomUUID()}`)
    for (const table of ['messages', 'conversations', 'follows']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, soon)
    ch.subscribe()
    const off = onChange(soon)
    const timer = window.setInterval(soon, 10000)
    return () => { off(); window.clearTimeout(wait); window.clearInterval(timer); void supabase.removeChannel(ch) }
  }, [loadList])

  const current = rows?.find((r) => r.person.id === peer)
  const conv = current?.conv

  // Mark the selected conversation read immediately, then refresh the inbox
  // count from the server so badges clear consistently across devices.
  useEffect(() => {
    if (!peer || !conv || document.hidden) return
    let live = true
    void supabase.rpc('mark_messages', { c: conv, seen: true }).then(() => {
      if (live) { notifyChange(); void loadList() }
    })
    return () => { live = false }
  }, [peer, conv, loadList])
  const [stranger, setStranger] = useState<Person | null>(null)
  const person = current?.person ?? (stranger?.id === peer ? stranger : null)

  useEffect(() => { setPeer(open ?? '') }, [open])
  // Opening a chat clears its badge at once; the database is updated when its messages load.
  useEffect(() => { setOpenChat(peer); return () => setOpenChat('') }, [peer])
  // Keeps "Active 5m ago" and the list times current.
  const [, tick] = useState(0)
  useEffect(() => { const timer = window.setInterval(() => tick((n) => n + 1), 30000); return () => window.clearInterval(timer) }, [])
  useEffect(() => {
    setMessages([]); setReactions([]); setText(''); setReply(null); setEdit(null); setActive(''); setTyping(false); setLimit(40); size.current = 40
    setFiles([]); setShared(null); setAway(false)
    bottom.current = true; setAllowed(null)
  }, [peer])
  useEffect(() => {
    if (peer && rows && !current) void supabase.from('profiles').select('*').eq('id', peer).maybeSingle().then(({ data }) => setStranger(data))
  }, [peer, rows, current])
  useEffect(() => {
    let live = true
    if (peer) void supabase.rpc('can_message', { a: me, b: peer }).then(({ data }) => { if (live) setAllowed(data === true) })
    return () => { live = false }
  }, [me, peer, rows])

  useEffect(() => {
    if (!conv) return
    let live = true
    let timer = 0
    const load = async () => {
      const { data } = await supabase.from('messages').select('*').eq('conversation_id', conv).order('created_at', { ascending: false }).limit(size.current)
      if (!data || !live) return
      const next = (data as Message[]).reverse()
      setMessages(next)
      setPending((all) => all.filter((p) => !next.some((m) => m.id === p.id)))
      const r = await supabase.from('message_reactions').select('message_id,user_id,emoji').in('message_id', next.map((m) => m.id))
      if (live && r.data) setReactions(r.data)
      if (document.visibilityState === 'visible' && next.some((m) => m.sender_id !== me && !(m as Message & { opened_at?: string }).opened_at)) {
        await supabase.rpc('mark_messages', { c: conv, seen: true }); notifyChange()
      }
    }
    reload.current = () => void load()
    const changes = supabase.channel(`thread-db-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conv}` }, ({ eventType, new: row }) => {
        // Paint the new row at once, then reconcile.
        if (eventType === 'INSERT') { setMessages((all) => all.some((m) => m.id === row.id) ? all : [...all, row as Message]); if (row.sender_id !== me) setTyping(false) }
        void load()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions', filter: `conversation_id=eq.${conv}` }, () => void load())
      .subscribe()
    const ch = supabase.channel(`thread-${conv}`)
      .on('broadcast', { event: 'react' }, () => void load())
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (payload?.from === me) return
        setTyping(true); window.clearTimeout(timer); timer = window.setTimeout(() => setTyping(false), 3000)
      })
      .on('broadcast', { event: 'stop_typing' }, ({ payload }) => { if (payload?.from !== me) setTyping(false) })
      .subscribe()
    room.current = ch
    void load()
    // Keeps messages arriving even when the live connection is blocked or drops.
    const poll = window.setInterval(() => { if (!document.hidden) void load() }, 6000)
    const visible = () => void load()
    const restored = () => { if (!document.hidden) void load() }
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('pageshow', restored)
    return () => { live = false; stopTyping(); window.clearInterval(poll); room.current = null; window.clearTimeout(timer); document.removeEventListener('visibilitychange', visible); window.removeEventListener('pageshow', restored); void supabase.removeChannel(ch); void supabase.removeChannel(changes) }
  }, [conv, me, loadList, stopTyping])
  useEffect(() => { if (limit > 40) reload.current() }, [limit])

  const shown: Local[] = [...messages.map((m) => ({ ...m, peer })), ...pending.filter((p) => p.peer === peer && !messages.some((m) => m.id === p.id))]

  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    if (height.current) { el.scrollTop = el.scrollHeight - height.current; height.current = 0 }
    else if (bottom.current) el.scrollTo({ top: el.scrollHeight, behavior: messages.length ? 'smooth' : 'auto' })
  }, [messages, pending, typing])

  const onScroll = () => {
    const el = list.current!
    bottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    setAway(!bottom.current)
    if (el.scrollTop === 0 && messages.length >= limit) { height.current = el.scrollHeight; size.current = limit + 40; setLimit(size.current) }
  }

  const ensure = (other: string, known?: string) => {
    if (known) return Promise.resolve(known)
    let job = creating.current.get(other)
    if (!job) {
      job = (async () => {
        const find = async () => {
          const { data, error } = await supabase.from('conversations').select('id')
            .or(`and(user1_id.eq.${me},user2_id.eq.${other}),and(user1_id.eq.${other},user2_id.eq.${me})`)
            .maybeSingle()
          if (error) throw new Error(`Could not look up conversation: ${error.message}`)
          return data?.id as string | undefined
        }

        const existing = await find()
        if (existing) return existing

        const { data, error } = await supabase.from('conversations')
          .insert({ user1_id: me, user2_id: other })
          .select('id')
          .single()

        if (!error && data?.id) return data.id as string

        // Another tab/device may have created the same pair between lookup and insert.
        if (error?.code === '23505') {
          const raced = await find()
          if (raced) return raced
        }

        if (error) throw new Error(`Could not create conversation: ${error.message}`)
        throw new Error('Conversation was not created. Check messaging permissions and try again.')
      })().finally(() => creating.current.delete(other))
      creating.current.set(other, job)
    }
    return job
  }

  const deliver = async (m: Local, known?: string, voiceDuration?: number) => {
    let uploadedPath: string | null = null
    try {
      const id = await ensure(m.peer, known)
      let path: string | null = null
      const file = m.file && await prepareUpload(m.file)
      if (file) {
        if (file.size > 26214400) throw new Error('Files must be 25 MB or smaller.')
        path = await uploadDriveMedia(file, `${m.id}-${file.name.replace(/[^\w.-]/g, '_')}`, 'private')
        uploadedPath = path
      }
      const payload = {
        id: m.id,
        conversation_id: id,
        sender_id: me,
        content: m.content,
        reply_to_id: m.reply_to_id,
        message_type: m.message_type,
        media_url: path,
        storage_url: m.message_type === 'voice' ? path : null,
        duration_seconds: m.message_type === 'voice' ? Math.min(180, Math.max(0, voiceDuration ?? 0)) : null,
        attachment_name: file?.name ?? null,
        mime_type: file?.type ?? null,
        file_size: file?.size ?? null,
      }
      const { data: inserted, error } = await supabase.from('messages').insert(payload).select('*').single()
      let saved = inserted as Message | null
      if (error?.code === '23505') {
        // A retry or second device may already have committed this client message ID.
        const { data, error: verifyError } = await supabase.from('messages').select('*').eq('id', m.id).maybeSingle()
        if (verifyError || !data) throw verifyError ?? new Error('Message already exists but could not be confirmed.')
        saved = data as Message
      } else if (error) {
        throw new Error(error.message || 'The message could not be saved.')
      }
      if (!saved) throw new Error('The server did not confirm the message.')
      // Commit the server-confirmed row immediately instead of waiting for the
      // realtime subscription or its polling fallback to reconcile the bubble.
      setMessages((all) => [...all.filter((item) => item.id !== saved!.id), saved!]
        .sort((a, b) => a.created_at.localeCompare(b.created_at)))
      setPending((all) => all.filter((item) => item.id !== m.id))
      reload.current()
      await loadList()
    } catch (error) {
      if (uploadedPath) void deleteDriveMedia(uploadedPath)
      setPending((all) => all.map((p) => p.id === m.id ? { ...p, failed: true } : p))
      const reason = (error as { message?: string })?.message
      toast('error', `Message not sent${reason ? `: ${reason}` : ''}. Tap it to retry.`)
    }
  }

  const post = (content: string, file?: File, replyTo = reply?.id ?? null, voiceDuration?: number) => {
    if (allowed === null) return toast('error', 'Checking chat permissions. Please try sending again in a moment.')
    if (!allowed) return toast('error', 'Messaging is not available with this person. Check your message privacy settings.')
    if (file && file.size > 26214400) return toast('error', 'Files must be 25 MB or smaller.')
    const kind = !file ? 'text' : file.type.startsWith('image/') || /\.hei[cf]$/i.test(file.name) ? 'image' : file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'voice' : 'file'
    const now = new Date().toISOString()
    const m: Local = { id: crypto.randomUUID(), peer, file, conversation_id: conv ?? '', sender_id: me, content, message_type: kind, media_url: null,
      reply_to_id: replyTo, is_edited: false, is_deleted: false, created_at: now, updated_at: now, read_at: null, delivered_at: null }
    bottom.current = true
    setPending((all) => [...all, m]); setReply(null)
    void deliver(m, conv, voiceDuration)
  }

  const addFiles = (added: File[]) => {
    if (!allowed || edit || !added.length) return
    const small = added.filter((f) => f.size <= 26214400)
    if (small.length < added.length) toast('error', 'Files must be 25 MB or smaller.')
    if (files.length + small.length > MAX_FILES) toast('error', `Send up to ${MAX_FILES} files at a time.`)
    setFiles((all) => [...all, ...small].slice(0, MAX_FILES))
  }

  const submit = async () => {
    const content = text.trim()
    if (!allowed || (!content && !files.length)) return
    stopTyping()
    if (!edit) {
      setText(''); setFiles([])
      if (!files.length) return post(content)
      // The caption and the reply go with the first file.
      return files.forEach((file, i) => post(i ? '' : content, file, i ? null : reply?.id ?? null))
    }
    if (!content) return
    setText(''); setEdit(null)
    setMessages((all) => all.map((m) => m.id === edit.id ? { ...m, content, is_edited: true } : m))
    const { error } = await supabase.from('messages').update({ content }).eq('id', edit.id)
    if (error) toast('error', 'Could not edit message.')
  }

  const remove = async (m: Message) => {
    setActive(''); setConfirm('')
    const { error } = await supabase.from('messages').update({ is_deleted: true }).eq('id', m.id)
    if (error) return toast('error', 'Could not delete message.')
    setMessages((all) => all.map((x) => x.id === m.id ? { ...x, is_deleted: true } : x))
    if (m.media_url) { if (/^https?:\/\//i.test(m.media_url)) void deleteDriveMedia(m.media_url); else void supabase.storage.from('chat-attachments').remove([m.media_url]) }
  }

  const react = async (id: string, emoji: string) => {
    const mine = { message_id: id, user_id: me, emoji }
    const has = reactions.some((r) => r.message_id === id && r.user_id === me && r.emoji === emoji)
    setReactions((all) => has ? all.filter((r) => !(r.message_id === id && r.user_id === me && r.emoji === emoji)) : [...all, mine])
    setActive('')
    const { error } = has ? await supabase.from('message_reactions').delete().match(mine) : await supabase.from('message_reactions').insert(mine)
    if (error) toast('error', 'Could not react.')
    else void room.current?.send({ type: 'broadcast', event: 'react', payload: {} })
  }

  const type = (value: string) => {
    setText(value)
    window.clearTimeout(idle.current)
    if (!value.trim()) return stopTyping()
    idle.current = window.setTimeout(stopTyping, 1500)
    if (Date.now() - typed.current < 1000) return
    typed.current = Date.now()
    void room.current?.send({ type: 'broadcast', event: 'typing', payload: { from: me } })
  }

  const moveToGeneral = async (id: string) => {
    const { error } = await supabase.from('chat_inbox_preferences').upsert({ user_id: me, peer_id: id, folder: 'general', hidden_at: null }, { onConflict: 'user_id,peer_id' })
    if (error) return toast('error', 'Could not move this chat to General.')
    setRowMenu(''); notifyChange(); await loadList(); toast('success', 'Chat moved to General.')
  }
  const deleteChat = async (id: string) => {
    const { error } = await supabase.from('chat_inbox_preferences').upsert({ user_id: me, peer_id: id, hidden_at: new Date().toISOString() }, { onConflict: 'user_id,peer_id' })
    if (error) return toast('error', 'Could not delete this chat.')
    setRowMenu(''); if (peer === id) setPeer(''); notifyChange(); await loadList(); toast('success', 'Chat removed from your inbox.')
  }
  const blockChat = async (id: string) => {
    const { error } = await supabase.from('blocks').upsert({ blocker_id: me, blocked_id: id }, { onConflict: 'blocker_id,blocked_id' })
    if (error) return toast('error', 'Could not block this user.')
    setRowMenu(''); if (peer === id) setPeer(''); notifyChange(); await loadList(); toast('success', 'User blocked.')
  }
  const openGroupPicker = async (id: string) => {
    setGroupPeer(id); setRowMenu(''); setGroupsBusy(true)
    const { data, error } = await supabase.from('chat_groups').select('id,name,owner_id').order('created_at', { ascending: false })
    setGroupsBusy(false)
    if (error) { toast('error', 'Could not load your groups.'); setGroupPeer(''); return }
    setGroups((data ?? []) as Array<{id:string;name:string;owner_id:string}>)
  }
  const addPeerToGroup = async (groupId: string) => {
    const { error } = await supabase.from('chat_group_members').insert({ group_id: groupId, user_id: groupPeer, role: 'member' })
    if (error) return toast('error', error.code === '23505' ? 'This user is already in that group.' : 'Could not add this user. Only group admins can add members.')
    setGroupPeer(''); toast('success', 'User added to group.')
  }

  const follow = async () => {
    const { error } = await supabase.from('follows').insert({ follower_id: me, following_id: peer })
    if (error) toast('error', 'Could not follow.')
    else { notifyChange(); void loadList() }
  }

  const showShared = async () => {
    if (shared) return setShared(null)
    if (!conv) return setShared([])
    const { data, error } = await supabase.from('messages').select('*').eq('conversation_id', conv).eq('is_deleted', false).neq('message_type', 'text').order('created_at', { ascending: false }).limit(60)
    if (error) toast('error', 'Could not load shared media.')
    else setShared(data as Message[])
  }
  const jump = (id: string) => {
    const el = list.current?.querySelector(`[data-id="${id}"]`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el?.animate([{ filter: 'brightness(1.9)' }, { filter: 'none' }], 1200)
  }
  const toEnd = () => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' })

  const q = query.trim().toLowerCase().replace(/^@/, '')
  // Define this before filtering: the Unread filter invokes it while rendering.
  const unreadOf = (r: Row) => r.person.id === peer ? 0 : r.unread
  const visible = (rows ?? []).filter((r) => { const tabMatch = activeTab === 'primary' ? r.folder === 'primary' : activeTab === 'general' ? r.folder === 'general' : false; return tabMatch && (!unreadOnly || unreadOf(r) > 0) && `${r.person.full_name} ${r.person.username}`.toLowerCase().includes(q) })
  const totalUnread = (rows ?? []).reduce((n, r) => n + unreadOf(r), 0)
  const lastActive = (p: Person) => Math.max(p.last_seen_at ? Date.parse(p.last_seen_at) : 0, leftAt.get(p.id) ?? 0)
  const face = (p: Person) => <span className="kc-face"><img src={avatarOf(p)} alt="" />{online.has(p.id) && <i title="Online" />}</span>

  return (
    <div className={`page chat-page kchat ${peer ? 'open' : ''}`}>
      <aside>
        <div className="kc-inbox-head"><div className="kc-account-wrap"><button className="kc-account-trigger" onClick={() => setAccountMenu(v => !v)} aria-expanded={accountMenu}><img src={avatarOf(myProfile)} alt=""/><strong>{myProfile?.username ? `@${myProfile.username}` : 'Your account'}</strong><span>⌄</span></button>{accountMenu && <div className="kc-account-menu"><button onClick={() => { setAccountMenu(false); window.location.hash = '#/profile' }}>Your profile</button><button onClick={() => { setAccountMenu(false); window.location.hash = '#/settings' }}>Settings</button></div>}</div><button className="kc-new-message" aria-label="New message" title="New message" onClick={() => { setNewQuery(''); setNewOpen(true) }}><MessageCircle size={20}/><span>+</span></button></div>
        <a className="kc-groups-entry" href={href('groups')}><MessageCircle size={18}/><span><strong>Groups</strong><small>Conversations with your people</small></span><b>›</b></a>
        <div className="kc-tabs" role="tablist" aria-label="Message folders">{([['primary','Primary'],['general','General'],['requests','Requests']] as const).map(([key,label])=><button key={key} role="tab" aria-selected={activeTab===key} className={activeTab===key?'active':''} onClick={()=>setActiveTab(key)}>{label}{key==='requests' && (rows??[]).filter(r=>!r.followed).length>0 && <i>{(rows??[]).filter(r=>!r.followed).length}</i>}</button>)}</div>
        <label className="kc-search"><Search size={16} /><input type="search" aria-label="Search chats" placeholder="Search people" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <div className="kc-filters"><button aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>All</button><button aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>Unread{totalUnread > 0 && ` (${totalUnread})`}</button></div>
        <div className="kc-rows">
          {!rows && [0, 1, 2, 3].map((i) => <div className="kc-ghost" key={i} />)}
          {rows && !visible.length && <p>{q ? 'No matches.' : unreadOnly ? 'You’re all caught up.' : 'Follow someone to start chatting.'}</p>}
          {visible.map((r) => (
            <div className={`kc-chat-row ${r.person.id === peer ? 'active' : ''} ${unreadOf(r) ? 'unread' : ''}`} key={r.person.id}>
              <button className="kc-chat-open" onClick={() => { setPeer(r.person.id); setRowMenu('') }}>
                {face(r.person)}
                <span className="kc-who"><strong><VerifiedName userId={r.person.id}>{nameOf(r.person)}</VerifiedName> <PremiumBadge userId={r.person.id} /></strong><small>{r.last?.sender_id === me && !r.last.is_deleted ? 'You: ' : ''}{r.last ? listPreview(r.last) : 'Say hello 👋'}</small></span>
                <span className="kc-meta">{r.at && <small>{shortAgo(r.at)}</small>}{unreadOf(r) > 0 && <span className="kc-new"><b>{unreadOf(r) > 99 ? '99+' : unreadOf(r)}</b><i aria-label="Unread" /></span>}</span>
              </button>
              <button className="kc-row-menu-trigger" aria-label={`Options for ${nameOf(r.person)}`} aria-expanded={rowMenu===r.person.id} onClick={() => setRowMenu(rowMenu===r.person.id?'':r.person.id)}><MoreHorizontal size={18}/></button>
              {rowMenu===r.person.id && <div className="kc-row-menu">
                <button onClick={() => void moveToGeneral(r.person.id)}><FolderInput size={16}/>Add to General</button>
                <button onClick={() => void openGroupPicker(r.person.id)}><Users size={16}/>Add to Group</button>
                <button className="danger" onClick={() => void blockChat(r.person.id)}><Ban size={16}/>Block Chat</button>
                <button className="danger" onClick={() => void deleteChat(r.person.id)}><Trash2 size={16}/>Delete Chat</button>
              </div>}
            </div>
          ))}
        </div>
      </aside>

      <section onDragOver={(e) => { if (allowed && !edit && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDropping(true) } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false) }}
        onDrop={(e) => { e.preventDefault(); setDropping(false); addFiles([...e.dataTransfer.files]) }}>
        {!person ? <div className="kc-empty"><span className="kc-empty-icon"><MessageCircle size={34}/></span><strong>Your Messages</strong><span>Send a private message to a friend or start a conversation with someone in your community.</span><button type="button" onClick={() => { setNewQuery(''); setNewOpen(true) }}>Send Message</button></div> : <>
          <header>
            <button className="kc-back" aria-label="Back to chats" onClick={() => setPeer('')}><ArrowLeft size={20} /></button>
            <button type="button" className="kc-profile-photo-trigger" aria-label="View profile photo" onClick={() => setPhotoOpen(true)}>{face(person)}</button>
            <span className="kc-who"><strong><VerifiedName userId={person.id}>{nameOf(person)}</VerifiedName> <PremiumBadge userId={person.id} /></strong>
              <small className={typing || online.has(person.id) ? 'on' : ''}>{typing ? 'Typing…' : online.has(person.id) ? <><i className="kc-now" />Active now</> : lastActive(person) ? activeAgo(lastActive(person)) : `@${person.username}`}</small></span>
            <button aria-label="Shared media" title="Shared media" aria-pressed={Boolean(shared)} onClick={() => void showShared()}><Images size={20} /></button>
            <div className="kc-menu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false) }}>
              <button aria-label="Chat settings" aria-expanded={menu} onClick={(e) => { e.currentTarget.focus(); setMenu(!menu) }}><MoreVertical size={20} /></button>
              {menu && <div><button onClick={() => { setMenu(false); setPicking(true) }}><Palette size={18} /> Chat Theme / Wallpaper</button></div>}
            </div>
            {picking && <WallpaperPicker current={wallpaper.current} onApply={(id, all) => wallpaper.apply(id, all)} onClose={() => setPicking(false)} />}
          </header>
          {shared ? <div className="kc-shared">
            {!shared.length && <p>Photos, videos and files you share will appear here.</p>}
            {shared.map((m) => <div key={m.id}><MessageMedia m={m} /><small>{dayLabel(m.created_at)}</small></div>)}
          </div> : <div className={`kc-thread wp-${wallpaper.current}`} ref={list} onScroll={onScroll} onKeyDown={(e) => { if (e.key === 'Escape') setActive('') }}>
            {!shown.length && allowed && <div className="kc-welcome">{face(person)}<p>{current?.followed ? `You follow @${person.username}. ` : ''}Say hello to start the conversation.</p>
              {['👋', 'Hey! How are you?', 'Hi, nice to connect!'].map((g) => <button key={g} onClick={() => post(g)}>{g}</button>)}</div>}
            {shown.map((m, i) => {
              const mine = m.sender_id === me
              const local = pending.find((p) => p.id === m.id && !messages.some((x) => x.id === m.id))
              const quoted = shown.find((x) => x.id === m.reply_to_id)
              const marks = reactions.filter((r) => r.message_id === m.id)
              const day = dayLabel(m.created_at), newDay = !i || dayLabel(shown[i - 1].created_at) !== day
              // Messages from one person within five minutes form a group.
              const together = (a?: Local, b?: Local) => Boolean(a && b) && a!.sender_id === b!.sender_id && dayLabel(a!.created_at) === dayLabel(b!.created_at) && Math.abs(Date.parse(b!.created_at) - Date.parse(a!.created_at)) < 300000
              const last = !together(m, shown[i + 1])
              const retry = () => { if (local?.failed) { setPending((all) => all.map((p) => p.id === m.id ? { ...p, failed: false } : p)); void deliver(local, conv) } }
              return (
                <Fragment key={m.id}>
                  {newDay && <div className="kc-day"><span>{day}</span></div>}
                  <div data-id={m.id} className={`kc-msg ${mine ? 'mine' : ''} ${together(shown[i - 1], m) ? 'joined' : ''} ${last ? 'last' : ''}`} onTouchStart={(e) => beginMessageTouch(e, m)} onTouchMove={moveMessageTouch} onTouchEnd={endMessageTouch} onTouchCancel={endMessageTouch}>
                    <div className="kc-row">
                      <div className={`kc-bubble ${m.is_deleted ? 'gone' : ''} ${!m.content && (m.message_type === 'image' || m.message_type === 'video') && !m.is_deleted ? 'bare media-only' : ''}`} onClick={() => { if (suppressMessageClick.current) { suppressMessageClick.current = false; return } if (local?.failed) retry(); else setActive(active === m.id ? '' : m.id) }}>
                        {m.reply_to_id && <button type="button" className="kc-quote" onClick={(e) => { e.stopPropagation(); jump(m.reply_to_id!) }}>{quoted ? preview(quoted) : 'Earlier message'}</button>}
                        {m.is_deleted ? <em>Message deleted</em> : <>{m.message_type !== 'text' && <MessageMedia m={m} local={local?.file} />}{m.content && <p><RichText text={m.content}/></p>}</>}
                        <small>{m.is_edited && !m.is_deleted && 'edited '}{clock(m.created_at)}
                          {mine && !m.is_deleted && (local ? (local.failed ? <span className="bad">Not sent. Tap to retry</span> : <Clock size={12} aria-label="Sending" />)
                            : m.read_at ? <CheckCheck size={14} className="seen" aria-label="Seen" /> : m.delivered_at ? <CheckCheck size={14} aria-label="Delivered" /> : <Check size={14} aria-label="Sent" />)}</small>
                      </div>
                      {!m.is_deleted && !local && <button type="button" className="kc-more" aria-label="Message options" aria-expanded={active === m.id} onClick={() => setActive(active === m.id ? '' : m.id)}><MoreHorizontal size={16} /></button>}
                    </div>
                    {marks.length > 0 && <div className="kc-marks">{[...new Set(marks.map((r) => r.emoji))].map((e) => <button key={e} aria-pressed={marks.some((r) => r.emoji === e && r.user_id === me)} onClick={() => void react(m.id, e)}>{e} {marks.filter((r) => r.emoji === e).length}</button>)}</div>}
                    {active === m.id && !m.is_deleted && !local && <div className="kc-actions">
                      {allowed && <div>{EMOJI.map((e) => <button key={e} aria-label={`React ${e}`} onClick={() => void react(m.id, e)}>{e}</button>)}</div>}
                      <div>
                        {allowed && <button onClick={() => { setReply(m); setEdit(null); setActive('') }}><Reply size={15} />Reply</button>}
                        {allowed && <button onClick={() => void react(m.id, '👍')}><span aria-hidden="true">👍</span>Like</button>}
                        {m.content && <button onClick={() => { void navigator.clipboard.writeText(m.content).then(() => toast('success', 'Copied.'), () => toast('error', 'Could not copy.')); setActive('') }}><Copy size={15} />Copy</button>}
                        {mine && allowed && <button onClick={() => { setEdit(m); setReply(null); setFiles([]); setText(m.content); setActive('') }}><Pencil size={15} />Edit</button>}
                        {mine && <button className="bad" onClick={() => confirm === m.id ? void remove(m) : setConfirm(m.id)}><Trash2 size={15} />{confirm === m.id ? 'Tap to confirm' : 'Delete'}</button>}
                      </div>
                    </div>}
                  </div>
                </Fragment>
              )
            })}
            {typing && <div className="kc-typing" role="status" aria-label={`${nameOf(person)} is typing`}><i /><i /><i /></div>}
          </div>}
          <div className="kc-dock">
            {away && !shared && <button type="button" className="kc-down" aria-label="Jump to newest message" onClick={toEnd}><ArrowDown size={18} /></button>}
            {(reply || edit) && <div className="kc-context"><span><strong>{edit ? 'Editing message' : 'Replying'}</strong><small>{preview(edit ?? reply)}</small></span><button aria-label="Cancel" onClick={() => { setReply(null); setEdit(null); setText('') }}><X size={16} /></button></div>}
            {allowed === null ? null : !allowed ? <div className="kc-context">{current?.followed ? 'Messaging is unavailable with this person.' : <>Follow @{person.username} to reply.<button className="kc-follow" onClick={() => void follow()}>Follow</button></>}</div> : (
              <Composer key={peer} text={text} setText={type} files={files} addFiles={addFiles} removeFile={(i) => setFiles((all) => all.filter((_, x) => x !== i))}
                editing={Boolean(edit)} send={() => void submit()} sendVoice={(file, duration) => post('', file, reply?.id ?? null, duration)} />)}
          </div>
          {dropping && <div className="kc-drop">Drop to attach</div>}
        </>}
      </section>

      {photoOpen && person && <div className="kc-profile-photo-viewer" role="dialog" aria-modal="true" aria-label={`${nameOf(person)} profile photo`} onClick={() => setPhotoOpen(false)}>
        <button type="button" className="kc-photo-close" aria-label="Close photo" onClick={() => setPhotoOpen(false)}><X size={24}/></button>
        <div className="kc-photo-caption">{nameOf(person)}</div>
        <img src={avatarOf(person)} alt={`${nameOf(person)} profile`} onClick={(e) => e.stopPropagation()}/>
      </div>}
      {groupPeer && <div className="kc-picker-shade" role="presentation" onMouseDown={(e) => { if(e.target===e.currentTarget) setGroupPeer('') }}>
        <section className="kc-picker" role="dialog" aria-modal="true" aria-labelledby="kc-group-picker-title">
          <header><h2 id="kc-group-picker-title">Add to Group</h2><button type="button" aria-label="Close" onClick={() => setGroupPeer('')}><X size={20}/></button></header>
          <div className="kc-picker-list">{groupsBusy ? <p>Loading groups…</p> : !groups.length ? <p>You have no groups yet. Create a group first.</p> : groups.map(g => <button type="button" key={g.id} onClick={() => void addPeerToGroup(g.id)}><span className="kc-who"><strong>{g.name}</strong><small>{g.owner_id===me?'You are the owner':'Group'}</small></span><span className="kc-picker-go">Add</span></button>)}</div>
        </section>
      </div>}
      {newOpen && (
        <div className="kc-picker-shade" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setNewOpen(false) }}>
          <section className="kc-picker" role="dialog" aria-modal="true" aria-labelledby="kc-picker-title">
            <header><h2 id="kc-picker-title">New message</h2><button type="button" aria-label="Close" onClick={() => setNewOpen(false)}><X size={20} /></button></header>
            <label className="kc-picker-search"><Search size={16} aria-hidden="true" /><input autoFocus aria-label="Search people to message" placeholder="Search people" value={newQuery} onChange={(e) => setNewQuery(e.target.value)} /></label>
            <div className="kc-picker-list">
              {(() => {
                const term = newQuery.trim().toLowerCase().replace(/^@/, '')
                const people = (rows ?? []).filter((r) => r.followed || r.conv).filter((r) => !term || `${r.person.full_name ?? ''} ${r.person.username}`.toLowerCase().includes(term))
                if (!rows) return <p>Loading people…</p>
                if (!people.length) return <p>{term ? `No one matches “${newQuery.trim()}”.` : 'Follow people to start a private chat. You can message people you follow.'}</p>
                return people.map((r) => (
                  <button type="button" key={r.person.id} onClick={() => { setPeer(r.person.id); setNewOpen(false); setNewQuery('') }}>
                    {face(r.person)}
                    <span className="kc-who"><strong><VerifiedName userId={r.person.id}>{nameOf(r.person)}</VerifiedName> <PremiumBadge userId={r.person.id} /></strong><small>@{r.person.username}</small></span>
                    <span className="kc-picker-go">Message</span>
                  </button>
                ))
              })()}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
