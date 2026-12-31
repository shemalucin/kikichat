export class ApiError extends Error {
    status;
    code;
    fields;
    constructor(status, code, message, fields) {
        super(message);
        this.status = status;
        this.code = code;
        this.fields = fields;
    }
}
/** Turns a Supabase Auth error into a message that is safe and useful to show. */
export function fromAuthError(error) {
    switch (error.code) {
        case 'invalid_credentials':
            return invalidCredentials();
        case 'email_not_confirmed':
            return new ApiError(403, 'email_not_confirmed', 'Confirm your email first. Open the link we sent you, then sign in.');
        case 'user_already_exists':
        case 'email_exists':
            return emailTaken();
        case 'weak_password':
            return new ApiError(400, 'weak_password', 'Choose a stronger password.', { password: 'This password is too weak.' });
        case 'email_address_invalid':
        case 'email_address_not_authorized':
            return new ApiError(400, 'email_rejected', 'Supabase rejected this email address.', { email: 'Use a different email address.' });
        case 'signup_disabled':
            return new ApiError(403, 'signup_disabled', 'New sign-ups are turned off for this site.');
        case 'user_banned':
            return new ApiError(403, 'user_banned', 'This account is suspended.');
    }
    if (error.status === 429) {
        return new ApiError(429, 'rate_limited', 'Too many attempts. Wait a few minutes, then try again.');
    }
    console.error('Supabase Auth error:', error.status, error.code, error.message);
    return new ApiError(502, 'auth_unavailable', 'The sign-in service is not responding. Try again shortly.');
}
export const invalidCredentials = () => new ApiError(401, 'invalid_credentials', 'That email/username and password do not match.');
export const emailTaken = () => new ApiError(409, 'email_taken', 'An account already uses this email.', { email: 'This email is already registered.' });
export const usernameTaken = () => new ApiError(409, 'username_taken', 'That username is taken.', { username: 'This username is taken.' });
