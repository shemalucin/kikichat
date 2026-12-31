import { useEffect, useState } from 'react'
import { searchPeople, searchPosts, searchWords, type Post, type Profile } from './data'

type Results = { query: string; people: Profile[]; posts: Post[]; failed: boolean }

/** Searches after typing stops and ignores late answers to older queries. */
export function useSearch(query: string, peopleLimit: number, postLimit: number) {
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
