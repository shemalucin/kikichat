import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { asPosts, isVideo, onChange, POST_FIELDS, type Post } from './data'

const SIZE = 24

async function fetchReels(sort: string, source: string, offset: number) {
  const ranked = await supabase.rpc('spotlight_reels', { p_sort: sort, p_source: source, p_limit: SIZE, p_offset: offset })
  if (ranked.error) {
    if (ranked.error.code !== 'PGRST202') throw ranked.error
    // Migration not run yet: newest first, without view counts.
    const plain = await supabase.from('posts').select(POST_FIELDS).in('media_type', ['video', 'link'])
      .order('created_at', { ascending: false }).range(offset, offset + SIZE - 1)
    if (plain.error) throw plain.error
    return { posts: asPosts(plain.data).filter(isVideo), got: plain.data.length }
  }
  const rows = ranked.data as { post_id: string; views: number }[]
  if (!rows.length) return { posts: [], got: 0 }
  const full = await supabase.from('posts').select(POST_FIELDS).in('id', rows.map((r) => r.post_id))
  if (full.error) throw full.error
  const byId = new Map(asPosts(full.data).map((p) => [p.id, p]))
  const posts = rows.flatMap((r) => { const p = byId.get(r.post_id); return p && isVideo(p) ? [{ ...p, views: r.views }] : [] })
  return { posts, got: rows.length }
}

/** One Reels source for Home and Spotlight. */
export function useReels(sort: string, source: string) {
  const [posts, setPosts] = useState<Post[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [more, setMore] = useState(true)
  const offset = useRef(0)
  const run = useRef(0)
  const busy = useRef(false)
  const end = useRef<HTMLDivElement>(null)

  const load = useCallback(async (reset = false) => {
    if (busy.current && !reset) return
    if (reset) { run.current++; offset.current = 0; setPosts([]); setMore(true) }
    const id = run.current
    busy.current = true
    setState('loading')
    try {
      const page = await fetchReels(sort, source, offset.current)
      if (id !== run.current) return
      offset.current += page.got
      setPosts((old) => [...old, ...page.posts.filter((p) => !old.some((o) => o.id === p.id))])
      setMore(page.got === SIZE)
      setState('ready')
    } catch {
      if (id === run.current) setState('error')
    }
    if (id === run.current) busy.current = false
  }, [sort, source])

  useEffect(() => { void load(true) }, [load])

  useEffect(() => {
    if (!end.current || !more || state !== 'ready') return
    const watcher = new IntersectionObserver(([e]) => { if (e.isIntersecting) void load() }, { rootMargin: '600px' })
    watcher.observe(end.current)
    return () => watcher.disconnect()
  }, [load, more, state, posts.length])

  // New uploads go on top; likes and comments refresh in place so playback is not interrupted.
  useEffect(() => {
    const refresh = async () => {
      const first = await fetchReels(sort, source, 0).catch(() => null)
      if (!first) return
      setPosts((old) => {
        const fresh = first.posts.filter((p) => !old.some((o) => o.id === p.id) && (sort === 'latest' || sort === 'all'))
        return [...fresh, ...old.map((o) => first.posts.find((p) => p.id === o.id) ?? o)]
      })
    }
    const channel = supabase.channel('spotlight-updates')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts' }, () => void refresh()).subscribe()
    const timer = window.setInterval(() => void refresh(), 30000)
    const off = onChange(() => void refresh())
    return () => { void supabase.removeChannel(channel); window.clearInterval(timer); off() }
  }, [sort, source])

  const update = useCallback((id: string, change: (p: Post) => Post) => setPosts((old) => old.map((p) => p.id === id ? change(p) : p)), [])
  return { posts, state, more, load, end, update }
}
