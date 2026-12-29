import { EmojiField } from '../emoji/EmojiField'
import { useState } from 'react'
import { useToast } from '../components/toast-context'
import { supabase } from '../lib/supabase'
import { notifyChange } from './data'
import { WallpaperStrip, wallpaperName, type WallpaperId } from './wallpaperLibrary'
import { AICaptionSuggest } from './AICaptionSuggest'
import { Check, ChevronDown, Palette, Send, X } from 'lucide-react'

export function Composer({ me }: { me: string }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [wallpaper, setWallpaper] = useState<WallpaperId>('black')
  const [wallpaperOpen, setWallpaperOpen] = useState(false)

  const publish = async () => {
    const caption = text.trim()
    if ((!caption && wallpaper === 'black') || busy) return
    setBusy(true)
    const { error } = await supabase.from('posts').insert({ user_id: me, caption, media_type: 'text', wallpaper_id: wallpaper })
    setBusy(false)
    // Keep the draft if publishing fails so it can be corrected and retried.
    if (error) return toast('error', error.code === '23514' ? 'Text posts need the latest database migration.' : 'Could not publish your post.')
    setText('')
    setWallpaper('black')
    setWallpaperOpen(false)
    toast('success', 'Posted.')
    notifyChange()
  }

  const canPublish = Boolean(text.trim()) || wallpaper !== 'black'

  return (
    <div className="composer-text">
      <div className="composer-editor-shell">
        <EmojiField>
          <textarea
            className={`field composer-input wallpaper-surface wp-${wallpaper}`}
            aria-label="Write a post"
            placeholder="What's on your mind?"
            rows={text.includes('\n') || text.length > 90 ? 4 : 3}
            maxLength={2000}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void publish() }}
          />
        </EmojiField>
        <div className="composer-editor-foot">
          <span><Check size={13}/> Your post will appear in the home feed</span>
          <small>{text.length.toLocaleString()}/2,000</small>
        </div>
      </div>

      <div className="composer-toolbar">
        <div className="composer-toolbar-left">
          <button
            type="button"
            className={`composer-background-button ${wallpaperOpen || wallpaper !== 'black' ? 'active' : ''}`}
            aria-expanded={wallpaperOpen}
            onClick={() => setWallpaperOpen((open) => !open)}
          >
            <Palette size={16}/>
            <span>{wallpaper === 'black' ? 'Background' : wallpaperName(wallpaper)}</span>
            <ChevronDown size={14} className={wallpaperOpen ? 'rotated' : ''}/>
          </button>
          <AICaptionSuggest draft={text} theme={wallpaper} onInsert={(value) => setText(value.slice(0, 2000))} />
        </div>
        <button
          type="button"
          className="primary-button composer-publish-button"
          disabled={!canPublish || busy}
          onClick={() => void publish()}
        >
          <Send size={15}/>
          {busy ? 'Posting…' : 'Post'}
        </button>
      </div>

      {wallpaperOpen && <section className="composer-wallpaper-panel" aria-label="Choose post background">
        <div className="composer-wallpaper-heading">
          <div><b>Choose a background</b><small>Give your text post a little personality.</small></div>
          <button type="button" aria-label="Close background picker" onClick={() => setWallpaperOpen(false)}><X size={16}/></button>
        </div>
        <WallpaperStrip selected={wallpaper} onSelect={setWallpaper}/>
      </section>}
    </div>
  )
}
