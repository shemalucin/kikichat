import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Smile } from 'lucide-react'
import './emoji.css'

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
    setPreview(value); setNote('')
  }

  return <span ref={wrap} className={`ep-field ${grow ? 'grow' : ''}`} onFocus={() => { touched.current = true }}>
    {children}
    <button ref={setButton} type="button" className="ep-trigger" aria-label="Add emoji" title="Add emoji" aria-haspopup="dialog" aria-expanded={open}
      // The field keeps focus and its cursor position.
      onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.stopPropagation(); toggle() }}><Smile size={19} /></button>
    {open && button && <Suspense fallback={null}><EmojiPanel anchor={button} preview={preview} note={note} onPick={insert} onClose={close} /></Suspense>}
  </span>
}
