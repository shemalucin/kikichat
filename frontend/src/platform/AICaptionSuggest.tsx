import { useState } from 'react'
import { Sparkles, RefreshCw, Plus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { API_URL } from '../config'

type Option = { tone: string; caption: string; hashtags: string[] }
export function AICaptionSuggest({ draft, theme, mediaContext = 'none', onInsert }: {
 draft: string; theme?: string; mediaContext?: 'none' | 'photo' | 'video' | 'voice'; onInsert: (value: string) => void
}) {
 const [options, setOptions] = useState<Option[]>([])
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState('')
 const generate = async () => {
  if (busy) return
  setBusy(true); setError('')
  try {
   const { data } = await supabase.auth.getSession()
   const token = data.session?.access_token
   if (!token) throw new Error('Sign in again to use AI suggestions.')
   const response = await fetch(`${API_URL}/api/ai/caption-suggest`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ draft: draft.slice(0, 2000), theme: (theme || '').slice(0, 80), mediaContext })
   })
   const payload = await response.json().catch(() => null)
   if (!response.ok) throw new Error(payload?.message || 'AI suggestions are unavailable right now.')
   if (!Array.isArray(payload?.options) || payload.options.length < 3) throw new Error('Could not prepare caption ideas. Please try again.')
   setOptions(payload.options)
  } catch (e) { setError(e instanceof Error ? e.message : 'Could not generate suggestions.') }
  finally { setBusy(false) }
 }
 return <div className="ai-caption">
  <button type="button" className="ai-caption-trigger" onClick={() => void generate()} disabled={busy}>
   {busy ? <RefreshCw size={15} className="ai-caption-spin" /> : <Sparkles size={15} />}
   {busy ? 'Creating ideas…' : options.length ? 'Regenerate' : 'AI Suggest'}
  </button>
  {busy && <div className="ai-caption-skeleton" aria-label="Generating caption suggestions"><i/><i/><i/></div>}
  {error && <p className="ai-caption-error" role="status">{error}</p>}
  {options.length > 0 && <div className="ai-caption-options">
   {options.map((option, index) => <article key={`${option.tone}-${index}`}>
    <div><b>{option.tone}</b><button type="button" onClick={() => onInsert([option.caption, option.hashtags.join(' ')].filter(Boolean).join('\n\n'))}><Plus size={14}/> Insert</button></div>
    <p>{option.caption}</p><small>{option.hashtags.join(' ')}</small>
   </article>)}
  </div>}
 </div>
}
