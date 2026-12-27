# KikiChat

KikiChat is a React + TypeScript social/chat web app with a Node.js + Express API and Supabase integration.

## Repository layout

- `frontend/` — React 19 + Vite application (deploy this folder to Vercel).
- `backend/` — Express + TypeScript API (deploy separately to a Node.js hosting service).
- `backend/supabase/migrations/` — database migrations for Supabase.
- `scripts/` — local setup helpers.

## Deploy the frontend to Vercel

1. Push this repository to GitHub.
2. In Vercel, choose **Add New → Project** and import this GitHub repository.
3. Set **Root Directory** to `frontend`.
4. Use **Vite** as the framework preset.
5. Build command: `npm run build`
6. Output directory: `dist`
7. Add these environment variables in Vercel Project Settings → Environment Variables:
   - `VITE_SUPABASE_URL` — your Supabase project URL.
   - `VITE_SUPABASE_PUBLISHABLE_KEY` — your Supabase publishable/anon key.
   - `VITE_API_URL` — the public base URL of your deployed backend, with no trailing slash.
8. Deploy.

The `frontend/vercel.json` file provides SPA fallback routing so direct navigation and page refreshes resolve through `index.html`.

## Deploy the backend separately

The API is a Node.js/Express service; it is not deployed by a frontend-only Vercel project configuration. Deploy `backend/` to a Node.js host such as Render, Railway, or another service that supports long-running Node.js processes.

Configure the backend service to use:
- Install command: `npm install`
- Build command: `npm run build`
- Start command: `npm start`
- Health endpoint: `/api/health`

Set these backend environment variables on the hosting provider (never in GitHub):
- `PORT` — usually supplied by the host; defaults to `4000`.
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY` — server-only secret; never use a `VITE_` prefix.
- `BREVO_API_KEY`
- `BREVO_SENDER_EMAIL`
- `BREVO_SENDER_NAME`
- `OTP_HMAC_SECRET` — generate a new random value of at least 32 characters.
- `OTP_TTL_SECONDS` — optional, defaults to `600`.
- `APP_URL` — your deployed frontend URL.
- `CLIENT_ORIGINS` — your deployed frontend origin.
- `TRUST_PROXY` — configure according to the hosting provider's proxy setup.

After deploying the backend, set `VITE_API_URL` in Vercel to its public base URL and redeploy the frontend.

## Run locally

Requirements: Node.js 22.12 or newer.

From the repository root:

```bash
npm run setup
npm run dev
```

Frontend: `http://localhost:5173`  
Backend health: `http://localhost:4000/api/health`

The setup script creates local `.env` files from safe `.env.example` templates if they do not already exist. Fill in the required values before starting the backend.

## Supabase database setup

Open your Supabase project → SQL Editor and apply the migration files in `backend/supabase/migrations/` in the order described in `backend/README.md` and any feature-specific notes in that file. Back up an existing production database before applying migrations.

## Environment files and security

Real `.env` files are intentionally excluded from this repository. Copy the relevant `.env.example` to `.env` locally and fill it with your own credentials.

**Important:** the original ZIP supplied for cleanup contained populated environment files. Treat every credential in that original archive as exposed: rotate/revoke the Supabase server secret and Brevo API key, and replace the OTP HMAC secret before deployment. Never commit `.env` files, service-role/secret keys, access tokens, or private API keys.

## Notes

- The frontend requires the Supabase URL and publishable key.
- Login, signup email verification, password reset, and other API-backed features require the backend to be deployed and configured.
- The backend health check verifies required Supabase tables/functions and reports missing migrations.
