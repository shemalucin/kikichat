import { API_URL } from '../config'
import { supabase } from './supabase'

export type BackupSource = {
  bucket: 'post-media' | 'stories-media' | 'chat-attachments' | 'group-chat-media' | 'avatars' | 'generated-images'
  path: string
}

export type BackupResult = {
  connected: boolean
  skipped: boolean
  backedUp: number
  failed: number
}

/**
 * Best-effort mirror: KikiChat Storage remains the primary copy.
 * Drive failures never roll back or block the original upload.
 */
export async function backupUploadedMedia(files: BackupSource[]): Promise<BackupResult> {
  if (!files.length) return { connected: false, skipped: true, backedUp: 0, failed: 0 }

  try {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) return { connected: false, skipped: true, backedUp: 0, failed: 0 }

    const statusResponse = await fetch(API_URL + '/api/google-drive/status', {
      headers: { Authorization: 'Bearer ' + token },
    })
    if (!statusResponse.ok) return { connected: false, skipped: false, backedUp: 0, failed: files.length }
    const status = await statusResponse.json() as { connected?: boolean }
    if (!status.connected) return { connected: false, skipped: true, backedUp: 0, failed: 0 }

    let backedUp = 0
    let failed = 0
    // Run sequentially to avoid holding several large videos in Render memory at once.
    for (const file of files) {
      try {
        const response = await fetch(API_URL + '/api/google-drive/backup', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(file),
        })
        if (!response.ok) failed++
        else {
          const result = await response.json().catch(() => ({})) as { backedUp?: boolean; queued?: boolean }
          if (result.backedUp || result.queued) backedUp++
          else failed++
        }
      } catch {
        failed++
      }
    }
    return { connected: true, skipped: false, backedUp, failed }
  } catch {
    return { connected: false, skipped: false, backedUp: 0, failed: files.length }
  }
}
