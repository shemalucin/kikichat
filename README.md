# KIKICHAT

- `frontend/`: React + Vite site. Live at https://kikichat.onrender.com
- `backend/`: Express API. Live at https://kikichatbackend.onrender.com
- `backend/supabase/`: database SQL (Supabase)
- `render.yaml`: Render settings for both services

The browser talks to the backend for sign-up and sign-in, and directly to Supabase for
posts, chat, stories and uploads. The backend uses Supabase with the secret key.

## 1. Database (Supabase Dashboard)

Back up first. Open **SQL Editor**.
- New, empty project: run `backend/supabase/setup.sql` once.
- Existing project: run only the files in `backend/supabase/migrations/` you have not run yet, in name order.

Under **Authentication > URL Configuration**:
- Site URL: `https://kikichat.onrender.com`
- Redirect URLs: `https://kikichat.onrender.com/**`

Under **Authentication > Emails > SMTP Settings**, set up your own SMTP (used for password reset emails).

## 2. Brevo (sign-up codes)

- Create an **API key** (starts with `xkeysib-`). An SMTP key (`xsmtpsib-`) will not work.
- Verify the sender address in `BREVO_SENDER_EMAIL`.
- If Brevo blocks unknown IP addresses on your account, allow Render's or turn that off.

## 3. GitHub

Put the **contents of this folder** at the top of a repository (`render.yaml` must be in the root).

## 4. Render

**New > Blueprint**, pick the repository, and enter the secret values when asked.

If you create the services by hand instead:

| | Backend (Web Service) | Frontend (Static Site) |
| --- | --- | --- |
| Name | `kikichatbackend` | `kikichat` |
| Root directory | `backend` | `frontend` |
| Build command | `npm ci --include=dev && npm run build` | `npm ci --include=dev && npm run build` |
| Start / publish | `npm start` | `dist` |
| Environment | every entry in `render.yaml` | `NODE_VERSION=22` |
| Health check path | `/healthz` | |

For the static site also add a rewrite from `/*` to `/index.html`.

## 5. Check

1. https://kikichatbackend.onrender.com/api/health shows `{"status":"ok"}`. If not, it names the problem.
2. Open https://kikichat.onrender.com, sign up, enter the emailed code, post, and send a chat message.

On the free plan the backend sleeps when idle, so the first request can take about a minute.

If Render gives you different addresses, change `APP_URL` and `CLIENT_ORIGINS` in `render.yaml`,
`VITE_API_URL` in `frontend/.env.production`, and the Supabase URLs above.
