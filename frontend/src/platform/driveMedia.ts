import { API_URL } from '../config'
import { supabase } from '../lib/supabase'

const apiBase = () => API_URL || window.location.origin
const resolved = new Map<string, { url: string; until: number }>()

/** Upload user media to the signed-in user's own Google Drive connection. */
export async function uploadDriveMedia(file: Blob, filename: string, visibility: 'public' | 'private' = 'public'): Promise<string> {
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error('Please sign in again.')
  const form = new FormData()
  form.append('file', file, filename || 'kikichat-media')
  form.append('visibility', visibility)
  const response = await fetch(API_URL + '/api/drive/google/upload', {
    method: 'POST', headers: { Authorization: 'Bearer ' + data.session.access_token }, body: form,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.url) {
    if (response.status === 409) throw new Error('Connect your Google Drive in Settings before uploading media.')
    throw new Error(result?.error?.message || result?.message || 'Google Drive upload failed. Please try again.')
  }
  const signedUrl = new URL(result.url, apiBase()).toString()
  resolved.set(url, { url: signedUrl, until: Date.now() + 8 * 60 * 1000 })
  return signedUrl
}

/** Resolve a private Drive attachment only after the backend checks conversation membership. */
export async function resolveDriveMediaUrl(url: string): Promise<string> {
  const parsed = new URL(url, apiBase())
  if (!parsed.pathname.includes('/api/drive/google/media/')) return url
  if (parsed.searchParams.has('signature')) return parsed.toString()
  const cached = resolved.get(url)
  if (cached && cached.until > Date.now()) return cached.url
  const id = parsed.pathname.split('/').pop()
  if (!id) throw new Error('Media link is invalid.')
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error('Sign in to view this attachment.')
  const response = await fetch(API_URL + '/api/drive/google/media/' + encodeURIComponent(id) + '/access', {
    headers: { Authorization: 'Bearer ' + data.session.access_token },
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.url) throw new Error(result?.error?.message || 'You do not have access to this attachment.')
  return new URL(result.url, apiBase()).toString()
}

export async function deleteDriveMedia(url: string) {
  try {
    const { data } = await supabase.auth.getSession()
    if (!data.session) return
    const id = new URL(url, apiBase()).pathname.split('/').pop()
    if (!id) return
    await fetch(API_URL + '/api/drive/google/media/' + encodeURIComponent(id), {
      method: 'DELETE', headers: { Authorization: 'Bearer ' + data.session.access_token },
    })
  } catch { /* Cleanup is best-effort; the content write is the source of truth. */ }
}
