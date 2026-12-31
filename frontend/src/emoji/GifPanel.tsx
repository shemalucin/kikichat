import { useMemo, useState } from 'react'
import { GIF_CATEGORIES, searchGifs, type Gif } from './gifs'
export function GifPanel({onPick}:{onPick:(gif:Gif)=>void}) {
 const [query,setQuery]=useState(''),[category,setCategory]=useState('Trending')
 const [recent,setRecent]=useState<string[]>(()=>{try{const saved=JSON.parse(localStorage.getItem('kiki-gif-recent')||'[]');return Array.isArray(saved)?saved.filter(x=>typeof x==='string'):[]}catch{return []}})
 const gifs=useMemo(()=>searchGifs(query,category,recent),[query,category,recent])
 const pick=(gif:Gif)=>{onPick(gif);const next=[gif.url,...recent.filter(u=>u!==gif.url)].slice(0,24);setRecent(next);try{localStorage.setItem('kiki-gif-recent',JSON.stringify(next))}catch{/* optional local picker preference */}}
 return <><div className="ep-search"><input type="search" aria-label="Search GIFs" placeholder="Search GIFs: happy, cats, love…" value={query} onChange={e=>setQuery(e.target.value)}/></div><nav className="ep-gif-categories" aria-label="GIF categories">{GIF_CATEGORIES.map(c=><button type="button" key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c}</button>)}</nav><div className="ep-gif-list">{gifs.map(g=><button type="button" key={g.url} onClick={()=>pick(g)} aria-label={g.name}><img src={g.url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display='none'}}/><span>{g.name}</span></button>)}{!gifs.length&&<p>{category==='Recent'&&!query?'Your recently selected GIFs appear here.':'No matches. Try another category or shorter search.'}</p>}</div></>
}
