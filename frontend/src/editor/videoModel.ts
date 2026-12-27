import { NEUTRAL, NO_LOOK, type Look } from './color'
import { uid, type Layer } from './layers'

export type Media = { id: string; kind: 'video' | 'image' | 'audio'; file: File; url: string; duration: number; w: number; h: number; thumbs: string[] }
export type Transition = 'none' | 'crossfade' | 'black' | 'white' | 'slide' | 'rise' | 'wipe' | 'circle' | 'zoom'
export const TRANSITIONS: [Transition, string][] = [['none', 'Cut'], ['crossfade', 'Crossfade'], ['black', 'Fade to black'], ['white', 'Flash white'], ['slide', 'Slide'], ['rise', 'Slide up'], ['wipe', 'Wipe'], ['circle', 'Circle'], ['zoom', 'Zoom']]
export type Clip = {
  id: string; media: string; in: number; out: number; speed: number; volume: number; muted: boolean; fadeIn: number; fadeOut: number
  transition: Transition; transitionTime: number; look: Look; fit: 'contain' | 'cover'; zoom: number; turns: number; flip: boolean; motion: 'none' | 'in' | 'out'
}
export type Sound = { id: string; media: string; start: number; in: number; out: number; volume: number; fadeIn: number; fadeOut: number }
export type Cue = { id: string; start: number; end: number; text: string }
export type SubStyle = { size: number; color: string; bg: string; y: number; font: string }
export type Project = { clips: Clip[]; sounds: Sound[]; layers: Layer[]; cues: Cue[]; subStyle: SubStyle; ratio: string; background: 'black' | 'white' | 'blur'; master: number }
export type SavedVideo = { media: Media[]; project: Project }

export const freshProject = (): Project => ({ clips: [], sounds: [], layers: [], cues: [], subStyle: { size: .05, color: '#ffffff', bg: '#000000b0', y: .84, font: 'Modern' }, ratio: '9:16', background: 'black', master: 1 })
export const makeClip = (m: Media): Clip => ({ id: uid(), media: m.id, in: 0, out: m.kind === 'image' ? 3 : m.duration, speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0, transition: 'none', transitionTime: .6, look: { ...NO_LOOK, adjust: NEUTRAL }, fit: 'contain', zoom: 1, turns: 0, flip: false, motion: 'none' })

export type Placed = { clip: Clip; index: number; start: number; end: number; len: number; overlap: number }
/** Where each clip sits. A transition overlaps a clip with the one before it. */
export function layout(clips: Clip[]): Placed[] {
  const out: Placed[] = []
  clips.forEach((clip, index) => {
    const len = (clip.out - clip.in) / clip.speed, prev = out[index - 1]
    const overlap = prev && clip.transition !== 'none' ? Math.min(clip.transitionTime, len / 2, prev.len / 2) : 0
    const start = prev ? prev.end - overlap : 0
    out.push({ clip, index, start, end: start + len, len, overlap })
  })
  return out
}

export function splitAt(clips: Clip[], t: number): { clips: Clip[]; id: string } | null {
  const hit = [...layout(clips)].reverse().find((p) => t > p.start && t < p.end)
  if (!hit) return null
  const c = hit.clip, cut = c.in + (t - hit.start) * c.speed
  if (cut - c.in < .1 || c.out - cut < .1) return null
  const right: Clip = { ...c, id: uid(), in: cut, transition: 'none', fadeIn: 0 }
  return { clips: clips.flatMap((x) => x === c ? [{ ...c, out: cut, fadeOut: 0 }, right] : [x]), id: right.id }
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor(s * 10 % 10)}`
export function toSrt(cues: Cue[]) {
  const stamp = (s: number) => new Date(Math.round(s * 1000)).toISOString().slice(11, 23).replace('.', ',')
  return [...cues].sort((a, b) => a.start - b.start).map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join('\n')
}
/** Reads .srt and .vtt files. */
export function parseSubtitles(text: string): Cue[] {
  const seconds = (s: string) => s.replace(',', '.').split(':').reduce((n, part) => n * 60 + Number(part), 0)
  return text.replace(/\r/g, '').split(/\n\s*\n/).flatMap((block) => {
    const lines = block.split('\n'), i = lines.findIndex((l) => l.includes('-->'))
    if (i < 0) return []
    const [a, b] = lines[i].split('-->').map((s) => seconds(s.trim().split(' ')[0]))
    const body = lines.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').trim()
    return body && b > a ? [{ id: uid(), start: a, end: b, text: body }] : []
  })
}
