import { API_URL } from '../config'
import { supabase } from '../lib/supabase'

/** Upload user media to the signed-in user's own Google Drive connection. */
export async function uploadDriveMedia(file: Blob, filename: string): Promise<string> {
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error('Please sign in again.')
  const form = new FormData()
  form.append('file', file, filename || 'kikichat-media')
  const response = await fetch(API_URL + '/api/drive/google/upload', {
    method: 'POST', headers: { Authorization: 'Bearer ' + data.session.access_token }, body: form,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.url) {
    if (response.status === 409) throw new Error('Connect your Google Drive in Settings before uploading media.')
    throw new Error(result?.error?.message || result?.message || 'Google Drive upload failed. Please try again.')
  }
  return new URL(result.url, API_URL).toString()
}

export async function deleteDriveMedia(url: string) {
  try {
    const { data } = await supabase.auth.getSession()
    if (!data.session) return
    const id = new URL(url, API_URL).pathname.split('/').pop()
    if (!id) return
    await fetch(API_URL + '/api/drive/google/media/' + encodeURIComponent(id), {
      method: 'DELETE', headers: { Authorization: 'Bearer ' + data.session.access_token },
    })
  } catch { /* Cleanup is best-effort; the content write is the source of truth. */ }
}
