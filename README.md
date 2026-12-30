# KIKICHAT

- `frontend/`: React + Vite site. Live at https://kikichat.onrender.com
- Design system: pure black `#000000` backgrounds, pure orange `#FF8000` accent (`--accent` in `frontend/src/index.css`), white `#FFFFFF` text and icons.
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

## Help Center and KIKI AI

- The in-app Help Center (menu > Help Center) has five tabs: Questions (built-in FAQ), KIKI AI,
  Report a problem (two-step account recovery report), Track report, and Contact us (support
  tickets). The public recovery page lives at `/recover`.
- KIKI AI calls NVIDIA's chat completions API from the backend. Set `NVIDIA_API_KEY` (and
  optionally `NVIDIA_MODEL`) on the Render backend, then redeploy it so the new help routes are live.
- Apply `backend/supabase/migrations/20270137000000_help_center.sql` in the Supabase SQL Editor to
  enable support tickets and optional FAQ overrides. Account recovery reports use
  `20270136000000_account_recovery.sql` and the private `recovery-documents` bucket.
- Add every site origin that calls the API (for example your InfinityFree or Vercel domain) to
  `CLIENT_ORIGINS` in `render.yaml` / Render, otherwise the browser blocks the requests.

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

## Vercel (static frontend)

`vercel.json` in the repository root builds only the Vite frontend and publishes `frontend/dist`.
The Express backend is not part of the Vercel build — it stays on Render, and the browser reaches
it through `config.js` (`window.KIKICHAT_API_URL`). Client-side routes such as `/about`, `/privacy`
and `/recover` are rewritten to `index.html`.

## 6. InfinityFree (static frontend)

`frontend/htdocs/` is the ready-to-upload production frontend for InfinityFree. It is generated
from the Vite build and checked for missing files and broken asset paths:

```bash
cd frontend
npm run htdocs   # builds dist/ and refreshes frontend/htdocs/
```

Upload the **contents** of `frontend/htdocs/` (not the folder itself) into InfinityFree's
`htdocs/` directory using FTP or the File Manager. Upload hidden files such as `.htaccess` too —
it serves `index.html` for client-side routes like `/about`. The backend address lives in
`htdocs/config.js` and can be edited there without rebuilding. The GitHub Actions workflow
`.github/workflows/infinityfree-build.yml` runs the same script and uploads `htdocs.zip` as an
artifact.
