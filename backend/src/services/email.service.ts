import { env } from '../config/env.js'
import { ApiError } from '../lib/errors.js'

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!)

async function sendBrevoEmail(to: string, subject: string, textContent: string, htmlContent: string) {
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
        to: [{ email: to }],
        subject,
        textContent,
        htmlContent,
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

export async function sendSignupOtp(email: string, fullName: string, code: string, ttlSeconds: number) {
  const minutes = Math.ceil(ttlSeconds / 60)
  await sendBrevoEmail(
    email,
    'Your KikiChat verification code',
    `Your KikiChat verification code is ${code}. It expires in ${minutes} minutes. If you did not request this, ignore this email.`,
    `<div style="font-family:Arial,sans-serif;background:#0b102b;color:#f4f3ff;padding:32px;border-radius:16px;max-width:520px;margin:auto"><p style="color:#FF6B00;font-weight:700">KIKICHAT</p><h1 style="font-size:24px">Verify your email</h1><p>Hello ${escapeHtml(fullName)}, enter this one-time code to finish creating your account:</p><p style="font-size:32px;font-weight:800;letter-spacing:10px;background:#171d45;padding:18px;border-radius:10px;text-align:center">${code}</p><p>This code expires in ${minutes} minutes. Do not share it with anyone.</p></div>`,
  )
}

export async function sendPasswordResetOtp(email: string, code: string, ttlSeconds: number) {
  const minutes = Math.ceil(ttlSeconds / 60)
  await sendBrevoEmail(
    email,
    'Your KikiChat password reset code',
    `Your KikiChat password reset code is ${code}. It expires in ${minutes} minutes. If you did not request a password reset, ignore this email. Never share this code.`,
    `<div style="font-family:Arial,sans-serif;background:#050505;color:#f5f5f5;padding:32px;border-radius:16px;max-width:520px;margin:auto"><p style="font-weight:800;letter-spacing:2px">KIKICHAT</p><h1 style="font-size:24px">Reset your password</h1><p>Use this one-time code to verify your email and choose a new password.</p><div style="font-size:34px;font-weight:800;letter-spacing:10px;background:#171717;padding:20px;border-radius:12px;text-align:center">${code}</div><p>This code expires in ${minutes} minutes. Do not share it with anyone.</p><p style="color:#a3a3a3;font-size:12px">If you did not request this, you can safely ignore this email.</p></div>`,
  )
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
