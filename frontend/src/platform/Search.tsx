import { EmojiField } from '../emoji/EmojiField'
import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Search as SearchIcon, X } from 'lucide-react'
import { avatarOf, isVideo, nameOf, searchPeople, searchPosts, searchWords, type Post, type Profile } from './data'
import { go, href } from './route'
import { Empty, PersonRow, PostGrid, Thumb } from './ui'

type Results = { query: string; people: Profile[]; posts: Post[]; failed: boolean }

/** Searches a moment after typing stops. Late answers to older text are ignored. */
function useSearch(query: string, peopleLimit: number, postLimit: number) {
  const [results, setResults] = useState<Results>({ query: '', people: [], posts: [], failed: false })
  const wanted = searchWords(query).join(' ')
  useEffect(() => {
    if (!wanted) return
    let live = true
    const timer = window.setTimeout(async () => {
      try {
        const people = await searchPeople(wanted, peopleLimit)
        const posts = await searchPosts(wanted, people, postLimit)
        if (live) setResults({ query: wanted, people, posts, failed: false })
      } catch {
        if (live) setResults({ query: wanted, people: [], posts: [], failed: true })
      }
    }, 250)
    return () => { live = false; window.clearTimeout(timer) }
  }, [wanted, peopleLimit, postLimit])
  return { ...results, wanted, loading: Boolean(wanted) && results.query !== wanted }
}

export function SearchBox({ initial = '', autoFocus }: { initial?: string; autoFocus?: boolean }) {
  const [text, setText] = useState(initial)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const { people, posts, wanted, loading, failed } = useSearch(text, 5, 5)
  const listId = useId()
  useEffect(() => { setText(initial); setOpen(false) }, [initial])

  const options = loading || !wanted ? [] : [
    ...people.map((person) => ({
      key: person.id, to: href('u', person.username), group: 'People',
      image: <img src={avatarOf(person)} alt="" />, title: nameOf(person), detail: `@${person.username}`,
    })),
    ...posts.slice(0, 5).map((post) => ({
      key: post.id, to: href('p', post.id), group: 'Videos and posts',
      image: <Thumb post={post} />, title: post.caption || `Post by ${nameOf(post.profiles)}`, detail: `@${post.profiles?.username}`,
    })),
  ]

  const choose = (to: string) => {
    setOpen(false)
    ;(document.activeElement as HTMLElement | null)?.blur()
    window.location.hash = to
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (options[active]) return choose(options[active].to)
    if (!wanted) return
    setOpen(false)
    go('search', wanted)
  }
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return setOpen(false)
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    setOpen(true)
    const step = event.key === 'ArrowDown' ? 1 : -1
    // -1 means "nothing highlighted", so Enter shows all results.
    setActive((index) => ((index + 1 + step + options.length + 1) % (options.length + 1)) - 1)
  }

  return (
    <form className="search" role="search" onSubmit={submit}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
      <div className="search-box-wrapper">
        <div className="search-box">
          <SearchIcon size={18} />
          <EmojiField grow><input
            role="combobox" aria-label="Search people, videos and posts" aria-expanded={open && Boolean(wanted)} aria-controls={listId}
            aria-activedescendant={options[active] ? `${listId}-${active}` : undefined}
            value={text} autoFocus={autoFocus} autoComplete="off" maxLength={100} placeholder="Search people, videos and posts"
            onChange={(event) => { setText(event.target.value); setOpen(true); setActive(-1) }}
            onFocus={() => setOpen(true)} onKeyDown={keys}
          /></EmojiField>
          {text && <button type="button" aria-label="Clear search" onClick={() => { setText(''); setOpen(false) }}><X size={15} /></button>}
        </div>
      </div>
      {open && wanted && (
        <div className="suggestions" id={listId} role="listbox">
          {loading ? <p className="muted">Searching…</p>
            : failed ? <p className="muted">Search failed. Check your connection and keep typing to retry.</p>
            : options.length === 0 ? <p className="muted">No people or posts match “{wanted}”.</p>
            : options.map((option, index) => (
              <div key={option.key}>
                {option.group !== options[index - 1]?.group && <h4>{option.group}</h4>}
                <button type="button" role="option" id={`${listId}-${index}`} aria-selected={index === active}
                  onClick={() => choose(option.to)}>
                  {option.image}<span><strong>{option.title}</strong><small>{option.detail}</small></span>
                </button>
              </div>
            ))}
          {!loading && !failed && <button type="submit" className="see-all">See all results</button>}
        </div>
      )}
    </form>
  )
}

const TABS = ['All', 'People', 'Videos', 'Posts'] as const

export function SearchPage({ query, me }: { query: string; me: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('All')
  const [limit, setLimit] = useState(48)
  const { people, posts, wanted, loading, failed } = useSearch(query, 30, limit)
  const videos = posts.filter(isVideo)
  const others = posts.filter((post) => !isVideo(post))
  const showPeople = (tab === 'All' || tab === 'People') && people.length > 0
  const showVideos = (tab === 'All' || tab === 'Videos') && videos.length > 0
  const showPosts = (tab === 'All' || tab === 'Posts') && others.length > 0

  return (
    <div className="page">
      <div className="page-search"><SearchBox initial={query} autoFocus={!query} /></div>
      {wanted && (
        <>
          <h1>Results for “{wanted}”</h1>
          <nav className="tabs">{TABS.map((name) => <button key={name} className={tab === name ? 'active' : ''} onClick={() => setTab(name)}>{name}</button>)}</nav>
        </>
      )}
      {!wanted ? <Empty title="Find people, videos and posts" text="Type a name, a username or a word from a caption." />
        : loading ? <p className="muted">Searching…</p>
        : failed ? <Empty title="Search failed" text="Check your connection and search again." />
        : !showPeople && !showVideos && !showPosts ? <Empty title={`No ${tab === 'All' ? 'results' : tab.toLowerCase()} found`} text="Check the spelling or try a shorter word." />
        : (
          <>
            {showPeople && <section><h2>People</h2><div className="people-list">{people.map((person) => <PersonRow key={person.id} me={me} person={person} />)}</div></section>}
            {showVideos && <section><h2>Videos</h2><PostGrid posts={videos} /></section>}
            {showPosts && <section><h2>Posts</h2><PostGrid posts={others} /></section>}
            {tab !== 'People' && posts.length >= limit && <button className="load-more" onClick={() => setLimit(limit + 48)}>Show more results</button>}
          </>
        )}
    </div>
  )
}
