import { API_URL } from '../config'
import { supabase } from './supabase'

type SignedPart = { partNumber: number; url: string }
type UploadInit = { key: string; uploadId: string; partSize: number; parts: SignedPart[] }

async function accessToken() {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.access_token) throw new Error('Your session has ended. Sign in again.')
  return data.session.access_token
}

async function apiRequest(path: string, token: string, body: unknown, method = 'POST') {
  const response = await fetch(`${API_URL}/api/media${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok) throw new Error(result?.error?.message || result?.message || 'Cloud media storage request failed.')
  return result
}

function putPart(url: string, blob: Blob, onProgress: (loaded: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress(event.loaded) }
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300
      ? resolve()
      : reject(new Error(`Cloud storage upload failed (HTTP ${xhr.status}).`))
    xhr.onerror = () => reject(new Error('Network connection dropped while uploading a video part.'))
    xhr.onabort = () => reject(new Error('Video upload was interrupted.'))
    xhr.send(blob)
  })
}

/** Uploads a video to R2 in retryable 8 MiB parts, directly from the browser. */
export async function uploadVideoToR2(
  file: File,
  onProgress: (uploadedBytes: number, totalBytes: number) => void = () => undefined,
) {
  const token = await accessToken()
  const extension = file.name.match(/\.([a-z0-9]{2,8})$/i)?.[1]?.toLowerCase() || 'mp4'
  const byExtension: Record<string, string> = {
    mp4: 'video/mp4', m4v: 'video/x-m4v', mov: 'video/quicktime', webm: 'video/webm',
    '3gp': 'video/3gpp', avi: 'video/x-msvideo', mpeg: 'video/mpeg', mpg: 'video/mpeg',
    ogv: 'video/ogg', mkv: 'video/x-matroska',
  }
  const contentType = file.type || byExtension[extension] || 'video/mp4'
  const init = await apiRequest('/multipart/init', token, { size: file.size, contentType }) as UploadInit
  let completedBytes = 0
  const inFlight = new Map<number, number>()
  const report = () => onProgress(completedBytes + [...inFlight.values()].reduce((sum, value) => sum + value, 0), file.size)
  let next = 0

  const worker = async () => {
    while (next < init.parts.length) {
      const index = next++
      const part = init.parts[index]
      const start = index * init.partSize
      const end = Math.min(file.size, start + init.partSize)
      const chunk = file.slice(start, end)
      let done = false
      let lastError: unknown
      for (let attempt = 0; attempt < 3 && !done; attempt++) {
        inFlight.set(part.partNumber, 0)
        report()
        try {
          await putPart(part.url, chunk, loaded => { inFlight.set(part.partNumber, loaded); report() })
          completedBytes += chunk.size
          inFlight.delete(part.partNumber)
          report()
          done = true
        } catch (error) {
          lastError = error
          inFlight.delete(part.partNumber)
          report()
          if (attempt < 2) await new Promise(resolve => window.setTimeout(resolve, 800 * (attempt + 1)))
        }
      }
      if (!done) throw lastError instanceof Error ? lastError : new Error('Could not upload a video part.')
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(3, init.parts.length) }, () => worker()))
    const completed = await apiRequest('/multipart/complete', token, {
      key: init.key, uploadId: init.uploadId, size: file.size,
    })
    onProgress(file.size, file.size)
    return { url: completed.url as string, key: init.key }
  } catch (error) {
    await apiRequest('/multipart/abort', token, { key: init.key, uploadId: init.uploadId }, 'DELETE').catch(() => undefined)
    throw error
  }
}

/** Uploads a post image or generated thumbnail directly to R2 using a short-lived signed URL. */
export async function uploadImageToR2(
  blob: Blob,
  onProgress: (uploadedBytes: number, totalBytes: number) => void = () => undefined,
) {
  const token = await accessToken()
  const contentType = blob.type || 'image/jpeg'
  const signed = await apiRequest('/object/upload-url', token, {
    size: blob.size,
    contentType,
  }) as { key: string; uploadUrl: string; url: string }
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', signed.uploadUrl)
    xhr.setRequestHeader('Content-Type', contentType)
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) onProgress(event.loaded, blob.size)
    }
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300
      ? resolve()
      : reject(new Error(`Cloud image upload failed (HTTP ${xhr.status}).`))
    xhr.onerror = () => reject(new Error('Network connection dropped while uploading the image.'))
    xhr.onabort = () => reject(new Error('Image upload was interrupted.'))
    xhr.send(blob)
  })
  onProgress(blob.size, blob.size)
  try {
    const verified = await apiRequest('/object/complete', token, { key: signed.key, size: blob.size })
    return { url: verified.url as string, key: verified.key as string }
  } catch (error) {
    await apiRequest('/object', token, { key: signed.key }, 'DELETE').catch(() => undefined)
    throw error
  }
}

export async function deleteR2Upload(key: string) {
  const token = await accessToken()
  await apiRequest('/object', token, { key }, 'DELETE')
}
