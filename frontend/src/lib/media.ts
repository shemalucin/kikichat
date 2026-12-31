/** Prepares files before upload: smaller photos, accepted type names, and videos that start quickly. */

const ALIASES: Record<string, string> = {
  'audio/x-m4a': 'audio/mp4', 'audio/m4a': 'audio/mp4', 'audio/aac': 'audio/mp4', 'audio/mp3': 'audio/mpeg',
  'audio/x-wav': 'audio/wav', 'video/x-m4v': 'video/mp4', 'image/jpg': 'image/jpeg',
}
const BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  mp4: 'video/mp4', m4v: 'video/x-m4v', webm: 'video/webm', mov: 'video/quicktime', '3gp': 'video/3gpp', avi: 'video/x-msvideo', mpeg: 'video/mpeg', mpg: 'video/mpeg', ogv: 'video/ogg', mkv: 'video/x-matroska', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav',
  pdf: 'application/pdf', csv: 'text/csv', txt: 'text/plain',
}

/** The storage service reads the type from the file itself, so give it a name it accepts. */
function retype(file: File) {
  const base = file.type.split(';')[0]
  const extensionType = BY_EXTENSION[file.name.split('.').pop()?.toLowerCase() ?? ''] || ''
  const type = ALIASES[base] ?? (base && base !== 'application/octet-stream' ? base : extensionType)
  return type === file.type ? file : new File([file], file.name, { type, lastModified: file.lastModified })
}

/** Large or HEIC photos become a JPEG of at most 1920px. PNG and GIF are left alone (transparency, animation). */
async function shrinkPhoto(file: File) {
  const heic = /image\/hei[cf]/.test(file.type) || /\.hei[cf]$/i.test(file.name)
  if (!heic && !(['image/jpeg', 'image/webp'].includes(file.type) && file.size > 600_000)) return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', .85))
    if (!blob || (!heic && blob.size >= file.size)) return file
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch { return file }
}

/**
 * Phones often write an MP4's index ("moov") after the picture data, so a player must fetch the end
 * of the file before it can start. This moves the index to the front. Nothing is re-encoded.
 */
export async function fastStart(file: File): Promise<File> {
  if (!['video/mp4', 'video/quicktime'].includes(file.type)) return file
  try {
    const boxes: { type: string; at: number; size: number }[] = []
    for (let at = 0; at + 8 <= file.size;) {
      const head = new DataView(await file.slice(at, at + 16).arrayBuffer())
      let size = head.getUint32(0)
      const type = String.fromCharCode(...[4, 5, 6, 7].map((i) => head.getUint8(i)))
      if (size === 1) size = Number(head.getBigUint64(8))
      else if (size === 0) size = file.size - at
      if (size < 8 || at + size > file.size) return file
      boxes.push({ type, at, size })
      at += size
    }
    const moov = boxes.find((b) => b.type === 'moov'), data = boxes.find((b) => b.type === 'mdat')
    if (!moov || !data || moov.at < data.at || moov.size > 20_000_000) return file
    const index = new Uint8Array(await file.slice(moov.at, moov.at + moov.size).arrayBuffer())
    const view = new DataView(index.buffer)
    // Everything between the old first data box and the index moves down by the index's size.
    const shifted = (offset: number) => offset >= data.at && offset < moov.at ? offset + moov.size : offset
    const walk = (from: number, to: number): boolean => {
      for (let at = from; at + 8 <= to;) {
        const size = view.getUint32(at)
        if (size < 8 || at + size > to) return false
        const type = String.fromCharCode(...index.subarray(at + 4, at + 8))
        if (['trak', 'mdia', 'minf', 'stbl'].includes(type)) { if (!walk(at + 8, at + size)) return false }
        else if (type === 'stco' || type === 'co64') {
          const count = view.getUint32(at + 12), wide = type === 'co64'
          for (let i = 0; i < count; i++) {
            const p = at + 16 + i * (wide ? 8 : 4)
            if (wide) view.setBigUint64(p, BigInt(shifted(Number(view.getBigUint64(p)))))
            else {
              const next = shifted(view.getUint32(p))
              if (next > 0xffffffff) return false
              view.setUint32(p, next)
            }
          }
        } else if (type === 'cmov') return false
        at += size
      }
      return true
    }
    if (!walk(8, index.length)) return file
    return new File([file.slice(0, data.at), index, file.slice(data.at, moov.at), file.slice(moov.at + moov.size)], file.name, { type: file.type, lastModified: file.lastModified })
  } catch { return file }
}

export async function prepareUpload(file: File) {
  const typed = retype(file)
  return typed.type.startsWith('image/') || /\.hei[cf]$/i.test(typed.name) ? shrinkPhoto(typed) : fastStart(typed)
}
