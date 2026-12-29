import { useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { ReelTile } from './ReelTile'
import { ReelViewer } from './ReelViewer'
import { useReels } from './reels'
import { Empty } from './ui'
import './spotlight.css'

const SORTS = ['all', 'trending', 'popular', 'latest'] as const
const SOURCES = [['all', 'All Sources'], ['upload', 'KikiChat uploads'], ['youtube', 'YouTube'], ['vimeo', 'Vimeo'], ['link', 'Video links']]
export function Spotlight({ me }: { me: string }) {
  const [sort, setSort] = useState<string>('all')
  const [source, setSource] = useState('all')
  const [open, setOpen] = useState('')
  const reels = useReels(sort, source)
  const { posts, state, more, load, end } = reels

  return (
    <div className="page spotlight-page">
      <div className="sp-head">
        <Sparkles size={34} />
        <div><h1>Spotlight</h1><p className="muted">Discover Reels from the KikiChat community</p></div>
        <nav>
          {SORTS.map((s) => <button key={s} aria-pressed={sort === s} onClick={() => setSort(s)}>{s[0].toUpperCase() + s.slice(1)}</button>)}
          <select aria-label="Source" value={source} onChange={(e) => setSource(e.target.value)}>{SOURCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </nav>
      </div>
      <div className="sp-grid">{posts.map((p) => <ReelTile key={p.id} post={p} open={setOpen} />)}</div>
      {open && <ReelViewer reels={reels} start={open} me={me} close={() => setOpen('')} showScrollGuide />}
      <div ref={end} className="load-more-trigger">
        {state === 'loading' && <Loader2 className="sp-spin" />}
        {state === 'error' && <button className="secondary-button" onClick={() => void load()}>Could not load Reels. Try again</button>}
      </div>
      {state === 'ready' && !posts.length && !more && <Empty title="No Reels yet" text="Videos you and others post will appear here." />}
    </div>
  )
}

