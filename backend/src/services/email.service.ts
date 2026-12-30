import { env } from '../config/env.js'
import { ApiError } from '../lib/errors.js'

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)

export async function sendSignupOtp(email: string, fullName: string, code: string, ttlSeconds: number) {
  const minutes = Math.ceil(ttlSeconds / 60)
  let response: Response
  try {
    response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': env.BREVO_API_KEY,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: env.BREVO_SENDER_NAME, email: env.BREVO_SENDER_EMAIL },
        to: [{ email, name: fullName }],
        subject: 'Your KikiChat verification code',
        textContent: `Your KikiChat verification code is ${code}. It expires in ${minutes} minutes. If you did not request this, ignore this email.`,
        htmlContent: `
          <div style="font-family:Arial,sans-serif;background:#0b102b;color:#f4f3ff;padding:32px;border-radius:16px;max-width:520px;margin:auto">
            <p style="color:#FF6B00;font-weight:700">KIKICHAT</p>
            <h1 style="font-size:24px">Verify your email</h1>
            <p>Hello ${escapeHtml(fullName)}, enter this one-time code to finish creating your account:</p>
            <p style="font-size:32px;font-weight:800;letter-spacing:10px;background:#171d45;padding:18px;border-radius:10px;text-align:center">${code}</p>
            <p>This code expires in ${minutes} minutes. Do not share it with anyone.</p>
            <p style="color:#9ba4c7;font-size:12px">If you did not request this code, you can safely ignore this message.</p>
          </div>`,
      }),
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new ApiError(502, 'email_delivery_failed', 'Could not reach the email service. Please try again later.')
  }

  if (!response.ok) {
    console.error('Brevo email delivery failed', response.status, await response.text().catch(() => ''))
    if (response.status === 429) {
      throw new ApiError(429, 'email_rate_limited', 'Email delivery is temporarily rate-limited. Please wait before trying again.')
    }
    throw new ApiError(502, 'email_delivery_failed', 'Email delivery failed. Check that the Brevo sender is verified and try again later.')
  }
}

/** Plain-text recovery update. Returns false instead of failing the request. */
export async function sendRecoveryEmail(email: string, reference: string, status: string, note = '') {
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { accept: 'application/json', 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { name: env.BREVO_SENDER_NAME, email: env.BREVO_SENDER_EMAIL }, to: [{ email }],
        subject: `KikiChat recovery report ${reference}`,
        textContent: `Report ${reference} status: ${status.replace('_', ' ')}.\n${note}\nReviews take at least 5 days. KikiChat will never ask for your password.`,
      }),
      signal: AbortSignal.timeout(8000),
    })
    return response.ok
  } catch { return false }
}

/** Branded one-time password reset code delivered by the verified Brevo sender. */
export async function sendPasswordResetOtp(email: string, fullName: string, code: string, ttlSeconds: number) {
  const minutes = Math.ceil(ttlSeconds / 60)
  let response: Response
  try {
    response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { accept: 'application/json', 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { name: env.BREVO_SENDER_NAME, email: env.BREVO_SENDER_EMAIL },
        to: [{ email, name: fullName }],
        subject: 'Your KikiChat password reset code',
        textContent: 'Your KikiChat password reset code is ' + code + '. It expires in ' + minutes + ' minutes. If you did not request this, ignore this email. Never share this code.',
        htmlContent: '<div style="font-family:Arial,sans-serif;background:#080808;color:#f7f7f7;padding:32px;border-radius:18px;max-width:520px;margin:auto;border:1px solid #282828">' +
          '<p style="color:#ff7900;font-weight:800;letter-spacing:2px">KIKICHAT</p><div style="width:48px;height:4px;background:#ff7900;border-radius:8px"></div>' +
          '<h1 style="font-size:25px;margin:24px 0 8px">Reset your password</h1>' +
          '<p style="color:#c7c7c7;line-height:1.6">Hello ' + escapeHtml(fullName || 'there') + ', use the one-time code below to securely reset your KikiChat password.</p>' +
          '<div style="font-size:34px;font-weight:800;letter-spacing:10px;background:#171717;border:1px solid #333;padding:20px 14px;border-radius:12px;text-align:center;color:#ff8a24">' + code + '</div>' +
          '<p style="color:#c7c7c7;line-height:1.6">This code expires in <strong>' + minutes + ' minutes</strong>. You can request another code after the countdown.</p>' +
          '<p style="color:#ffbd85;font-size:13px">Security notice: KikiChat will never ask you to send your password or OTP to anyone.</p>' +
          '<p style="color:#777;font-size:12px;border-top:1px solid #292929;padding-top:16px">If you did not request a password reset, ignore this email. Your current password will remain unchanged.</p></div>',
      }),
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new ApiError(502, 'email_delivery_failed', 'Could not reach the email service. Please try again later.')
  }
  if (!response.ok) {
    console.error('Brevo password reset email failed', response.status, await response.text().catch(() => ''))
    if (response.status === 429) throw new ApiError(429, 'email_rate_limited', 'Email delivery is temporarily rate-limited. Please wait before trying again.')
    throw new ApiError(502, 'email_delivery_failed', 'Email delivery failed. Check the verified Brevo sender and try again later.')
  }
}
