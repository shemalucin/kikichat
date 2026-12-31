import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Smile, Type } from 'lucide-react'
import './emoji.css'
import { allowsRichInput, formatSelection, gifToken, STYLES } from './rich-text'
import { RichText } from './RichText'

const EmojiPanel = lazy(() => import('./EmojiPanel'))

type Field = HTMLInputElement | HTMLTextAreaElement

/** Changes a field's value the way typing would, so React's onChange runs as usual. */
function write(el: Field, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/** Puts an emoji button inside the single input or textarea it wraps.
 *  `grow` is for fields that share a row with other controls. */
export function EmojiField({ children, grow, onOpenChange }: { children: ReactNode; grow?: boolean; onOpenChange?: (open: boolean) => void }) {
  const wrap = useRef<HTMLSpanElement>(null)
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState('')
  const [note, setNote] = useState('')
  const [formatting,setFormatting]=useState(false)
  const [value,setValue]=useState('')
  const [eligible,setEligible]=useState(false)
  useEffect(()=>{const el=field(); if(!el)return; setEligible(allowsRichInput(el.type,el.getAttribute('aria-label')||'',el.placeholder));setValue(el.value); const update=()=>setValue(el.value);el.addEventListener('input',update);return()=>el.removeEventListener('input',update)},[children])
  const caret = useRef<[number, number]>([0, 0])
  const touched = useRef(false)
  const field = () => wrap.current?.querySelector<Field>('input, textarea')

  const changed = useRef(onOpenChange)
  changed.current = onOpenChange
  useEffect(() => {
    if (!open) return
    changed.current?.(true)
    return () => changed.current?.(false)
  }, [open])

  const toggle = () => {
    const el = field()
    if (!el) return
    if (open) return close(true)
    const used = touched.current || document.activeElement === el
    caret.current = used ? [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length] : [el.value.length, el.value.length]
    setPreview(el.value); setNote('')
    if (window.matchMedia('(pointer: coarse)').matches) el.blur() // put the keyboard away
    setOpen(true)
  }
  const close = (refocus: boolean) => {
    setOpen(false)
    const el = field()
    if (refocus && el && !window.matchMedia('(pointer: coarse)').matches) { el.focus(); el.setSelectionRange(...caret.current) }
  }
  const insert = (char: string) => {
    const el = field()
    if (!el || el.disabled || el.readOnly) return
    // Text may have changed underneath (a message was sent, say), so keep the cursor inside it.
    const start = Math.min(caret.current[0], el.value.length), end = Math.min(caret.current[1], el.value.length)
    const value = el.value.slice(0, start) + char + el.value.slice(end)
    if (el.maxLength > -1 && value.length > el.maxLength) return setNote('Character limit reached.')
    write(el, value)
    caret.current = [start + char.length, start + char.length]
    if (document.activeElement === el) el.setSelectionRange(...caret.current)
    setPreview(value); setValue(value); setNote('')
  }

  const apply=(style:typeof STYLES[number])=>{const el=field();if(!el||el.disabled||el.readOnly)return;const next=formatSelection(el.value,el.selectionStart??el.value.length,el.selectionEnd??el.value.length,style);if(el.maxLength>-1&&next.value.length>el.maxLength)return setNote('Character limit reached.');write(el,next.value);setValue(next.value);el.focus();el.setSelectionRange(next.start,next.end)}
  return <span ref={wrap} className={`ep-field ${grow ? 'grow' : ''}`} onFocus={() => { touched.current = true }}>
    {children}
    {eligible && <button ref={setButton} type="button" className="ep-trigger" aria-label="Add GIF or emoji" title="Add GIF or emoji" aria-haspopup="dialog" aria-expanded={open}
      // The field keeps focus and its cursor position.
      onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.stopPropagation(); toggle() }}><Smile size={19} /></button>}
    {eligible&&<button type="button" className="ep-format-toggle" aria-label="Text formatting" aria-expanded={formatting} onMouseDown={e=>e.preventDefault()} onClick={()=>setFormatting(!formatting)}><Type size={17}/></button>}
    {eligible&&formatting&&<span className="ep-format-bar" role="toolbar" aria-label="Six text styles">{STYLES.map((style,i)=><button type="button" key={style.name} aria-label={style.name} title={style.name} onMouseDown={e=>e.preventDefault()} onClick={()=>apply(style)}>{[<b>B</b>,<i>I</i>,<u>U</u>,<s>S</s>,<code>&lt;/&gt;</code>,'❯'][i]}</button>)}</span>}
    {eligible&&/!\[GIF\]\(/.test(value)&&<span className="ep-attachment-preview" aria-label="GIF preview"><RichText text={value}/></span>}
    {note&&<span className="ep-field-note" role="status">{note}</span>}
    {open && button && <Suspense fallback={null}><EmojiPanel anchor={button} preview={preview} note={note} inline onPick={insert} onGif={url=>{insert(gifToken(url));close(false)}} onClose={close} /></Suspense>}
  </span>
}
