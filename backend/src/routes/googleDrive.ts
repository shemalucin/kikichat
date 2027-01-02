import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { Readable } from 'node:stream'
import { Router, type Response } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { env } from '../config/env.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { ApiError } from '../lib/errors.js'
import { admin, authenticatedClient } from '../lib/supabase.js'

export const googleDriveRouter = Router()
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024, files: 1 } }).single('file')
const DRIVE_API = 'https://www.googleapis.com/drive/v3'
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const owner = (req: AuthedRequest) => req.user.id

function encryptionKey() {
  return createHmac('sha256', env.GOOGLE_TOKEN_ENCRYPTION_KEY || env.OTP_HMAC_SECRET).update('kikichat-google-drive-token-v1').digest()
}
function encrypt(value: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ciphertext.toString('base64url')].join('.')
}
function decrypt(value: string) {
  const [iv, tag, body] = value.split('.')
  if (!iv || !tag || !body) throw new Error('Invalid encrypted Google token.')
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8')
}
function mediaSignature(id: string, expires: number) {
  return createHmac('sha256', env.OTP_HMAC_SECRET).update('drive-media:' + id + ':' + expires).digest('base64url')
}
function validMediaSignature(id: string, expiresText: string, signature: string) {
  const expires = Number(expiresText)
  if (!Number.isSafeInteger(expires) || expires < Date.now() || expires > Date.now() + 11 * 365 * 24 * 60 * 60 * 1000) return false
  const expected = Buffer.from(mediaSignature(id, expires))
  const actual = Buffer.from(signature)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}
type GoogleDriveState = { userId: string; accountEmail: string; returnTo: string; issuedAt: number }

function safeReturnTo(value: unknown) {
  if (typeof value !== 'string') return '#/settings'
  if (!value.startsWith('#/') || value.length > 240 || value.includes('..') || value.includes('\\') || /[\r\n]/.test(value)) return '#/settings'
  return value
}

function signState(userId: string, accountEmail: string, returnTo: string) {
  const payload = Buffer.from(JSON.stringify({
    userId,
    accountEmail: accountEmail.trim().toLowerCase(),
    returnTo: safeReturnTo(returnTo),
    issuedAt: Date.now(),
    nonce: randomBytes(16).toString('hex'),
  })).toString('base64url')
  const signature = createHmac('sha256', env.OTP_HMAC_SECRET).update(payload).digest('base64url')
  return payload + '.' + signature
}

function readState(state: string): GoogleDriveState {
  const [payload, signature] = state.split('.')
  if (!payload || !signature) throw new ApiError(400, 'oauth_state_invalid', 'Google connection expired. Please try again.')
  const expected = createHmac('sha256', env.OTP_HMAC_SECRET).update(payload).digest()
  let actual: Buffer
  try { actual = Buffer.from(signature, 'base64url') } catch { throw new ApiError(400, 'oauth_state_invalid', 'Google connection expired. Please try again.') }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new ApiError(400, 'oauth_state_invalid', 'Google connection expired. Please try again.')
  let data: GoogleDriveState
  try { data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as GoogleDriveState }
  catch { throw new ApiError(400, 'oauth_state_invalid', 'Google connection expired. Please try again.') }
  if (!data.userId || !data.accountEmail || !data.returnTo || Date.now() - data.issuedAt > 10 * 60 * 1000 || data.issuedAt > Date.now() + 60_000) {
    throw new ApiError(400, 'oauth_state_expired', 'Google connection expired. Please try again.')
  }
  return { ...data, returnTo: safeReturnTo(data.returnTo) }
}

function redirectDriveResult(res: Response, returnTo: string, result: 'connected' | 'account_mismatch' | 'cancelled' | 'error') {
  const target = new URL(env.APP_URL)
  target.searchParams.set('drive', result)
  target.hash = safeReturnTo(returnTo).slice(1)
  return res.redirect(target.toString())
}
function configured() {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI) throw new ApiError(503, 'google_drive_not_configured', 'Google Drive connection is not configured yet.')
}
async function tokenRequest(params: URLSearchParams): Promise<{ access_token: string; refresh_token?: string; expires_in?: number }> {
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params })
  const data = await response.json() as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string }
  if (!response.ok || !data.access_token) throw new ApiError(502, 'google_oauth_failed', 'Google could not authorize KikiChat. Please reconnect and try again.')
  return { ...data, access_token: data.access_token }
}
async function getAccessToken(userId: string, expectedEmail?: string) {
  const { data, error } = await admin.from('google_drive_connections')
    .select('refresh_token_encrypted,drive_email')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new ApiError(500, 'database_error', 'Could not load your Google Drive connection.')
  if (!data) throw new ApiError(409, 'google_drive_not_connected', 'Connect your Google Drive before uploading media.')
  if (expectedEmail && data.drive_email?.trim().toLowerCase() !== expectedEmail.trim().toLowerCase()) {
    throw new ApiError(409, 'google_drive_email_mismatch', 'Your KikiChat email no longer matches the connected Google account. Reconnect Google Drive using your current verified KikiChat email.')
  }
  let refreshToken: string
  try { refreshToken = decrypt(data.refresh_token_encrypted) } catch { throw new ApiError(503, 'google_token_unavailable', 'Your Google Drive connection needs to be reset. Please reconnect it.') }
  const token = await tokenRequest(new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, refresh_token: refreshToken, grant_type: 'refresh_token' }))
  return token.access_token
}
/** Read a registered Google Drive object for moderation without exposing its OAuth token. */
export async function downloadDriveMediaForModeration(userId: string, assetId: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const { data, error } = await admin.from('drive_media_assets').select('drive_file_id,mime_type,size_bytes')
    .eq('id', assetId).eq('user_id', userId).maybeSingle()
  if (error) throw new Error('Could not load the Drive media record: ' + error.message)
  if (!data) throw new Error('Drive media record not found for moderation.')
  if (Number(data.size_bytes ?? 0) > 100 * 1024 * 1024) throw new Error('Drive media exceeds the moderation scan limit.')
  const accessToken = await getAccessToken(userId)
  const response = await fetch(DRIVE_API + '/files/' + encodeURIComponent(data.drive_file_id) + '?alt=media', { headers: { Authorization: 'Bearer ' + accessToken } })
  if (!response.ok) throw new Error('Google Drive media download failed for moderation (' + response.status + ').')
  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.byteLength > 100 * 1024 * 1024) throw new Error('Drive media exceeds the moderation scan limit.')
  return { buffer, mimeType: data.mime_type }
}

/** Remove a flagged Drive asset after its bytes have been copied to the private review quarantine. */
export async function deleteDriveMediaForModeration(userId: string, assetId: string): Promise<void> {
  const { data, error } = await admin.from('drive_media_assets').select('drive_file_id')
    .eq('id', assetId).eq('user_id', userId).maybeSingle()
  if (error) throw new Error('Could not load the Drive media record: ' + error.message)
  if (!data) return
  const accessToken = await getAccessToken(userId)
  const response = await fetch(DRIVE_API + '/files/' + encodeURIComponent(data.drive_file_id), {
    method: 'DELETE', headers: { Authorization: 'Bearer ' + accessToken },
  })
  if (!response.ok && response.status !== 404) throw new Error('Google Drive could not remove flagged media (' + response.status + ').')
  const removed = await admin.from('drive_media_assets').delete().eq('id', assetId).eq('user_id', userId)
  if (removed.error) throw new Error('Could not remove the Drive media record: ' + removed.error.message)
}

async function driveJson<T>(accessToken: string, url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { ...init, headers: { Authorization: 'Bearer ' + accessToken, ...(init.headers || {}) } })
  if (!response.ok) throw new ApiError(response.status === 404 ? 404 : 502, 'google_drive_error', 'Google Drive could not complete this request.')
  return await response.json() as T
}
async function ensureFolder(accessToken: string, userId: string) {
  const { data } = await admin.from('google_drive_connections').select('root_folder_id').eq('user_id', userId).maybeSingle()
  if (data?.root_folder_id) return data.root_folder_id
  const query = new URLSearchParams({ q: "name='KikiChat Media' and mimeType='application/vnd.google-apps.folder' and trashed=false", fields: 'files(id,name)', pageSize: '10' })
  const found = await driveJson<{ files?: { id: string }[] }>(accessToken, DRIVE_API + '/files?' + query)
  let id = found.files?.[0]?.id
  if (!id) {
    const created = await driveJson<{ id: string }>(accessToken, DRIVE_API + '/files?fields=id', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'KikiChat Media', mimeType: 'application/vnd.google-apps.folder' }),
    })
    id = created.id
  }
  await admin.from('google_drive_connections').update({ root_folder_id: id, updated_at: new Date().toISOString() }).eq('user_id', userId)
  return id
}

googleDriveRouter.get('/connect', requireAuth, (req, res) => {
  configured()
  const account = req as AuthedRequest
  const accountEmail = account.user.email?.trim().toLowerCase()
  if (!accountEmail || !account.user.email_confirmed_at) throw new ApiError(400, 'account_email_required', 'Verify your KikiChat email address before connecting Google Drive.')
  const state = signState(owner(account), accountEmail, String(req.query.return_to || '#/settings'))
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: env.GOOGLE_REDIRECT_URI!,
    response_type: 'code',
    scope: 'openid email ' + SCOPE,
    access_type: 'offline',
    prompt: 'select_account consent',
    login_hint: accountEmail,
    include_granted_scopes: 'true',
    state,
  }).toString()
  res.json({ url: url.toString() })
})

googleDriveRouter.get('/callback', async (req, res) => {
  configured()
  const stateParam = z.string().safeParse(req.query.state)
  if (!stateParam.success) return redirectDriveResult(res, '#/settings', 'error')
  let state: GoogleDriveState
  try { state = readState(stateParam.data) }
  catch { return redirectDriveResult(res, '#/settings', 'error') }

  if (req.query.error) {
    return redirectDriveResult(res, state.returnTo, req.query.error === 'access_denied' ? 'cancelled' : 'error')
  }
  const code = z.string().safeParse(req.query.code)
  if (!code.success) return redirectDriveResult(res, state.returnTo, 'error')

  try {
    const token = await tokenRequest(new URLSearchParams({
      code: code.data,
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: env.GOOGLE_REDIRECT_URI!,
      grant_type: 'authorization_code',
    }))
    if (!token.refresh_token) throw new Error('Google did not return a refresh token.')

    const profileResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: 'Bearer ' + token.access_token },
    })
    if (!profileResponse.ok) throw new Error('Google account identity could not be verified.')
    const profile = await profileResponse.json() as { email?: string; email_verified?: boolean }

    const accountResult = await admin.auth.admin.getUserById(state.userId)
    const currentEmail = accountResult.data.user?.email?.trim().toLowerCase()
    const googleEmail = profile.email?.trim().toLowerCase()
    const sameAccount = !accountResult.error
      && currentEmail === state.accountEmail
      && googleEmail === state.accountEmail
      && profile.email_verified === true

    if (!sameAccount) {
      await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: token.refresh_token }),
      }).catch(() => undefined)
      return redirectDriveResult(res, state.returnTo, 'account_mismatch')
    }

    const { error } = await admin.from('google_drive_connections').upsert({
      user_id: state.userId,
      refresh_token_encrypted: encrypt(token.refresh_token),
      drive_email: profile.email!,
      root_folder_id: null,
      connected_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })
    if (error) throw error
    return redirectDriveResult(res, state.returnTo, 'connected')
  } catch (error) {
    console.error('Google Drive OAuth callback failed:', error instanceof Error ? error.message : 'unknown')
    return redirectDriveResult(res, state.returnTo, 'error')
  }
})

googleDriveRouter.get('/status', requireAuth, async (req, res) => {
  const account = req as AuthedRequest
  const { data, error } = await admin.from('google_drive_connections')
    .select('drive_email,connected_at')
    .eq('user_id', owner(account))
    .maybeSingle()
  if (error) throw new ApiError(500, 'database_error', 'Could not check Google Drive connection.')
  const accountEmail = account.user.email?.trim().toLowerCase() ?? ''
  const sameEmail = Boolean(data?.drive_email && accountEmail && data.drive_email.trim().toLowerCase() === accountEmail)
  res.json({
    configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI),
    connected: Boolean(data && sameEmail),
    email: data?.drive_email ?? null,
    accountEmail: account.user.email ?? null,
    emailMismatch: Boolean(data && !sameEmail),
    connectedAt: data?.connected_at ?? null,
  })
})

googleDriveRouter.delete('/disconnect', requireAuth, async (req, res) => {
  const userId = owner(req as AuthedRequest)
  const { data } = await admin.from('google_drive_connections').select('refresh_token_encrypted').eq('user_id', userId).maybeSingle()
  if (data) {
    try {
      const token = decrypt(data.refresh_token_encrypted)
      await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) })
    } catch { /* The local credential is still removed below. */ }
  }
  const { error } = await admin.from('google_drive_connections').delete().eq('user_id', userId)
  if (error) throw new ApiError(500, 'database_error', 'Could not disconnect Google Drive.')
  res.json({ ok: true })
})

googleDriveRouter.post('/upload', requireAuth, (req, res, next) => upload(req, res, error => {
  if (error) return next(new ApiError(400, 'upload_failed', error.message || 'Could not read this file.'))
  next()
}), async (req, res) => {
  const file = (req as AuthedRequest & { file?: Express.Multer.File }).file
  if (!file) throw new ApiError(400, 'file_required', 'Choose a photo or video to upload.')
  if (!['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime','video/x-m4v','video/3gpp','video/x-msvideo','video/mpeg','video/ogg','video/x-matroska','audio/mpeg','audio/mp4','audio/wav','audio/x-wav','audio/webm','audio/ogg','application/pdf','application/zip','application/x-zip-compressed','application/octet-stream','text/plain','text/csv','application/json','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'].includes(file.mimetype)) {
    throw new ApiError(415, 'unsupported_media', 'This image, video or audio format is not supported.')
  }
  const userId = owner(req as AuthedRequest)
  const isPrivate = req.body?.visibility === 'private'
  const accessToken = await getAccessToken(userId, (req as AuthedRequest).user.email || '')
  const folderId = await ensureFolder(accessToken, userId)
  const metadata = { name: file.originalname.replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 180) || 'KikiChat media', parents: [folderId] }
  const fileBytes = file.buffer.buffer.slice(file.buffer.byteOffset, file.buffer.byteOffset + file.buffer.byteLength) as ArrayBuffer
  const fileBlob = new Blob([fileBytes], { type: file.mimetype })
  const initiation = await fetch(DRIVE_UPLOAD + '/files?uploadType=resumable&fields=id,name,mimeType,size', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': file.mimetype,
      'X-Upload-Content-Length': String(file.size),
    },
    body: JSON.stringify(metadata),
  })
  const uploadUrl = initiation.headers.get('location')
  if (!initiation.ok || !uploadUrl) {
    throw new ApiError(502, 'google_drive_upload_init_failed', 'Google Drive could not start this upload. Check your connection and try again.')
  }
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.mimetype },
    body: fileBlob,
  })
  const created = await response.json().catch(() => null) as { id?: string; name?: string; mimeType?: string; size?: string } | null
  if (!response.ok || !created?.id) throw new ApiError(502, 'google_drive_upload_failed', 'Google Drive upload failed. Check your Drive space and try again.')
  const mediaType = file.mimetype.startsWith('image/') ? 'image' : file.mimetype.startsWith('video/') ? 'video' : file.mimetype.startsWith('audio/') ? 'audio' : 'other'
  const { data, error } = await admin.from('drive_media_assets').insert({
    user_id: userId, drive_file_id: created.id, file_name: created.name || metadata.name,
    mime_type: created.mimeType || file.mimetype, media_type: mediaType, size_bytes: Number(created.size || file.size), is_private: isPrivate,
  }).select('id').single()
  if (error) {
    await fetch(DRIVE_API + '/files/' + encodeURIComponent(created.id), { method: 'DELETE', headers: { Authorization: 'Bearer ' + accessToken } })
    throw new ApiError(500, 'database_error', 'The uploaded media could not be registered. Please retry.')
  }
  const baseUrl = '/api/drive/google/media/' + data.id
  const expires = Date.now() + 10 * 365 * 24 * 60 * 60 * 1000
  const url = isPrivate ? baseUrl : baseUrl + '?expires=' + expires + '&signature=' + encodeURIComponent(mediaSignature(data.id, expires))
  res.status(201).json({ id: data.id, url, mimeType: created.mimeType || file.mimetype, size: Number(created.size || file.size) })
})


googleDriveRouter.delete('/media/:id', requireAuth, async (req, res) => {
  const parsed = z.string().uuid().safeParse(req.params.id)
  if (!parsed.success) throw new ApiError(404, 'not_found', 'Media not found.')
  const userId = owner(req as AuthedRequest)
  const { data, error } = await admin.from('drive_media_assets').select('drive_file_id').eq('id', parsed.data).eq('user_id', userId).maybeSingle()
  if (error) throw new ApiError(500, 'database_error', 'Could not remove this upload.')
  if (!data) return void res.status(204).end()
  const accessToken = await getAccessToken(userId, (req as AuthedRequest).user.email || '')
  const response = await fetch(DRIVE_API + '/files/' + encodeURIComponent(data.drive_file_id), { method: 'DELETE', headers: { Authorization: 'Bearer ' + accessToken } })
  if (!response.ok && response.status !== 404) throw new ApiError(502, 'google_drive_error', 'Google Drive could not remove this upload.')
  const removed = await admin.from('drive_media_assets').delete().eq('id', parsed.data).eq('user_id', userId)
  if (removed.error) throw new ApiError(500, 'database_error', 'Could not remove this upload record.')
  res.status(204).end()
})


googleDriveRouter.get('/media/:id/access', requireAuth, async (req, res) => {
  const parsed = z.string().uuid().safeParse(req.params.id)
  if (!parsed.success) throw new ApiError(404, 'not_found', 'Media not found.')
  const userId = owner(req as AuthedRequest)
  const { data, error } = await admin.from('drive_media_assets').select('user_id,is_private').eq('id', parsed.data).maybeSingle()
  if (error || !data) throw new ApiError(404, 'not_found', 'Media not found.')
  if (data.is_private && data.user_id !== userId) {
    const pattern = '%/api/drive/google/media/' + parsed.data + '%'
    const viewer = req as AuthedRequest
    let allowed = false

    // One-to-one chat attachment: the viewer must be a member of the message's conversation.
    const direct = await admin.from('messages')
      .select('conversation_id')
      .like('media_url', pattern)
      .eq('is_deleted', false)
      .limit(1)
    if (direct.data?.[0]?.conversation_id) {
      const conversation = await admin.from('conversations')
        .select('id')
        .eq('id', direct.data[0].conversation_id)
        .or('user1_id.eq.' + userId + ',user2_id.eq.' + userId)
        .maybeSingle()
      allowed = !!conversation.data
    }

    // Group chat attachment: the viewer must still belong to that group.
    if (!allowed) {
      const groupMessage = await admin.from('chat_group_messages')
        .select('group_id')
        .like('media_path', pattern)
        .limit(1)
      if (groupMessage.data?.[0]?.group_id) {
        const membership = await admin.from('chat_group_members')
          .select('group_id')
          .eq('group_id', groupMessage.data[0].group_id)
          .eq('user_id', userId)
          .maybeSingle()
        allowed = !!membership.data
      }
    }

    // Published post/reel media follows the signed-in viewer's existing posts RLS rules.
    if (!allowed) {
      const visible = await authenticatedClient(viewer.token).rpc('can_view_drive_media', { p_asset_id: parsed.data })
      allowed = !visible.error && visible.data === true
    }

    // Story attachment: reuse the same follower / close-friends / block rules as story RLS.
    if (!allowed) {
      const story = await admin.from('stories')
        .select('user_id,audience')
        .like('media_url', pattern)
        .eq('moderation_status', 'approved')
        .gt('expires_at', new Date().toISOString())
        .limit(1)
        .maybeSingle()
      if (story.data) {
        const visible = await authenticatedClient(viewer.token).rpc('can_see_story', {
          owner: story.data.user_id,
          aud: story.data.audience,
        })
        allowed = !visible.error && visible.data === true
      }
    }

    if (!allowed) throw new ApiError(403, 'media_forbidden', 'You do not have permission to view this attachment.')
  }
  const expires = Date.now() + 10 * 60 * 1000
  const url = '/api/drive/google/media/' + parsed.data + '?expires=' + expires + '&signature=' + encodeURIComponent(mediaSignature(parsed.data, expires))
  res.json({ url })
})

googleDriveRouter.get('/media/:id', async (req, res: Response) => {
  const parsed = z.string().uuid().safeParse(req.params.id)
  if (!parsed.success) throw new ApiError(404, 'not_found', 'Media not found.')
  const expires = z.string().safeParse(req.query.expires)
  const signature = z.string().safeParse(req.query.signature)
  if (!expires.success || !signature.success || !validMediaSignature(parsed.data, expires.data, signature.data)) throw new ApiError(403, 'media_link_expired', 'This media link is invalid or has expired.')
  const { data, error } = await admin.from('drive_media_assets').select('user_id,drive_file_id,mime_type').eq('id', parsed.data).maybeSingle()
  if (error || !data) throw new ApiError(404, 'not_found', 'Media not found.')
  const accessToken = await getAccessToken(data.user_id)
  const headers: Record<string,string> = {}
  if (typeof req.headers.range === 'string') headers.Range = req.headers.range
  const response = await fetch(DRIVE_API + '/files/' + encodeURIComponent(data.drive_file_id) + '?alt=media', { headers: { Authorization: 'Bearer ' + accessToken, ...headers } })
  if (!response.ok || !response.body) throw new ApiError(response.status === 404 ? 404 : 502, 'google_drive_media_unavailable', 'This media is temporarily unavailable from Google Drive.')
  res.status(response.status)
  res.setHeader('Content-Type', data.mime_type)
  res.setHeader('Cache-Control', 'private, max-age=300')
  for (const name of ['content-length','content-range','accept-ranges']) {
    const value = response.headers.get(name)
    if (value) res.setHeader(name, value)
  }
  Readable.fromWeb(response.body as import('node:stream/web').ReadableStream).pipe(res)
})
