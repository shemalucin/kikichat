# KikiChat Backend

The Node API uses Supabase Auth/Postgres/Storage and Brevo's transactional email API.

## Configure

1. Copy the sample: `Copy-Item .env.example .env` (PowerShell).
2. Set the Supabase URL, publishable key, and server-only secret key.
3. Revoke the Brevo key previously shared in chat. Create a replacement and set `BREVO_API_KEY`.
4. Set `BREVO_SENDER_EMAIL` to an address verified in Brevo.
5. Generate a private OTP HMAC secret with:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   Put the result in `OTP_HMAC_SECRET`. Never commit `.env` or expose server secrets as `VITE_*`.

## Database setup

In Supabase Dashboard > SQL Editor, run these migrations in order:

1. `supabase/migrations/20261225000000_init_social_platform.sql`
2. `supabase/migrations/20261225010000_auth_upgrade.sql`
3. `supabase/migrations/20261225020000_email_otp.sql`
4. `supabase/migrations/20261225030000_otp_resend_allowance.sql`

They are additive and preserve existing accounts/data. The final migration stores only HMACs of pending OTPs and exposes its RPCs to the server role only.

For posts with Audius audio, also apply `supabase/migrations/20270104000000_post_audio.sql` in the Supabase SQL Editor after the existing post migrations. It adds the audio metadata columns and asks PostgREST to reload its schema cache. If the API still reports a missing column, run `notify pgrst, 'reload schema';` in the SQL Editor and retry publishing.

## Run the API locally

```powershell
cd backend
npm install
npm start
```

`npm start` compiles the API and runs it at `http://localhost:4000`. For watch mode, run `npm run dev`. Check `http://localhost:4000/api/health`; it reports missing database migrations.

## Signup verification behavior

The server generates a six-digit code with a cryptographic random generator. It stores an HMAC hash, never the plaintext code, and enforces a 5–15 minute expiry (default 10 minutes), five verification attempts, a 60-second resend cooldown, and at most eight sends per hour per pending account. A valid code is required before Supabase confirms the email and issues a session. Brevo delivery, code verification, and resend endpoints are rate-limited.

Set `OTP_TTL_SECONDS` to a value from 300 through 900. Do not log or return the OTP or Brevo API key.
