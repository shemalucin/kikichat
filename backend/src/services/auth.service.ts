import { createHmac, randomBytes, randomInt } from 'node:crypto'
import { env } from '../config/env.js'
import { ApiError, emailTaken, fromAuthError, invalidCredentials, usernameTaken } from '../lib/errors.js'
import { admin, publicClient } from '../lib/supabase.js'
import { detectImage } from '../middleware/upload.js'
import { sendPasswordResetOtp, sendSignupOtp } from './email.service.js'

const databaseError = (context: string, error: { message: string; code?: string }) => {
  console.error(`${context}:`, error.code, error.message)
  return new ApiError(503, 'database_unavailable', 'Supabase setup is incomplete. Apply all SQL migrations from backend/supabase/migrations, then restart the backend.')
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

type NewAccount = { fullName: string; username: string; email: string; dateOfBirth: string; countryOfBirth: string; region: string; password: string }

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
    email: account.email, password: account.password, email_confirm: false,
    user_metadata: { full_name: account.fullName, username: account.username },
  })
  if (error) throw fromAuthError(error)
  const user = data.user
  if (!user) throw new ApiError(502, 'signup_failed', 'Supabase did not create the account.')

  const { data: profile, error: profileError } = await admin.from('profiles').select('username').eq('id', user.id).maybeSingle()
  if (profileError || !profile) {
    await admin.auth.admin.deleteUser(user.id)
    if (profileError) throw databaseError('Profile check failed', profileError)
    throw databaseError('Profile missing after signup; profile trigger migration may be missing', { message: 'The auth user was created but the profile trigger did not create its profile.' })
  }
  if (profile.username !== account.username) {
    await admin.auth.admin.deleteUser(user.id)
    throw usernameTaken()
  }

  // Keep date of birth and location in the private settings table, never in public profiles.
  const { error: settingsError } = await admin.from('user_settings').upsert({
    user_id: user.id,
    date_of_birth: account.dateOfBirth,
    country_of_birth: account.countryOfBirth,
    region: account.region,
    onboarded: false,
  }, { onConflict: 'user_id' })
  if (settingsError) {
    await admin.auth.admin.deleteUser(user.id)
    throw databaseError('Saving signup date of birth and region failed; apply the onboarding DOB/country migration', settingsError)
  }

  let warning: string | undefined
  let avatarPath: string | undefined
  if (avatar && image) {
    try { avatarPath = await saveAvatar(user.id, avatar, image) }
    catch (uploadError) {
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

  return { verificationRequired: true, email: account.email, expiresAt: expiresAt.toISOString(), resendAfterSeconds: 60, warning }
}

async function saveAvatar(userId: string, file: Buffer, image: { extension: string; mime: string }) {
  const path = `${userId}/avatar.${image.extension}`
  const bucket = admin.storage.from('avatars')
  const { error } = await bucket.upload(path, file, { upsert: true, contentType: image.mime })
  if (error) throw error
  const { error: updateError } = await admin.from('profiles').update({ avatar_url: bucket.getPublicUrl(path).data.publicUrl }).eq('id', userId)
  if (updateError) throw updateError
  return path
}

function hashOtp(email: string, code: string) {
  return createHmac('sha256', env.OTP_HMAC_SECRET).update(`${email.trim().toLowerCase()}:${code}`).digest('hex')
}
function hashResetToken(email: string, token: string) {
  return createHmac('sha256', env.OTP_HMAC_SECRET).update(`password-reset:${email.trim().toLowerCase()}:${token}`).digest('hex')
}

async function storeOtp(userId: string, email: string, codeHash: string, expiresAt: Date) {
  const { data, error } = await admin.rpc('store_email_otp_challenge', {
    p_user_id: userId, p_email: email, p_code_hash: codeHash,
    p_expires_at: expiresAt.toISOString(), p_cooldown_seconds: 60,
  })
  if (error) throw databaseError('OTP challenge storage failed; apply the email OTP migration', error)
  return data as string
}

export async function verifySignupOtp(email: string, code: string) {
  const { data, error } = await admin.rpc('consume_email_otp_challenge', { p_email: email, p_code_hash: hashOtp(email, code) })
  if (error) throw databaseError('OTP verification failed; apply the email OTP migration', error)
  const result = Array.isArray(data) ? data[0] : null
  if (!result?.user_id) throw new ApiError(400, 'invalid_otp', 'That code is invalid. Check it and try again.')
  if (result.status === 'already_verified') throw new ApiError(409, 'already_verified', 'This signup is already verified. Sign in with your account.')
  if (result.status === 'expired') throw new ApiError(410, 'otp_expired', 'That code has expired. Please start signup again.')
  if (result.status === 'locked') throw new ApiError(429, 'otp_locked', 'Too many incorrect codes. Please start signup again.')
  if (result.status !== 'verified') throw new ApiError(400, 'invalid_otp', 'That code is invalid. Check it and try again.')

  const { data: userResult, error: userError } = await admin.auth.admin.getUserById(result.user_id)
  const user = userResult.user
  if (userError || !user?.email || user.email.toLowerCase() !== email.trim().toLowerCase()) throw new ApiError(400, 'verification_unavailable', 'This signup cannot be verified. Start registration again.')
  if (!user.email_confirmed_at) {
    const { error: confirmError } = await admin.auth.admin.updateUserById(user.id, { email_confirm: true })
    if (confirmError) throw fromAuthError(confirmError)
  }
  await provisionOwnerAdmin(user.id, user.email)
  const { data: magicLink, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email: user.email, options: { redirectTo: env.APP_URL } })
  if (linkError) throw fromAuthError(linkError)
  const { data: authData, error: verifyError } = await publicClient().auth.verifyOtp({ email: user.email, token: magicLink.properties.email_otp, type: 'magiclink' })
  if (verifyError || !authData.session) throw new ApiError(502, 'session_failed', 'Email verified, but sign-in could not be completed. Sign in with your password.')
  const { error: clearError } = await admin.rpc('clear_email_otp_challenge', { p_user_id: user.id, p_code_hash: null })
  if (clearError) console.error('Verified OTP cleanup failed:', clearError.code, clearError.message)
  return { session: toSession(authData.session) }
}

export async function login(identifier: string, password: string) {
  let email = identifier.toLowerCase()
  let userId: string | null = null
  if (!identifier.includes('@') || identifier.startsWith('@')) {
    const profile = await findProfileByUsername(identifier.replace(/^@/, ''))
    if (!profile) throw invalidCredentials()
    userId = profile.id
    const { data, error } = await admin.auth.admin.getUserById(profile.id)
    if (error || !data.user.email) throw invalidCredentials()
    email = data.user.email
  } else {
    const { data: userRows, error: lookupError } = await admin.rpc('find_password_reset_user', { p_email: email })
    if (lookupError) throw databaseError('Login account lookup failed', lookupError)
    userId = Array.isArray(userRows) ? userRows[0]?.user_id ?? null : null
  }

  if (userId) {
    const [authResult, profileResult, adminResult] = await Promise.all([
      admin.auth.admin.getUserById(userId),
      admin.from('profiles').select('account_status,suspended_until').eq('id', userId).maybeSingle(),
      admin.from('admin_users').select('user_id').eq('user_id', userId).maybeSingle(),
    ])
    if (authResult.error || profileResult.error || adminResult.error) {
      throw databaseError('Login access status lookup failed', profileResult.error ?? adminResult.error ?? authResult.error!)
    }

    const authUser = authResult.data.user
    if (!authUser) throw invalidCredentials()
    const authBanActive = Boolean(authUser.banned_until && Date.parse(authUser.banned_until) > Date.now())
    const accountStatus = profileResult.data?.account_status ?? 'active'
    const isAdminMember = Boolean(adminResult.data)

    // Older admin actions could set the Supabase Auth ban and then fail while
    // writing the profile. Convert that orphaned Auth-only ban into the
    // application suspension gate, so the user can authenticate to read the
    // notice and contact support instead of being rejected by Supabase.
    if (authBanActive && !isAdminMember && !['suspended_review', 'banned_forever'].includes(accountStatus)) {
      const startedAt = new Date()
      const { error: profileUpdateError } = await admin.from('profiles').update({
        account_status: 'suspended_review',
        suspended_until: new Date(startedAt.getTime() + 30 * 86400000).toISOString(),
        suspension_reason: 'Your account has been suspended by KikiChat administration. Sign in to review this notice and contact the Help Center if you believe this is a mistake.',
        suspension_started_at: startedAt.toISOString(),
      }).eq('id', userId)
      if (profileUpdateError) throw databaseError('Legacy suspension recovery failed', profileUpdateError)
    }

    // Suspended users must still be able to sign in to the restricted notice
    // page. Their app-level account status, not a Supabase Auth ban, blocks access.
    if (authBanActive || ['suspended_review', 'banned_forever'].includes(accountStatus) || isAdminMember) {
      const { data: cleared, error: unbanError } = await admin.auth.admin.updateUserById(userId, { ban_duration: 'none' })
      if (unbanError) throw fromAuthError(unbanError)
      if (cleared.user?.banned_until && Date.parse(cleared.user.banned_until) > Date.now()) {
        throw new ApiError(503, 'account_unlock_failed', 'Your account sign-in is still locked. Please contact KikiChat support.')
      }
    }
  }

  const { data, error } = await publicClient().auth.signInWithPassword({ email, password })
  if (error) throw fromAuthError(error)
  // Do not recreate removed administrator roles during ordinary sign-in.
  // Owner provisioning happens only during verified signup; later changes are explicit admin actions.
  return { session: toSession(data.session) }
}

export async function requestPasswordReset(email: string) {
  const genericMessage = 'If that email has an account, a reset code is on its way.'
  const { data: userRows, error: lookupError } = await admin.rpc('find_password_reset_user', { p_email: email })
  if (lookupError) throw databaseError('Password reset account lookup failed; apply the password reset OTP migration', lookupError)
  const userId = Array.isArray(userRows) ? userRows[0]?.user_id : null
  if (!userId) return { message: genericMessage }

  const code = randomInt(100_000, 1_000_000).toString()
  const codeHash = createHmac('sha256', env.OTP_HMAC_SECRET).update(`password-reset:${email.trim().toLowerCase()}:${code}`).digest('hex')
  const expiresAt = new Date(Date.now() + 10 * 60_000)
  const { data: stored, error: storeError } = await admin.rpc('store_password_reset_otp', {
    p_user_id: userId, p_email: email, p_code_hash: codeHash,
    p_expires_at: expiresAt.toISOString(), p_cooldown_seconds: 60,
  })
  if (storeError) throw databaseError('Password reset OTP storage failed; apply the password reset OTP migration', storeError)
  if (stored !== 'sent') return { message: genericMessage }

  try {
    await sendPasswordResetOtp(email, code, 600)
  } catch (error) {
    await admin.from('password_reset_otp_challenges').delete().eq('user_id', userId)
    throw error
  }
  return { message: genericMessage }
}

export async function verifyPasswordResetOtp(email: string, code: string) {
  const resetToken = randomBytes(32).toString('base64url')
  const codeHash = createHmac('sha256', env.OTP_HMAC_SECRET)
    .update(`password-reset:${email.trim().toLowerCase()}:${code}`).digest('hex')
  const { data, error } = await admin.rpc('verify_password_reset_otp', {
    p_email: email, p_code_hash: codeHash,
    p_reset_token_hash: hashResetToken(email, resetToken),
  })
  if (error) throw databaseError('Password reset OTP verification failed; apply the password reset OTP migration', error)
  const result = Array.isArray(data) ? data[0] : null
  if (result?.status === 'expired') throw new ApiError(410, 'otp_expired', 'That code has expired. Request a new password reset code.')
  if (result?.status === 'locked') throw new ApiError(429, 'otp_locked', 'Too many incorrect codes. Request a new password reset code.')
  if (result?.status !== 'verified') throw new ApiError(400, 'invalid_otp', 'That code is invalid. Check it and try again.')
  return { resetToken }
}

export async function completePasswordReset(email: string, resetToken: string, password: string) {
  const { data: userId, error } = await admin.rpc('consume_password_reset_token', {
    p_email: email, p_token_hash: hashResetToken(email, resetToken),
  })
  if (error) throw databaseError('Password reset token check failed; apply the password reset OTP migration', error)
  if (!userId) throw new ApiError(400, 'invalid_reset_token', 'Your password reset session expired. Request a new code.')
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, { password })
  if (updateError) throw fromAuthError(updateError)
  return { message: 'Your password has been changed. You can now sign in.' }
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

const toSession = (session: { access_token: string; refresh_token: string; expires_at?: number } | null) =>
  session && { access_token: session.access_token, refresh_token: session.refresh_token, expires_at: session.expires_at }

export async function refresh(refreshToken: string) {
  const { data, error } = await publicClient().auth.refreshSession({ refresh_token: refreshToken })
  if (error || !data.session) {
    const status = Number((error as { status?: number } | null)?.status)
    if (status === 402 || status >= 500) throw new ApiError(503, 'auth_unavailable', 'Authentication is temporarily unavailable. Please try again shortly.')
    throw new ApiError(401, 'session_expired', 'Your session has ended. Sign in again.')
  }
  return { session: toSession(data.session) }
}
