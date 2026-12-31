import { useEffect, useState } from 'react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { onChange } from './data'
import { go } from './route'

/** Appears once you follow someone. */
export function MessageButton({ me, userId }: { me: string; userId: string }) {
  const toast = useToast()
  const [state, setState] = useState({ id: '', following: false, mutual: false })
  useEffect(() => {
    let live = true
    const check = async () => {
      const { data } = await supabase.from('follows').select('follower_id')
        .in('follower_id', [me, userId]).in('following_id', [me, userId])
      const following = Boolean(data?.some((row) => row.follower_id === me))
      const allowed = await supabase.rpc('can_message', { a: me, b: userId })
      if (live) setState({ id: userId, following, mutual: allowed.error ? following && Boolean(data?.some((row) => row.follower_id === userId)) : allowed.data === true })
    }
    check()
    const stop = onChange(check)
    return () => { live = false; stop() }
  }, [me, userId])

  if (userId === me || state.id !== userId || !state.following) return null
  return (
    <button type="button" className={`message-button ${state.mutual ? '' : 'waiting'}`}
      onClick={() => state.mutual ? go('chat', userId) : toast('error', 'Their privacy settings don’t allow messages from you yet.')}>
      {state.mutual ? 'Message' : 'Message · unavailable'}
    </button>
  )
}
