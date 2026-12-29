import { useState } from 'react'
import { isVideo, type Post } from './data'
import { Empty, PersonRow, PostGrid } from './ui'
import { SearchBox } from './SearchBox'
import { useSearch } from './searchHooks'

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
