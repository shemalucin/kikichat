import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { emailLimiter, loginLimiter, lookupLimiter, otpResendLimiter, otpVerifyLimiter, registerLimiter } from '../middleware/rateLimit.js';
import { avatarUpload } from '../middleware/upload.js';
import * as auth from '../services/auth.service.js';
import { availabilitySchema, forgotSchema, loginSchema, registerSchema, resendOtpSchema, verifyOtpSchema } from '../validation/auth.js';
export const authRouter = Router();
authRouter.get('/username-available', lookupLimiter, async (req, res) => {
    const { username } = availabilitySchema.parse(req.query);
    res.json({ available: await auth.isUsernameAvailable(username) });
});
authRouter.post('/register', registerLimiter, avatarUpload, async (req, res) => {
    const account = registerSchema.parse(req.body ?? {});
    res.status(201).json(await auth.register(account, req.file?.buffer));
});
authRouter.post('/verify-otp', otpVerifyLimiter, async (req, res) => {
    const { email, code } = verifyOtpSchema.parse(req.body ?? {});
    res.json(await auth.verifySignupOtp(email, code));
});
authRouter.post('/resend-otp', otpResendLimiter, async (req, res) => {
    const { email } = resendOtpSchema.parse(req.body ?? {});
    res.json(await auth.resendSignupOtp(email));
});
authRouter.post('/login', loginLimiter, async (req, res) => {
    const { identifier, password } = loginSchema.parse(req.body ?? {});
    res.json(await auth.login(identifier, password));
});
authRouter.post('/forgot-password', emailLimiter, async (req, res) => {
    const { email } = forgotSchema.parse(req.body ?? {});
    await auth.sendPasswordReset(email);
    res.json({ message: 'If that email has an account, a reset link is on its way.' });
});
authRouter.get('/me', requireAuth, async (req, res) => {
    const { user } = req;
    res.json({ user: { id: user.id, email: user.email }, profile: await auth.getProfile(user.id) });
});
authRouter.post('/logout', requireAuth, async (req, res) => {
    await auth.logout(req.token);
    res.status(204).end();
});
