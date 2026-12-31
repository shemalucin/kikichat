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
export async function sendAppealEmail(email: string, reference: string, status: string, response = '') {
  const outcome: Record<string, string> = {
    approved: 'Your appeal was approved and your account access has been restored. You can sign in again.',
    rejected: 'Your appeal was reviewed and the restriction on your account remains in place.',
    more_info: 'We need more information to finish reviewing your appeal. You can reply by submitting an update on the appeal page.',
  }
  try {
    const result = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { accept: 'application/json', 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { name: env.BREVO_SENDER_NAME, email: env.BREVO_SENDER_EMAIL }, to: [{ email }],
        subject: `KikiChat account appeal ${reference}`,
        textContent: `${outcome[status] ?? `Appeal ${reference} status: ${status.replace('_', ' ')}.`}\n${response ? `\nMessage from the KikiChat team:\n${response}\n` : ''}\nTrack your appeal at ${env.APP_URL.replace(/\/+$/, '')}/appeal with reference ${reference}. KikiChat will never ask for your password.`,
      }),
      signal: AbortSignal.timeout(8000),
    })
    return result.ok
  } catch { return false }
}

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
