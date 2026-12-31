import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { API_URL } from '../config'
import { supabase } from '../lib/supabase'
import './ai-assist.css'

const LANGUAGES = ['English', 'French', 'Kinyarwanda', 'Swahili', 'Spanish', 'Portuguese', 'Arabic', 'Chinese', 'Hindi', 'German']
type Props = { value: string; onChange: (value: string) => void; context: 'post' | 'caption' | 'bio' | 'group'; limit: number }

export function AiAssist({ value, onChange, context, limit }: Props) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ source: string; text: string } | null>(null)

  const run = async (action: 'ideas' | 'rewrite' | 'translate', language?: string) => {
    setBusy(true); setError(''); setResult(null)
    try {
      const { data } = await supabase.auth.getSession()
      const response = await fetch(`${API_URL}/api/ai/write`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
        body: JSON.stringify({ action, language, context, limit, text: value.trim() }),
      })
      const body = await response.json().catch(() => ({})) as { text?: string; message?: string }
      if (!response.ok || !body.text) throw new Error(body.message || 'Writing help is unavailable. Please try again.')
      setResult({ source: value, text: body.text })
    } catch (caught) {
      setError(caught instanceof TypeError ? 'Could not connect. Check your connection and try again.' : (caught as Error).message)
    } finally { setBusy(false) }
  }
  const off = busy || !value.trim()

  return (
    <div className="ai-assist">
      <button type="button" className="ai-toggle" aria-expanded={open} onClick={() => setOpen(!open)}><Sparkles size={14} /> AI assist</button>
      {open && <div className="ai-row">
        {context === 'post' && <button type="button" disabled={off} onClick={() => void run('ideas')}>Draft from idea</button>}
        <button type="button" disabled={off} onClick={() => void run('rewrite')}>Rewrite</button>
        <select aria-label="Translate to" disabled={off} value="" onChange={(event) => void run('translate', event.target.value)}>
          <option value="" disabled>Translate to…</option>
          {LANGUAGES.map((language) => <option key={language}>{language}</option>)}
        </select>
      </div>}
      {open && !value.trim() && <small>Type a few words first.</small>}
      <div aria-live="polite">
        {busy && <small>Writing…</small>}
        {error && <small className="ai-error">{error}</small>}
        {result && <div className="ai-result">
          <p>{result.text}</p>
          {result.source !== value && <small>Your text changed after this suggestion was made.</small>}
          <div className="ai-row">
            <button type="button" onClick={() => { onChange(result.text); setResult(null) }}>Use this</button>
            <button type="button" onClick={() => setResult(null)}>Discard</button>
          </div>
        </div>}
      </div>
    </div>
  )
}
