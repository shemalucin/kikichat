import { useEffect, useRef, useState } from 'react'
import { Ban, Flag, Link2, MoreHorizontal, Settings } from 'lucide-react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { notifyChange } from './data'
import { submitContentReport } from '../lib/api'
import { go, href } from './route'

export function ProfileMenu({ me, userId, username }: { me: string; userId: string; username: string }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const mine = me === userId

  useEffect(() => {
    supabase.from('blocks').select('blocked_id').eq('blocker_id', me).eq('blocked_id', userId).maybeSingle()
      .then(({ data }) => setBlocked(Boolean(data)))
  }, [me, userId])
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [])

  const copy = async () => {
    setOpen(false)
    try {
      await navigator.clipboard.writeText(window.location.origin + window.location.pathname + href('u', username))
      toast('success', 'Profile link copied.')
    } catch { toast('error', 'Could not copy the link.') }
  }
  const reportAccount = async () => {
    setOpen(false)
    const details = window.prompt('Why are you reporting this account? (Optional)')
    if (details === null) return
    try {
      const { data } = await supabase.auth.getSession()
      if (!data.session?.access_token) throw new Error('Your session has ended. Sign in again.')
      await submitContentReport(data.session.access_token, {
        targetType: 'user', targetId: userId, reason: 'other', details: details.trim().slice(0, 1000),
      })
      toast('success', 'Account report submitted for review.')
    } catch (error) {
      toast('error', error instanceof Error ? error.message : 'Could not report this account.')
    }
  }

  const toggleBlock = async () => {
    setOpen(false)
    if (!blocked && !window.confirm(`Block @${username}? They won’t be able to see your profile or posts.`)) return
    const { error } = blocked
      ? await supabase.from('blocks').delete().eq('blocker_id', me).eq('blocked_id', userId)
      : await supabase.from('blocks').insert({ blocker_id: me, blocked_id: userId })
    if (error) return toast('error', 'Could not update the block.')
    setBlocked(!blocked)
    toast('success', blocked ? 'Unblocked.' : 'Blocked.')
    notifyChange()
  }

  return (
    <div className="profile-menu" ref={ref}>
      <button type="button" className="icon-button" aria-label="Profile options" aria-expanded={open} onClick={() => setOpen(!open)}><MoreHorizontal size={22} /></button>
      {open && (
        <div className="header-drop open">
          <button onClick={copy}><Link2 size={18} /> Copy profile link</button>
          {mine
            ? <button onClick={() => go('settings')}><Settings size={18} /> Settings</button>
            : <>
              <button onClick={() => void reportAccount()}><Flag size={18} /> Report account</button>
              <button className="danger" onClick={toggleBlock}><Ban size={18} /> {blocked ? 'Unblock' : 'Block'}</button>
            </>}
        </div>
      )}
    </div>
  )
}
