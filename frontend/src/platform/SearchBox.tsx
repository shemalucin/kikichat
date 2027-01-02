import { EmojiField } from '../emoji/EmojiField'
import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Search as SearchIcon, X } from 'lucide-react'
import { avatarOf, nameOf } from './data'
import { go, href } from './route'
import { Thumb } from './ui'
import { useSearch } from './searchHooks'
import { VerifiedName } from './VerifiedBadge'

export function SearchBox({ initial = '', autoFocus }: { initial?: string; autoFocus?: boolean }) {
  const [text, setText] = useState(initial)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const { people, posts, wanted, loading, failed } = useSearch(text, 5, 5)
  const listId = useId()
  useEffect(() => { setText(initial); setOpen(false) }, [initial])

  const options = loading || !wanted ? [] : [
    ...people.map((person) => ({
      key: person.id, userId: person.id as string | undefined, to: href('u', person.username), group: 'People',
      image: <img src={avatarOf(person)} alt="" />, title: nameOf(person), detail: `@${person.username}`,
    })),
    ...posts.slice(0, 5).map((post) => ({
      key: post.id, userId: undefined, to: href('p', post.id), group: 'Videos and posts',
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
                <button type="button" role="option" id={`${listId}-${index}`} aria-selected={index === active} onClick={() => choose(option.to)}>
                  {option.image}<span><strong><VerifiedName userId={option.userId}>{option.title}</VerifiedName></strong><small>{option.detail}</small></span>
                </button>
              </div>
            ))}
          {!loading && !failed && <button type="submit" className="see-all">See all results</button>}
        </div>
      )}
    </form>
  )
}
