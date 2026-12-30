import { createHmac, randomBytes, randomInt } from 'node:crypto'
import { env } from '../config/env.js'
import { ApiError, emailTaken, fromAuthError, invalidCredentials, usernameTaken } from '../lib/errors.js'
import { admin, publicClient } from '../lib/supabase.js'
import { detectImage } from '../middleware/upload.js'
import { sendPasswordResetOtp, sendSignupOtp } from './email.service.js'

const databaseError = (context: string, error: { message: string; code?: string }) => {
  console.error(`${context}:`, error.code, error.message)
  return new ApiError(
    503,
    'database_unavailable',
    'Supabase setup is incomplete. Apply all SQL migrations from backend/supabase/migrations, then restart the backend.',
  )
}

/** Case-insensitive exact match. "_" and "%" are wildcards in ILIKE, so escape them. */
async function findProfileByUsername(username: string) {
  const pattern = username.replace(/[\\%_]/g, '\\$&')
  const { data, error } = await admin.from('profiles').select('id, username').ilike('username', pattern).limit(1)
  if (error) throw databaseError('Username lookup failed', error)
  return data[0] ?? null
}

export const isUsernameAvailable = async (username: string) => !(await findProfileByUsername(username))

async function emailExists(email: string) {
  const { data, error } = await admin.rpc('auth_email_exists', { check_email: email.trim() })
  if (error) throw databaseError('Email check failed; auth upgrade migration may be missing', error)
  return Boolean(data)
}

type NewAccount = { fullName: string; username: string; email: string; password: string }

async function provisionOwnerAdmin(userId: string, email: string) {
  if (email.toLowerCase() !== env.ADMIN_EMAIL.toLowerCase()) return
  const role = await admin.from('admin_users').upsert({ user_id: userId, role: 'super_admin' }, { onConflict: 'user_id' })
  const badge = await admin.from('verified_badges').upsert({ user_id: userId, kind: 'premium' }, { onConflict: 'user_id,kind' })
  if (role.error || badge.error) {
    console.error('Admin bootstrap failed:', role.error?.message, badge.error?.message)
    throw new ApiError(503, 'admin_setup_unavailable', 'Your account is verified, but administrator access is not ready. Please try again later.')
  }
}

export async function register(account: NewAccount, avatar?: Buffer) {
  const setting = await admin.from('platform_settings').select('value').eq('key', 'registration_enabled').maybeSingle()
  if (!setting.error && setting.data?.value === false) throw new ApiError(403, 'registration_closed', 'New registrations are temporarily disabled.')
  const image = avatar ? detectImage(avatar) : null

  if (!(await isUsernameAvailable(account.username))) throw usernameTaken()
  if (await emailExists(account.email)) throw emailTaken()

  const { data, error } = await admin.auth.admin.createUser({
    email: account.email,
    password: account.password, // hashed (bcrypt) by Supabase Auth; never stored by this server
    email_confirm: false,
    user_metadata: { full_name: account.fullName, username: account.username },
  })
  if (error) throw fromAuthError(error)
  const user = data.user
  if (!user) throw new ApiError(502, 'signup_failed', 'Supabase did not create the account.')

  const { data: profile, error: profileError } = await admin
    .from('profiles').select('username').eq('id', user.id).maybeSingle()
  if (profileError || !profile) {
    await admin.auth.admin.deleteUser(user.id)
    if (profileError) throw databaseError('Profile check failed', profileError)
    throw databaseError('Profile missing after signup; profile trigger migration may be missing', {
      message: 'The auth user was created but the profile trigger did not create its profile.',
    })
  }
  if (profile.username !== account.username) {
    await admin.auth.admin.deleteUser(user.id)
    throw usernameTaken()
  }

  let warning: string | undefined
  let avatarPath: string | undefined
  if (avatar && image) {
    try {
      avatarPath = await saveAvatar(user.id, avatar, image)
    } catch (uploadError) {
      console.error('Avatar upload failed:', uploadError)
      warning = 'Your account is pending verification, but the photo did not upload. Add it from your profile later.'
    }
  }

  const code = randomInt(100_000, 1_000_000).toString()
  const hash = hashOtp(account.email, code)
  const expiresAt = new Date(Date.now() + env.OTP_TTL_SECONDS * 1000)
  try {
    const stored = await storeOtp(user.id, account.email, hash, expiresAt)
    if (stored !== 'sent') throw new ApiError(429, 'otp_rate_limited', 'Please wait before requesting another verification code.')
    await sendSignupOtp(account.email, account.fullName, code, env.OTP_TTL_SECONDS)
  } catch (sendError) {
    await admin.rpc('clear_email_otp_challenge', { p_user_id: user.id, p_code_hash: hash })
    if (avatarPath) await admin.storage.from('avatars').remove([avatarPath])
    await admin.auth.admin.deleteUser(user.id)
    throw sendError
  }

  return {
    verificationRequired: true,
    email: account.email,
    expiresAt: expiresAt.toISOString(),
    resendAfterSeconds: 60,
    warning,
  }
}

async function saveAvatar(userId: string, file: Buffer, image: { extension: string; mime: string }) {
  const path = `${userId}/avatar.${image.extension}`
  const bucket = admin.storage.from('avatars')
  const { error } = await bucket.upload(path, file, { upsert: true, contentType: image.mime })
  if (error) throw error
  const { error: updateError } = await admin
    .from('profiles').update({ avatar_url: bucket.getPublicUrl(path).data.publicUrl }).eq('id', userId)
  if (updateError) throw updateError
  return path
}

function hashOtp(email: string, code: string) {
  return createHmac('sha256', env.OTP_HMAC_SECRET)
    .update(`${email.trim().toLowerCase()}:${code}`)
    .digest('hex')
}

async function storeOtp(userId: string, email: string, codeHash: string, expiresAt: Date) {
  const { data, error } = await admin.rpc('store_email_otp_challenge', {
    p_user_id: userId,
    p_email: email,
    p_code_hash: codeHash,
    p_expires_at: expiresAt.toISOString(),
    p_cooldown_seconds: 60,
  })
  if (error) throw databaseError('OTP challenge storage failed; apply the email OTP migration', error)
  return data as string
}

export async function resendSignupOtp(email: string) {
  const { data: userId, error: lookupError } = await admin.rpc('find_pending_email_otp_user', { p_email: email })
  if (lookupError) throw databaseError('Pending signup lookup failed; apply the email OTP migration', lookupError)
  if (!userId) return { message: 'If an unverified signup exists for that email, a new code will be sent.' }

  const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId)
  if (userError || !userData.user.email) throw new ApiError(503, 'signup_unavailable', 'Could not load the pending signup. Try again later.')
  const user = userData.user
  const userEmail = user.email
  if (!userEmail) throw new ApiError(503, 'signup_unavailable', 'Could not load the pending signup. Try again later.')
  const code = randomInt(100_000, 1_000_000).toString()
  const hash = hashOtp(userEmail, code)
  const expiresAt = new Date(Date.now() + env.OTP_TTL_SECONDS * 1000)
  const stored = await storeOtp(user.id, userEmail, hash, expiresAt)
  if (stored === 'cooldown') throw new ApiError(429, 'otp_cooldown', 'Wait 60 seconds before requesting another code.')
  if (stored === 'rate_limited') throw new ApiError(429, 'otp_rate_limited', 'Too many verification emails. Try again in about an hour.')
  if (stored !== 'sent') throw new ApiError(503, 'otp_unavailable', 'Could not prepare a verification code. Try again later.')

  try {
    await sendSignupOtp(userEmail, String(user.user_metadata.full_name || ''), code, env.OTP_TTL_SECONDS)
  } catch (sendError) {
    await admin.rpc('clear_email_otp_challenge', { p_user_id: user.id, p_code_hash: hash })
    throw sendError
  }
  return { message: `A new verification code was sent to ${userEmail}.`, expiresAt: expiresAt.toISOString() }
}

export async function verifySignupOtp(email: string, code: string) {
  const { data, error } = await admin.rpc('consume_email_otp_challenge', {
    p_email: email,
    p_code_hash: hashOtp(email, code),
  })
  if (error) throw databaseError('OTP verification failed; apply the email OTP migration', error)
  const result = Array.isArray(data) ? data[0] : null
  if (!result?.user_id) throw new ApiError(400, 'invalid_otp', 'That code is invalid. Check it and try again.')
  if (result.status === 'already_verified') throw new ApiError(409, 'already_verified', 'This signup is already verified. Sign in with your account.')
  if (result.status === 'expired') throw new ApiError(410, 'otp_expired', 'That code has expired. Request a new one.')
  if (result.status === 'locked') throw new ApiError(429, 'otp_locked', 'Too many incorrect codes. Request a new verification code.')
  if (result.status !== 'verified') throw new ApiError(400, 'invalid_otp', 'That code is invalid. Check it and try again.')

  const { data: userResult, error: userError } = await admin.auth.admin.getUserById(result.user_id)
  const user = userResult.user
  if (userError || !user?.email || user.email.toLowerCase() !== email.trim().toLowerCase()) {
    throw new ApiError(400, 'verification_unavailable', 'This signup cannot be verified. Start registration again.')
  }

  if (!user.email_confirmed_at) {
    const { error: confirmError } = await admin.auth.admin.updateUserById(user.id, { email_confirm: true })
    if (confirmError) throw fromAuthError(confirmError)
  }

  await provisionOwnerAdmin(user.id, user.email)

  const { data: magicLink, error: linkError } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email: user.email,
    options: { redirectTo: env.APP_URL },
  })
  if (linkError) throw fromAuthError(linkError)
  const { data: authData, error: verifyError } = await publicClient().auth.verifyOtp({
    email: user.email,
    token: magicLink.properties.email_otp,
    type: 'magiclink',
  })
  if (verifyError || !authData.session) {
    throw new ApiError(502, 'session_failed', 'Email verified, but sign-in could not be completed. Sign in with your password.')
  }
  const { error: clearError } = await admin.rpc('clear_email_otp_challenge', {
    p_user_id: user.id,
    p_code_hash: null,
  })
  if (clearError) console.error('Verified OTP cleanup failed:', clearError.code, clearError.message)
  return { session: toSession(authData.session) }
}

export async function login(identifier: string, password: string) {
  let email = identifier.toLowerCase()
  if (!identifier.includes('@') || identifier.startsWith('@')) {
    // Usernames are resolved to an email here, on the server. The email is never sent back
    // unless the password is correct.
    const profile = await findProfileByUsername(identifier.replace(/^@/, ''))
    if (!profile) throw invalidCredentials()
    const { data, error } = await admin.auth.admin.getUserById(profile.id)
    if (error || !data.user.email) throw invalidCredentials()
    email = data.user.email
  }
  const { data, error } = await publicClient().auth.signInWithPassword({ email, password })
  if (error) throw fromAuthError(error)
  await provisionOwnerAdmin(data.user.id, data.user.email || email)
  return { session: toSession(data.session) }
}

const genericResetMessage = 'If an account exists for that email, a password reset code has been sent.'

async function preparePasswordResetOtp(email: string, user: { user_id: string; email: string; full_name: string }) {
  const code = randomInt(100_000, 1_000_000).toString()
  const codeHash = hashOtp(email, code)
  const expiresAt = new Date(Date.now() + env.OTP_TTL_SECONDS * 1000)
  const { data: stored, error } = await admin.rpc('store_password_reset_otp', {
    p_user_id: user.user_id, p_email: email, p_code_hash: codeHash,
    p_expires_at: expiresAt.toISOString(), p_cooldown_seconds: 60,
  })
  if (error) throw databaseError('Password reset OTP storage failed; apply the Brevo password reset migration', error)
  if (stored === 'cooldown' || stored === 'rate_limited') return
  if (stored !== 'sent') throw new ApiError(503, 'otp_unavailable', 'Could not prepare a reset code. Try again later.')
  try {
    await sendPasswordResetOtp(email, user.full_name || '', code, env.OTP_TTL_SECONDS)
  } catch (sendError) {
    await admin.from('password_reset_otp_challenges').delete().eq('user_id', user.user_id).eq('code_hash', codeHash)
    throw sendError
  }
}

export async function sendPasswordReset(email: string) {
  const { data, error } = await admin.rpc('find_password_reset_user', { p_email: email })
  if (error) throw databaseError('Password reset account lookup failed', error)
  const user = Array.isArray(data) ? data[0] : null
  // Keep the response identical for known and unknown addresses to prevent account discovery.
  if (user?.user_id) await preparePasswordResetOtp(email, user)
  return { message: genericResetMessage, expiresInSeconds: env.OTP_TTL_SECONDS, resendAfterSeconds: 60 }
}

export async function resendPasswordResetOtp(email: string) {
  const { data, error } = await admin.rpc('find_password_reset_user', { p_email: email })
  if (error) throw databaseError('Password reset account lookup failed', error)
  const user = Array.isArray(data) ? data[0] : null
  if (user?.user_id) await preparePasswordResetOtp(email, user)
  return { message: genericResetMessage, expiresInSeconds: env.OTP_TTL_SECONDS, resendAfterSeconds: 60 }
}

function hashResetToken(email: string, token: string) {
  return createHmac('sha256', env.OTP_HMAC_SECRET)
    .update('password-reset:' + email.trim().toLowerCase() + ':' + token)
    .digest('hex')
}

export async function verifyPasswordResetOtp(email: string, code: string) {
  const codeHash = hashOtp(email, code)
  const { data, error } = await admin.rpc('consume_password_reset_otp', { p_email: email, p_code_hash: codeHash })
  if (error) throw databaseError('Password reset OTP verification failed', error)
  const result = Array.isArray(data) ? data[0] : null
  if (!result?.user_id || result.status !== 'verified') {
    if (result?.status === 'expired') throw new ApiError(410, 'otp_expired', 'This code has expired. Request a new one.')
    if (result?.status === 'locked') throw new ApiError(429, 'otp_locked', 'Too many incorrect codes. Request a new code.')
    if (result?.status === 'already_verified') throw new ApiError(409, 'otp_already_used', 'This code has already been used. Request a new code.')
    throw new ApiError(400, 'invalid_otp', 'That code is incorrect. Check it and try again.')
  }
  const resetToken = randomBytes(32).toString('base64url')
  const { data: saved, error: saveError } = await admin.rpc('set_password_reset_token', {
    p_user_id: result.user_id, p_code_hash: codeHash,
    p_token_hash: hashResetToken(email, resetToken),
    p_token_expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  })
  if (saveError) throw databaseError('Password reset token could not be saved', saveError)
  if (!saved) throw new ApiError(410, 'otp_expired', 'The verification code expired. Request a new one.')
  return { resetToken, expiresInSeconds: 600 }
}

export async function completePasswordReset(email: string, resetToken: string, password: string) {
  const { data: userId, error } = await admin.rpc('consume_password_reset_token', {
    p_email: email, p_token_hash: hashResetToken(email, resetToken),
  })
  if (error) throw databaseError('Password reset token check failed', error)
  if (!userId) throw new ApiError(410, 'reset_token_expired', 'Your secure reset session expired. Request a new OTP.')
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, { password })
  if (updateError) throw fromAuthError(updateError)
  return { message: 'Your KikiChat password has been changed successfully. You can now sign in.' }
}

export async function getProfile(userId: string) {
  const { data, error } = await admin.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (error) throw databaseError('Profile read failed', error)
  return data
}

/** Revokes this device's refresh token; other devices stay signed in. */
export async function logout(token: string) {
  const { error } = await admin.auth.admin.signOut(token, 'local')
  if (error && ![401, 403, 404].includes(error.status ?? 0)) throw fromAuthError(error)
}

export async function refreshSession(refreshToken: string) {
  const { data, error } = await publicClient().auth.refreshSession({ refresh_token: refreshToken })
  if (error || !data.session) throw new ApiError(401, 'session_expired', 'Your session has expired. Sign in again.')
  return { session: toSession(data.session) }
}

const toSession = (session: { access_token: string; refresh_token: string; expires_at?: number } | null) =>
  session && {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: session.expires_at,
  }
