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

googleDriveRouter.use(requireAuth)

googleDriveRouter.get('/status', async (req, res) => {
  const { data, error } = await admin.from('google_drive_connections')
    .select('google_email,connected_at').eq('user_id', owner(req)).maybeSingle()
  if (error) throw new ApiError(500, 'database_error', 'Could not check your Google Drive connection.')
  res.json({ connected: Boolean(data), email: data?.google_email ?? null, connectedAt: data?.connected_at ?? null })
})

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
