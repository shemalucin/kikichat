/** Decoding, waveform peaks, cutting, and the on-device library of uploaded songs. */
export async function decode(blob: Blob): Promise<AudioBuffer> {
  const ctx = new AudioContext()
  try { return await ctx.decodeAudioData(await blob.arrayBuffer()) } finally { void ctx.close() }
}

export function peaks(audio: AudioBuffer, bars = 120): number[] {
  const data = audio.getChannelData(0), step = Math.max(1, Math.floor(data.length / bars))
  const out = Array.from({ length: bars }, (_, i) => {
    let top = 0
    for (let j = i * step; j < (i + 1) * step; j += 64) top = Math.max(top, Math.abs(data[j] || 0))
    return top
  })
  const loudest = Math.max(...out, .01)
  return out.map((p) => p / loudest)
}

/** Cuts [start, end) seconds into a 16-bit WAV, with 10 ms fades so the cut does not click. */
export function cutToWav(audio: AudioBuffer, start: number, end: number, name: string): File {
  const rate = audio.sampleRate, channels = Math.min(2, audio.numberOfChannels)
  const from = Math.max(0, Math.floor(start * rate)), length = Math.max(1, Math.min(audio.length, Math.floor(end * rate)) - from)
  const view = new DataView(new ArrayBuffer(44 + length * channels * 2))
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF'); view.setUint32(4, view.byteLength - 8, true); text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true)
  view.setUint32(24, rate, true); view.setUint32(28, rate * channels * 2, true); view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true)
  text(36, 'data'); view.setUint32(40, length * channels * 2, true)
  const data = Array.from({ length: channels }, (_, c) => audio.getChannelData(c)), fade = Math.min(Math.floor(rate * .01), length / 2)
  for (let i = 0; i < length; i++) {
    const gain = Math.min(1, i / fade, (length - 1 - i) / fade)
    for (let c = 0; c < channels; c++) view.setInt16(44 + (i * channels + c) * 2, Math.max(-1, Math.min(1, data[c][from + i] * gain)) * 32767, true)
  }
  return new File([view], `${name.replace(/\.[^.]+$/, '').slice(0, 60) || 'audio'}.wav`, { type: 'audio/wav' })
}

export type SavedSong = { id: string; name: string; blob: Blob; duration: number; added: number }

function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('kikichat-audio', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('songs', { keyPath: 'id' })
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('songs', mode), request = run(tx.objectStore('songs'))
      tx.oncomplete = () => { db.close(); resolve(request.result) }
      tx.onabort = () => { db.close(); reject(tx.error) }
    }
  })
}
export const savedSongs = () => store<SavedSong[]>('readonly', (s) => s.getAll()).then((all) => all.sort((a, b) => b.added - a.added))
export const saveSong = (song: SavedSong) => store('readwrite', (s) => s.put(song))
export const removeSong = (id: string) => store('readwrite', (s) => s.delete(id))
