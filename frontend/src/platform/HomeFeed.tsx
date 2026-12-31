import { Composer } from './Composer'
import { StoriesBar } from './stories/Stories'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Clapperboard, Image as ImageIcon, Link2, Sparkles, Video, Globe2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { asPosts, avatarOf, onChange, POST_FIELDS, searchPeople, type Post, type Profile } from './data'
import { PostCard } from './PostCard'
import { ReelTile } from './ReelTile'
import { ReelViewer } from './ReelViewer'
import { useReels } from './reels'
import { go, href } from './route'
import { TrendingPanel } from './Trending'
import { Empty, PersonRow, Thumb } from './ui'

const PAGE = 20

export function HomeFeed({ me, profile }: { me: string; profile: Profile | null }) {
  const [posts, setPosts] = useState<Post[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [limit, setLimit] = useState(PAGE)
  const reelGridRef = useRef<HTMLDivElement>(null)

  const scrollReels = (direction: 'left' | 'right') => {
    if (reelGridRef.current) {
      const scrollAmount = 400
      reelGridRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth'
      })
    }
  }

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('posts').select(POST_FIELDS).order('created_at', { ascending: false }).limit(limit)
    if (!error) setPosts(asPosts(data))
    setState(error ? 'failed' : 'ready')
  }, [limit])

  useEffect(() => {
    let timer = 0
    const soon = () => { window.clearTimeout(timer); timer = window.setTimeout(load, 300) }
    load()
    const channel = supabase.channel(`feed-${crypto.randomUUID()}`)
    for (const table of ['posts', 'likes', 'comments', 'replies']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, soon)
    }
    channel.subscribe()
    const stop = onChange(soon)
    return () => { stop(); window.clearTimeout(timer); supabase.removeChannel(channel) }
  }, [load])

  const [open, setOpen] = useState('')
  const reels = useReels('all', 'all')
  // Fetch the next page shortly before the reader reaches the end.
  const more = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!more.current || posts.length < limit) return
    const watcher = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setLimit(limit + PAGE) }, { rootMargin: '900px' })
    watcher.observe(more.current)
    return () => watcher.disconnect()
  }, [posts.length, limit])

  return (
    <div className="feed-layout">
      <section className="feed-column">
        <StoriesBar me={me} />
        <section className="composer-prompt feed-composer" aria-label="Create a post">
          <header className="feed-composer-heading">
            <div className="feed-composer-profile">
              <img src={avatarOf(profile)} alt="" />
              <div><strong>Create a post</strong><small>Share a moment with your community</small></div>
            </div>
            <span className="feed-composer-audience"><Globe2 size={13}/> Feed</span>
          </header>
          <Composer me={me} />
          <div className="feed-composer-actions">
            <span className="feed-composer-actions-label">ADD TO YOUR POST</span>
            <div className="feed-composer-action-list">
              <button type="button" onClick={() => go('create', 'story')}><Sparkles size={17} /> <span>Story</span></button>
              <button type="button" onClick={() => go('create', 'video')}><Video size={17} /> <span>Video</span></button>
              <button type="button" onClick={() => go('create', 'image')}><ImageIcon size={17} /> <span>Photo</span></button>
              <button type="button" onClick={() => go('create', 'link')}><Link2 size={17} /> <span>Link</span></button>
            </div>
          </div>
        </section>

        {/* Reels strip */}
        {reels.posts.length > 0 && (
          <section className="rx-strip" aria-labelledby="home-reels-title">
            <div className="rx-strip-head">
              <h2 id="home-reels-title"><Clapperboard size={17} aria-hidden="true" /> Reels</h2>
              <small>Short videos from the community</small>
              <button type="button" onClick={() => go('spotlight')}>Watch all</button>
            </div>
            <div className="rx-strip-row">
              <button type="button" className="rx-strip-nav left" onClick={() => scrollReels('left')} aria-label="Scroll Reels left"><ChevronLeft size={20} /></button>
              <div className="rx-strip-track" ref={reelGridRef}>{reels.posts.map((post) => <ReelTile key={post.id} post={post} open={setOpen} />)}</div>
              <button type="button" className="rx-strip-nav right" onClick={() => scrollReels('right')} aria-label="Scroll Reels right"><ChevronRight size={20} /></button>
            </div>
          </section>
        )}

        {/* All posts, videos included */}
        {state === 'loading' ? <div className="post-skeleton" />
          : state === 'failed' && !posts.length ? <Empty title="Could not load posts" text="Check your connection, then refresh the page." />
          : !posts.length ? <Empty title="No posts yet" text="Be the first person to share something." />
          : posts.map((post) => <PostCard key={post.id} post={post} me={me} />)}
        <div ref={more} />
        {state === 'ready' && posts.length >= limit && <p className="muted" style={{ textAlign: 'center' }}>Loading more posts…</p>}
        {open && <ReelViewer reels={reels} start={open} me={me} close={() => setOpen('')} />}
      </section>
      <aside className="right-rail">
        <TrendingPanel />
        <Suggested me={me} />
        <SavedPreview me={me} />
      </aside>
    </div>
  )
}

function Suggested({ me }: { me: string }) {
  const [people, setPeople] = useState<Profile[]>([])
  const [all, setAll] = useState(false)
  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const [{ data: followed, error }, found] = await Promise.all([
          supabase.from('follows').select('following_id').eq('follower_id', me),
          searchPeople('', all ? 60 : 20),
        ])
        if (error) throw error
        if (!live) return
        const alreadyFollowing = new Set((followed ?? []).map((row) => row.following_id))
        setPeople(found.filter((person) => person.id !== me && !alreadyFollowing.has(person.id)).slice(0, all ? 30 : 5))
      } catch { if (live) setPeople([]) }
    })()
    return () => { live = false }
  }, [me, all])
  return (
    <section className="rail-card">
      <div className="rail-title"><strong>Suggested Users</strong><button onClick={() => setAll(!all)}>{all ? 'Show less' : 'See all'}</button></div>
      {people.map((person) => <PersonRow key={person.id} me={me} person={person} />)}
      {!people.length && <p className="muted">New members will appear here.</p>}
    </section>
  )
}

function SavedPreview({ me }: { me: string }) {
  const [saved, setSaved] = useState<Post[]>([])
  useEffect(() => {
    const load = () => supabase.from('saved_posts').select(`posts(${POST_FIELDS})`).eq('user_id', me)
      .order('created_at', { ascending: false }).limit(4)
      .then(({ data }) => setSaved(((data ?? []) as unknown as { posts: Post | null }[]).flatMap((row) => row.posts ?? [])))
    load()
    return onChange(load)
  }, [me])
  return (
    <section className="rail-card">
      <div className="rail-title"><strong>Saved Posts</strong><button onClick={() => go('profile', 'Saved')}>See all</button></div>
      <div className="saved-grid">{saved.map((post) => <a key={post.id} href={href('p', post.id)} aria-label={post.caption || 'Saved post'}><Thumb post={post} /></a>)}</div>
      {!saved.length && <p className="muted">Posts you save will appear here.</p>}
    </section>
  )
}
