import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { Router, type Request, type Response } from 'express'
import { admin } from '../lib/supabase.js'
import { ApiError } from '../lib/errors.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { env } from '../config/env.js'

export const googleDriveRouter = Router()
const callbackPath = '/auth/google/callback'
const owner = (req: Request) => (req as AuthedRequest).user.id
const configured = () => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI && env.GOOGLE_TOKEN_ENCRYPTION_KEY)

function encryptionKey() {
  if (!env.GOOGLE_TOKEN_ENCRYPTION_KEY) throw new ApiError(503, 'drive_not_configured', 'Google Drive is not configured yet.')
  return Buffer.from(env.GOOGLE_TOKEN_ENCRYPTION_KEY, 'hex')
}
function encrypt(value: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), encrypted.toString('hex')].join(':')
}
function decrypt(value: string) {
  const [iv, tag, body] = value.split(':')
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'hex'))
  decipher.setAuthTag(Buffer.from(tag, 'hex'))
  return Buffer.concat([decipher.update(Buffer.from(body, 'hex')), decipher.final()]).toString('utf8')
}
function googleReady() {
  if (!configured()) throw new ApiError(503, 'drive_not_configured', 'Google Drive connection is not configured on the server yet.')
}

const BACKUP_BUCKETS = new Set(['post-media', 'stories-media', 'chat-attachments', 'group-chat-media', 'avatars', 'generated-images'])

function validOwnedPath(userId: string, bucket: string, path: string) {
  if (!BACKUP_BUCKETS.has(bucket) || !path || path.length > 1024 || path.startsWith('/') || path.includes('..')) return false
  const parts = path.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..')) return false
  // Chat keys are conversation-or-group / sender / file; the other buckets are user / file.
  const ownerPart = bucket === 'chat-attachments' || bucket === 'group-chat-media' ? parts[1] : parts[0]
  return ownerPart === userId
}

async function accessTokenFor(userId: string) {
  const { data, error } = await admin.from('google_drive_connections')
    .select('refresh_token_encrypted,access_token_encrypted,access_token_expires_at')
    .eq('user_id', userId).maybeSingle()
  if (error) throw new ApiError(500, 'database_error', 'Could not read the Google Drive connection.')
  if (!data) return null
  if (data.access_token_encrypted && data.access_token_expires_at &&
      new Date(data.access_token_expires_at).getTime() > Date.now() + 60_000) {
    return decrypt(data.access_token_encrypted)
  }

  const refreshToken = decrypt(data.refresh_token_encrypted)
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!,
      refresh_token: refreshToken, grant_type: 'refresh_token',
    }),
  })
  const next = await response.json() as { access_token?: string; expires_in?: number; refresh_token?: string; error?: string }
  if (!response.ok || !next.access_token) {
    throw new ApiError(502, 'drive_refresh_failed', 'Google Drive authorization expired. Reconnect Google Drive in Settings.')
  }
  const update: Record<string, string> = {
    access_token_encrypted: encrypt(next.access_token),
    access_token_expires_at: new Date(Date.now() + Math.max(60, next.expires_in ?? 3600) * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }
  if (next.refresh_token) update.refresh_token_encrypted = encrypt(next.refresh_token)
  const saved = await admin.from('google_drive_connections').update(update).eq('user_id', userId)
  if (saved.error) throw new ApiError(500, 'database_error', 'Could not save refreshed Google Drive credentials.')
  return next.access_token
}

async function ensureDriveFolder(userId: string, token: string) {
  const { data, error } = await admin.from('google_drive_connections')
    .select('drive_folder_id').eq('user_id', userId).maybeSingle()
  if (error) throw new ApiError(500, 'database_error', 'Could not read the Google Drive backup folder.')
  if (data?.drive_folder_id) return data.drive_folder_id as string

  const response = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'KikiChat Backup', mimeType: 'application/vnd.google-apps.folder' }),
  })
  const folder = await response.json() as { id?: string; error?: { message?: string } }
  if (!response.ok || !folder.id) {
    throw new ApiError(502, 'drive_folder_failed', 'Could not create the KikiChat Backup folder in Google Drive.')
  }
  const saved = await admin.from('google_drive_connections')
    .update({ drive_folder_id: folder.id, updated_at: new Date().toISOString() }).eq('user_id', userId)
  if (saved.error) throw new ApiError(500, 'database_error', 'Could not save the Google Drive backup folder.')
  return folder.id
}

async function uploadDriveObject(token: string, folderId: string, name: string, mimeType: string, file: Blob, existingId?: string | null) {
  const base = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingId)}?uploadType=resumable&fields=id,name,mimeType,size`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size'
  const metadata = existingId ? { name } : { name, mimeType, parents: [folderId] }
  const start = await fetch(base, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mimeType,
      'X-Upload-Content-Length': String(file.size),
    },
    body: JSON.stringify(metadata),
  })
  if (!start.ok) throw new ApiError(502, 'drive_upload_start_failed', 'Google Drive could not start the backup upload.')
  const sessionUrl = start.headers.get('location')
  if (!sessionUrl) throw new ApiError(502, 'drive_upload_start_failed', 'Google Drive did not return an upload session.')
  const chunkSize = 8 * 1024 * 1024 // 8 MiB; a multiple of Google's 256 KiB resumable-upload granularity.
  let offset = 0
  let result: { id?: string; name?: string; size?: string; error?: { message?: string } } = {}
  while (offset < file.size) {
    const chunkEnd = Math.min(offset + chunkSize, file.size)
    const response = await fetch(sessionUrl, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': mimeType,
        'Content-Length': String(chunkEnd - offset),
        'Content-Range': `bytes ${offset}-${chunkEnd - 1}/${file.size}`,
      },
      body: file.slice(offset, chunkEnd),
    })
    if (response.status === 308) {
      const range = response.headers.get('range')
      offset = range ? Number(range.match(/-(\\d+)$/)?.[1] ?? (chunkEnd - 1)) + 1 : chunkEnd
      continue
    }
    result = await response.json().catch(() => ({})) as typeof result
    if (!response.ok || !result.id) throw new ApiError(502, 'drive_upload_failed', 'Google Drive could not finish saving this backup.')
    offset = chunkEnd
  }
  if (!result.id) throw new ApiError(502, 'drive_upload_failed', 'Google Drive did not confirm the completed backup.')
  return result
}

googleDriveRouter.use(requireAuth)

googleDriveRouter.get('/status', async (req, res) => {
  const userId = owner(req)
  const { data, error } = await admin.from('google_drive_connections')
    .select('google_email,connected_at').eq('user_id', userId).maybeSingle()
  if (error) throw new ApiError(500, 'database_error', 'Could not check your Google Drive connection.')
  const failures = data ? await admin.from('google_drive_backups').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'failed') : { count: 0, error: null }
  const pending = data ? await admin.from('google_drive_backups').select('id', { count: 'exact', head: true }).eq('user_id', userId).in('status', ['pending','uploading']) : { count: 0, error: null }
  if (failures.error || pending.error) throw new ApiError(500, 'database_error', 'Could not check your Drive backup status.')
  res.json({
    connected: Boolean(data), email: data?.google_email ?? null,
    connectedAt: data?.connected_at ?? null, failedBackups: failures.count ?? 0,
    pendingBackups: pending.count ?? 0,
  })
})

googleDriveRouter.post('/backups/backfill', async (req, res) => {
  googleReady()
  const userId = owner(req)
  const connection = await admin.from('google_drive_connections').select('user_id').eq('user_id', userId).maybeSingle()
  if (connection.error) throw new ApiError(500, 'database_error', 'Could not check your Google Drive connection.')
  if (!connection.data) throw new ApiError(409, 'drive_not_connected', 'Connect Google Drive before starting an existing-media backup.')

  const requestedBucket = typeof req.body?.bucket === 'string' ? req.body.bucket : ''
  const buckets = requestedBucket ? [requestedBucket] : [...BACKUP_BUCKETS]
  if (buckets.some(bucket => !BACKUP_BUCKETS.has(bucket))) throw new ApiError(400, 'invalid_bucket', 'That storage bucket cannot be backed up.')
  let scanned = 0
  let queued = 0
  let truncated = false
  const limitPerBucket = 10_000

  for (const bucket of buckets) {
    const folders = ['']
    const rows: Array<Record<string, unknown>> = []
    let bucketScanned = 0
    while (folders.length && bucketScanned < limitPerBucket) {
      const prefix = folders.shift()!
      for (let offset = 0; bucketScanned < limitPerBucket; offset += 100) {
        const { data: entries, error } = await admin.storage.from(bucket).list(prefix, {
          limit: 100, offset, sortBy: { column: 'name', order: 'asc' },
        })
        if (error) throw new ApiError(502, 'storage_list_failed', 'Could not scan existing KikiChat media for backup.')
        if (!entries?.length) break
        for (const entry of entries) {
          bucketScanned++
          const path = prefix ? prefix + '/' + entry.name : entry.name
          if (!entry.id) { folders.push(path); continue }
          if (!validOwnedPath(userId, bucket, path)) continue
          const metadata = entry.metadata as Record<string, unknown> | null
          rows.push({
            user_id: userId, storage_bucket: bucket, storage_path: path,
            file_name: entry.name.slice(0, 160), mime_type: typeof metadata?.mimetype === 'string' ? metadata.mimetype : 'application/octet-stream',
            size_bytes: typeof metadata?.size === 'number' ? metadata.size : 0,
            status: 'pending', attempt_count: 0, next_attempt_at: null, last_error: null,
          })
        }
        if (entries.length < 100) break
      }
    }
    if (bucketScanned >= limitPerBucket) truncated = true
    scanned += bucketScanned
    for (let index = 0; index < rows.length; index += 100) {
      const batch = rows.slice(index, index + 100)
      const result = await admin.from('google_drive_backups').upsert(batch, {
        onConflict: 'user_id,storage_bucket,storage_path', ignoreDuplicates: true,
      }).select('id')
      if (result.error) throw new ApiError(500, 'database_error', 'Could not queue existing media for Google Drive backup.')
      queued += result.data?.length ?? 0
    }
  }
  res.status(202).json({ scanned, queued, truncated, message: 'Existing media scan completed. Backup jobs will run in the background.' })
})

googleDriveRouter.get('/backups/failed', async (req, res) => {
  const { data, error } = await admin.from('google_drive_backups')
    .select('storage_bucket,storage_path').eq('user_id', owner(req))
    .eq('status', 'failed').order('updated_at', { ascending: true }).limit(25)
  if (error) throw new ApiError(500, 'database_error', 'Could not load failed Drive backups.')
  res.json({ files: data ?? [] })
})


googleDriveRouter.post('/backup', async (req, res) => {
  googleReady()
  const userId = owner(req)
  const bucket = typeof req.body?.bucket === 'string' ? req.body.bucket : ''
  const path = typeof req.body?.path === 'string' ? req.body.path : ''
  if (!validOwnedPath(userId, bucket, path)) {
    throw new ApiError(400, 'invalid_backup_path', 'That file is not a valid upload owned by your KikiChat account.')
  }
  const connection = await admin.from('google_drive_connections').select('user_id').eq('user_id', userId).maybeSingle()
  if (connection.error) throw new ApiError(500, 'database_error', 'Could not check your Google Drive connection.')
  if (!connection.data) return void res.json({ connected: false, backedUp: false, skipped: true })
  const now = new Date().toISOString()
  const queued = await admin.from('google_drive_backups').upsert({
    user_id: userId, storage_bucket: bucket, storage_path: path,
    file_name: path.split('/').pop()!.replace(/[^\\w.() -]/g, '_').slice(0, 160) || 'media-file',
    mime_type: 'application/octet-stream', size_bytes: 0,
    status: 'pending', attempt_count: 0, next_attempt_at: null, last_error: null, updated_at: now,
  }, { onConflict: 'user_id,storage_bucket,storage_path' })
  if (queued.error) throw new ApiError(500, 'database_error', 'Could not add this file to the backup queue.')
  res.status(202).json({ connected: true, queued: true, backedUp: false })
})

/**
 * Durable queue worker. Queue state lives in google_drive_backups, so jobs survive
 * Render restarts. Conditional status updates ensure two instances do not claim
 * the same row. Failed jobs retry with exponential backoff up to six attempts.
 */
export async function processGoogleDriveBackupBatch() {
  const now = new Date().toISOString()
  // Recover jobs abandoned by a crashed worker.
  await admin.from('google_drive_backups').update({
    status: 'pending', next_attempt_at: now, last_error: 'Recovered after an interrupted backup worker.',
    updated_at: now,
  }).eq('status', 'uploading').lt('updated_at', new Date(Date.now() - 60 * 60_000).toISOString())

  const { data: jobs, error } = await admin.from('google_drive_backups')
    .select('id,user_id,storage_bucket,storage_path,drive_file_id,attempt_count')
    .eq('status', 'pending').or('next_attempt_at.is.null,next_attempt_at.lte.' + now)
    .order('created_at', { ascending: true }).limit(3)
  if (error || !jobs?.length) return

  for (const job of jobs) {
    const attempts = Number(job.attempt_count || 0) + 1
    const claimed = await admin.from('google_drive_backups').update({
      status: 'uploading', attempt_count: attempts, updated_at: new Date().toISOString(),
    }).eq('id', job.id).eq('status', 'pending').select('id').maybeSingle()
    if (claimed.error || !claimed.data) continue

    try {
      const token = await accessTokenFor(job.user_id)
      if (!token) throw new Error('Google Drive is no longer connected. Reconnect it to continue backups.')
      const { data: file, error: downloadError } = await admin.storage.from(job.storage_bucket).download(job.storage_path)
      if (downloadError || !file) throw new Error('The original file is no longer available in KikiChat Storage.')
      const folderId = await ensureDriveFolder(job.user_id, token)
      const name = job.storage_path.split('/').pop()!.replace(/[^\\w.() -]/g, '_').slice(0, 160) || 'media-file'
      const result = await uploadDriveObject(token, folderId, name, file.type || 'application/octet-stream', file, job.drive_file_id)
      const saved = await admin.from('google_drive_backups').update({
        drive_file_id: result.id, status: 'backed_up', last_error: null,
        file_name: name, mime_type: file.type || 'application/octet-stream', size_bytes: file.size,
        next_attempt_at: null, backed_up_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq('id', job.id)
      if (saved.error) throw new Error('The file reached Google Drive, but its backup record could not be saved.')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message.slice(0, 400) : 'Google Drive backup failed.'
      const terminal = attempts >= 6
      const delayMs = Math.min(6 * 60 * 60_000, 30_000 * (2 ** Math.max(0, attempts - 1)))
      await admin.from('google_drive_backups').update({
        status: terminal ? 'failed' : 'pending', last_error: message,
        next_attempt_at: terminal ? null : new Date(Date.now() + delayMs).toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', job.id)
    }
  }
}
googleDriveRouter.post('/connect', async (req, res) => {
  googleReady()
  await admin.from('google_drive_oauth_states').delete().lt('expires_at', new Date().toISOString())
  const state = randomBytes(32).toString('hex')
  const stateHash = createHash('sha256').update(state).digest('hex')
  const { error } = await admin.from('google_drive_oauth_states').insert({
    state_hash: stateHash, user_id: owner(req), expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  })
  if (error) throw new ApiError(500, 'database_error', 'Could not start the secure Google Drive connection.')
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', env.GOOGLE_CLIENT_ID!)
  url.searchParams.set('redirect_uri', env.GOOGLE_REDIRECT_URI!)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', 'openid email https://www.googleapis.com/auth/drive.file')
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('include_granted_scopes', 'true')
  url.searchParams.set('prompt', 'consent')
  url.searchParams.set('state', state)
  res.json({ url: url.toString() })
})

googleDriveRouter.delete('/connection', async (req, res) => {
  const { data } = await admin.from('google_drive_connections')
    .select('refresh_token_encrypted').eq('user_id', owner(req)).maybeSingle()
  if (data?.refresh_token_encrypted) {
    try {
      const token = decrypt(data.refresh_token_encrypted)
      await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token }),
      })
    } catch { /* Local disconnection still removes the stored credentials. */ }
  }
  const { error } = await admin.from('google_drive_connections').delete().eq('user_id', owner(req))
  if (error) throw new ApiError(500, 'database_error', 'Could not disconnect Google Drive.')
  res.json({ ok: true })
})

export async function googleDriveCallback(req: Request, res: Response) {
  const returnTo = new URL('/', env.APP_URL)
  try {
    if (req.query.error) throw new Error('Google Drive connection was cancelled.')
    const code = typeof req.query.code === 'string' ? req.query.code : ''
    const state = typeof req.query.state === 'string' ? req.query.state : ''
    if (!code || !state) throw new Error('Google did not return a valid authorization response.')
    googleReady()
    const stateHash = createHash('sha256').update(state).digest('hex')
    const { data: stateRow, error: stateError } = await admin.from('google_drive_oauth_states')
      .delete().eq('state_hash', stateHash).gt('expires_at', new Date().toISOString()).select('user_id').maybeSingle()
    if (stateError || !stateRow) throw new Error('This Google connection link expired. Please try again from KikiChat.')
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: env.GOOGLE_REDIRECT_URI!, grant_type: 'authorization_code',
      }),
    })
    const tokens = await tokenResponse.json() as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string }
    if (!tokenResponse.ok || !tokens.access_token) throw new Error('Google could not complete the connection. Check the OAuth client settings.')
    const profileResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: 'Bearer ' + tokens.access_token },
    })
    const googleUser = await profileResponse.json() as { email?: string }
    if (!profileResponse.ok || !googleUser.email) throw new Error('Could not verify the connected Google account.')
    const { data: existing } = await admin.from('google_drive_connections')
      .select('refresh_token_encrypted').eq('user_id', stateRow.user_id).maybeSingle()
    const refreshToken = tokens.refresh_token || (existing?.refresh_token_encrypted ? decrypt(existing.refresh_token_encrypted) : '')
    if (!refreshToken) throw new Error('Google did not provide offline access. Disconnect the app in your Google Account and try connecting again.')
    const { error: saveError } = await admin.from('google_drive_connections').upsert({
      user_id: stateRow.user_id, google_email: googleUser.email,
      refresh_token_encrypted: encrypt(refreshToken),
      access_token_encrypted: encrypt(tokens.access_token),
      access_token_expires_at: new Date(Date.now() + Math.max(60, tokens.expires_in ?? 3600) * 1000).toISOString(),
      connected_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })
    if (saveError) throw new Error('Google connected, but KikiChat could not securely save the connection.')
    returnTo.searchParams.set('google_drive', 'connected')
  } catch (error) {
    console.error('Google Drive OAuth callback failed:', error instanceof Error ? error.message : 'unknown error')
    returnTo.searchParams.set('google_drive', 'error')
  }
  res.redirect(returnTo.toString())
}
