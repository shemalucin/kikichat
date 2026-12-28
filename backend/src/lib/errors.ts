export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message)
  }
}

/** Converts provider errors into short, safe messages for the app. */
export function fromAuthError(error: { code?: string; status?: number; message: string }): ApiError {
  switch (error.code) {
    case 'invalid_credentials':
      return invalidCredentials()
    case 'email_not_confirmed':
      return new ApiError(403, 'email_not_confirmed', 'Please verify your email address before signing in.')
    case 'user_already_exists':
    case 'email_exists':
      return emailTaken()
    case 'weak_password':
      return new ApiError(400, 'weak_password', 'Please choose a stronger password.', { password: 'This password is too weak.' })
    case 'email_address_invalid':
    case 'email_address_not_authorized':
      return new ApiError(400, 'email_rejected', 'Please check your email address and try again.', { email: 'Please enter a valid email address.' })
    case 'signup_disabled':
      return new ApiError(403, 'signup_disabled', 'New account registration is temporarily unavailable. Please try again later.')
    case 'user_banned':
      return new ApiError(403, 'user_banned', 'This account is currently unavailable. Please contact support.')
  }
  if (error.status === 429) {
    return new ApiError(429, 'rate_limited', 'You’ve tried too many times. Please wait a few minutes and try again.')
  }
  // Keep provider diagnostics in server logs only.
  console.error('Authentication provider error:', error.status, error.code, error.message)
  return new ApiError(502, 'auth_unavailable', 'Sign-in is temporarily unavailable. Please wait a moment and try again.')
}

export const invalidCredentials = () =>
  new ApiError(401, 'invalid_credentials', 'That email or username and password do not match.')

export const emailTaken = () =>
  new ApiError(409, 'email_taken', 'An account already uses this email.', { email: 'This email is already registered.' })

export const usernameTaken = () =>
  new ApiError(409, 'username_taken', 'That username is already in use.', { username: 'Please choose another username.' })
