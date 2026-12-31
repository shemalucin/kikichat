import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { ReelTile } from './ReelTile'
import { ReelViewer } from './ReelViewer'
import { useReels } from './reels'
import { Empty } from './ui'
import './spotlight.css'

export function Spotlight({ me }: { me: string }) {
  const [open, setOpen] = useState('')
  const reels = useReels('all', 'all')
  const { posts, state, more, load, end } = reels

  return (
    <div className="page spotlight-page">
      <div className="sp-grid" aria-label="Spotlight videos">
        {posts.map((post) => <ReelTile key={post.id} post={post} open={setOpen} />)}
      </div>
      {open && <ReelViewer reels={reels} start={open} me={me} close={() => setOpen('')} showScrollGuide />}
      <div ref={end} className="load-more-trigger">
        {state === 'loading' && <Loader2 className="sp-spin" />}
        {state === 'error' && <button className="secondary-button" onClick={() => void load()}>Could not load videos. Try again</button>}
      </div>
      {state === 'ready' && !posts.length && !more && <Empty title="No videos yet" text="Videos shared by the KikiChat community will appear here." />}
    </div>
  )
}
