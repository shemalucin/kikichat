import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Redo2, Undo2, X } from 'lucide-react'
import './studio.css'

export function download(file: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file); a.download = name; a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'kikichat'
export const megabytes = (n: number) => `${(n / 1048576).toFixed(1)} MB`

/** Undo/redo. Changes sharing a `key` in quick succession (a slider drag) become one step. */
export function useHistory<T>(initial: () => T) {
  const [h, setH] = useState(() => ({ past: [] as T[], now: initial(), future: [] as T[] }))
  const last = useRef({ key: '', at: 0 })
  const set = useCallback((change: (now: T) => T, key = '') => {
    const at = Date.now(), merge = Boolean(key) && key === last.current.key && at - last.current.at < 800
    last.current = { key, at }
    setH((s) => {
      const now = change(s.now)
      if (now === s.now) return s
      return { past: merge ? s.past : [...s.past.slice(-60), s.now], now, future: [] }
    })
  }, [])
  const undo = useCallback(() => { last.current.key = ''; setH((s) => s.past.length ? { past: s.past.slice(0, -1), now: s.past.at(-1)!, future: [s.now, ...s.future] } : s) }, [])
  const redo = useCallback(() => { last.current.key = ''; setH((s) => s.future.length ? { past: [...s.past, s.now], now: s.future[0], future: s.future.slice(1) } : s) }, [])
  /** Replaces everything without leaving an undo step, for when a project first loads. */
  const reset = useCallback((now: T) => setH({ past: [], now, future: [] }), [])
  return { value: h.now, set, reset, undo, redo, canUndo: h.past.length > 0, canRedo: h.future.length > 0 }
}

export type Tool = { id: string; label: string; icon: ReactNode }
export function Shell({ title, tools, tool, setTool, history, actions, panel, view, timeline, onClose, dirty, busy }: {
  title: string; tools: Tool[]; tool: string; setTool: (id: string) => void
  history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean }
  actions: ReactNode; panel: ReactNode; view: ReactNode; timeline?: ReactNode
  onClose: () => void; dirty: boolean; busy?: boolean
}) {
  const [asking, setAsking] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = document.body.style.overflow, focused = document.activeElement as HTMLElement | null
    document.body.style.overflow = 'hidden'; root.current?.focus()
    return () => { document.body.style.overflow = before; focused?.focus?.() }
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || busy || (e.target as HTMLElement).matches('input[type=text], textarea')) return
      const k = e.key.toLowerCase()
      if (k === 'z' || k === 'y') { e.preventDefault(); if (k === 'y' || e.shiftKey) history.redo(); else history.undo() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [history, busy])
  return createPortal(
    <div className={`st ${timeline ? 'has-time' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={root}>
      <header className="ed-top">
        <button className="ed-icon" aria-label="Close editor" disabled={busy} onClick={() => dirty ? setAsking(true) : onClose()}><X size={20} /></button>
        <h2>{title}</h2>
        <button className="ed-icon" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!history.canUndo || busy} onClick={history.undo}><Undo2 size={18} /></button>
        <button className="ed-icon" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!history.canRedo || busy} onClick={history.redo}><Redo2 size={18} /></button>
        <div className="ed-actions">{actions}</div>
      </header>
      <nav className="ed-rail" aria-label="Editing tools">
        {tools.map((t) => <button key={t.id} aria-pressed={tool === t.id} onClick={() => setTool(t.id)}>{t.icon}<span>{t.label}</span></button>)}
      </nav>
      <aside className="ed-panel"><h3>{tools.find((t) => t.id === tool)?.label}</h3><fieldset disabled={busy}>{panel}</fieldset></aside>
      <main className="ed-view">{view}</main>
      {timeline && <section className="ed-time">{timeline}</section>}
      {asking && <Dialog title="Discard your edits?" close={() => setAsking(false)}>
        <p>Your changes in this editor will be lost.</p>
        <div className="ed-row end"><button onClick={() => setAsking(false)}>Keep editing</button><button className="ed-danger" onClick={onClose}>Discard</button></div>
      </Dialog>}
    </div>, document.body)
}

export function Dialog({ title, close, children }: { title: string; close?: () => void; children: ReactNode }) {
  return <div className="ed-shade"><div className="ed-dialog" role="dialog" aria-label={title}>
    <header><h3>{title}</h3>{close && <button className="ed-icon" aria-label="Close" onClick={close}><X size={18} /></button>}</header>
    {children}
  </div></div>
}

export function Slider({ label, value, set, min = -100, max = 100, step = 1, reset = 0, unit = '' }: {
  label: string; value: number; set: (n: number) => void; min?: number; max?: number; step?: number; reset?: number; unit?: string
}) {
  return <div className="ed-slider">
    <span>{label}</span>
    <button type="button" title="Reset" aria-label={`Reset ${label}`} onClick={() => set(reset)}>{Math.round(value * 100) / 100}{unit}</button>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} />
  </div>
}
export function Chips<T extends string | number>({ label, options, value, set }: { label?: string; options: (T | [T, ReactNode])[]; value: T; set: (v: T) => void }) {
  return <div className="ed-group">{label && <h4>{label}</h4>}<div className="ed-chips">
    {options.map((o) => { const [v, text] = (Array.isArray(o) ? o : [o, o]) as [T, ReactNode]; return <button type="button" key={v} aria-pressed={value === v} onClick={() => set(v)}>{text}</button> })}
  </div></div>
}
/** A titled card that keeps related controls together. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return <div className="ed-group"><h4>{title}</h4>{children}</div>
}
export function FileButton({ accept, multiple, onFiles, children }: { accept: string; multiple?: boolean; onFiles: (files: File[]) => void; children: ReactNode }) {
  return <label className="ed-file">{children}<input type="file" accept={accept} multiple={multiple} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f) }} /></label>
}
