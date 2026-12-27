# KikiChat Frontend

## Install

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

On Windows PowerShell, use `Copy-Item .env.example .env`.

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env`.

## Build

```bash
npm run build
npm run preview
```

The authentication screen supports email or username sign-in, signup, optional profile image upload, password confirmation, show/hide password, forgot-password reset, remember-me, Brevo-delivered email OTP verification and resend, loading states, and success/error notifications.
