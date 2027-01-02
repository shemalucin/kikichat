import { useEffect, useState } from 'react'
import { API_URL } from '../config'
import { supabase } from '../lib/supabase'

const apiBase = () => (API_URL || window.location.origin).replace(/\/+$/, '')
const resolved = new Map<string, { url: string; until: number }>()

export type GoogleDriveStatus = {
  configured: boolean
  connected: boolean
  email: string | null
  accountEmail: string | null
  connectedAt: string | null
}

async function sessionToken() {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.access_token) throw new Error('Please sign in again.')
  return data.session.access_token
}

async function readError(response: Response, fallback: string) {
  const result = await response.json().catch(() => null)
  return result?.error?.message || result?.message || fallback
}

/** Gets connection state for the currently signed-in KikiChat account only. */
export async function getGoogleDriveStatus(): Promise<GoogleDriveStatus> {
  const token = await sessionToken()
  const response = await fetch(apiBase() + '/api/drive/google/status', {
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(await readError(response, 'Could not check your Google Drive connection.'))
  return response.json() as Promise<GoogleDriveStatus>
}

/** Starts Google OAuth, then returns to the current in-app route after consent. */
export async function getGoogleDriveConnectUrl(returnTo = window.location.hash || '#/settings') {
  const token = await sessionToken()
  const url = new URL(apiBase() + '/api/drive/google/connect')
  url.searchParams.set('return_to', returnTo)
  const response = await fetch(url.toString(), {
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(await readError(response, 'Google Drive could not start connecting.'))
  const result = await response.json() as { url?: string }
  if (!result.url || !result.url.startsWith('https://accounts.google.com/')) {
    throw new Error('Google returned an invalid connection link.')
  }
  return result.url
}

/** Disconnects only this KikiChat account's Google Drive connection. */
export async function disconnectGoogleDrive() {
  const token = await sessionToken()
  const response = await fetch(apiBase() + '/api/drive/google/disconnect', {
    method: 'DELETE',
    headers: { Authorization: 'Bearer ' + token },
  })
  if (!response.ok) throw new Error(await readError(response, 'Could not disconnect Google Drive.'))
}

/** Uploads this user's media into their private KikiChat Media folder on Google Drive. */
export async function uploadDriveMedia(
  file: Blob,
  filename: string,
  visibility: 'public' | 'private' = 'public',
  onProgress?: (uploadedBytes: number, totalBytes: number) => void,
): Promise<string> {
  const token = await sessionToken()
  const form = new FormData()
  form.append('file', file, filename || 'kikichat-media')
  form.append('visibility', visibility)

  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', apiBase() + '/api/drive/google/upload')
    request.setRequestHeader('Authorization', 'Bearer ' + token)
    request.responseType = 'json'
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded, event.total)
    }
    request.onerror = () => reject(new Error('Network error while uploading to Google Drive.'))
    request.onabort = () => reject(new Error('Google Drive upload was cancelled.'))
    request.onload = () => {
      const result = request.response || (() => {
        try { return JSON.parse(request.responseText) } catch { return null }
      })()
      if (request.status < 200 || request.status >= 300 || !result?.url) {
        if (request.status === 409) return reject(new Error('Connect your Google Drive before uploading photos or videos.'))
        return reject(new Error(result?.error?.message || result?.message || 'Google Drive upload failed. Please try again.'))
      }
      resolve(new URL(result.url, apiBase()).toString())
    }
    request.send(form)
  })
}

/** Resolves a private Drive attachment only after the backend checks conversation membership. */
export async function resolveDriveMediaUrl(url: string): Promise<string> {
  const privateStoryPrefix = 'storage://stories-media-private/'
  if (url.startsWith(privateStoryPrefix)) {
    const cached = resolved.get(url)
    if (cached && cached.until > Date.now()) return cached.url
    const path = url.slice(privateStoryPrefix.length)
    if (!path || path.startsWith('/') || path.split('/').some((part) => part === '..')) throw new Error('Story image link is invalid.')
    const { data, error } = await supabase.storage.from('stories-media-private').createSignedUrl(path, 60 * 60)
    if (error || !data?.signedUrl) throw new Error(error?.message || 'You do not have access to this story image.')
    resolved.set(url, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 })
    return data.signedUrl
  }
  const parsed = new URL(url, apiBase())
  if (!parsed.pathname.includes('/api/drive/google/media/')) return url
  if (parsed.searchParams.has('signature')) return parsed.toString()
  const cached = resolved.get(url)
  if (cached && cached.until > Date.now()) return cached.url
  const id = parsed.pathname.split('/').pop()
  if (!id) throw new Error('Media link is invalid.')
  const token = await sessionToken()
  const response = await fetch(apiBase() + '/api/drive/google/media/' + encodeURIComponent(id) + '/access', {
    headers: { Authorization: 'Bearer ' + token },
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.url) throw new Error(result?.error?.message || 'You do not have access to this attachment.')
  const signedUrl = new URL(result.url, apiBase()).toString()
  resolved.set(url, { url: signedUrl, until: Date.now() + 8 * 60 * 1000 })
  return signedUrl
}

export async function deleteDriveMedia(url: string) {
  try {
    const token = await sessionToken()
    const id = new URL(url, apiBase()).pathname.split('/').pop()
    if (!id) return
    await fetch(apiBase() + '/api/drive/google/media/' + encodeURIComponent(id), {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + token },
    })
    resolved.delete(url)
  } catch { /* Cleanup is best-effort; the content write is the source of truth. */ }
}

/** Resolves private Drive media for the current signed-in viewer; public and legacy URLs pass through. */
export function useResolvedDriveMediaUrl(url: string | null | undefined) {
  const [resolvedUrl, setResolvedUrl] = useState('')
  useEffect(() => {
    let live = true
    setResolvedUrl('')
    if (!url) return () => { live = false }
    void resolveDriveMediaUrl(url)
      .then((resolved) => { if (live) setResolvedUrl(resolved) })
      .catch(() => { if (live) setResolvedUrl('') })
    return () => { live = false }
  }, [url])
  return resolvedUrl
}
