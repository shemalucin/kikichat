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
| Build command | `npm install --include=dev && npm run build` | `npm install --include=dev && npm run build` |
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

## 6. Cloudflare R2 (post and story photos/videos)

KikiChat keeps account data, posts, comments and media URLs in Supabase Database. New public post/story photos and videos are stored in Cloudflare R2. Private one-to-one and group-chat attachments remain in Supabase Storage so they do not become public.

1. In Cloudflare, open **R2 Object Storage** and create a **Standard** bucket, for example `kikichat-media`.
2. Create an R2 API token / S3 credentials with permission to read and write objects in this bucket. Copy the Account ID, Access Key ID and Secret Access Key. Keep the Secret Access Key only in Render; never put it in frontend code or a public repository.
3. Enable public read access for this bucket and connect a custom domain such as `media.your-domain.example` (or use the R2 public development URL for a temporary test). Set that full public base URL as `R2_PUBLIC_URL`.
4. In the bucket's **CORS** settings, allow these origins: `https://kikichat.site.je`, `https://www.kikichat.site.je`, and `http://localhost:5173`. Allow methods `GET`, `HEAD`, and `PUT`; allow header `Content-Type`; expose `ETag`; set max age to `3600`. Add the Render-hosted frontend origin too if it is used.
5. In the Render backend service, set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, and `R2_PUBLIC_URL`. Keep `R2_MAX_VIDEO_BYTES=314572800` for the 300 MB video limit, then deploy the backend.

Images are sent directly to R2 using a short-lived signed upload URL. Videos use 8 MiB multipart chunks, parallel upload, progress reporting and automatic retry for failed parts. The API verifies uploads before the public URL can be saved. Deleting a post or story also removes its own R2 object; legacy public media in Supabase Storage is cleaned up when deleted.

**Important:** Browser uploads require the R2 bucket CORS policy and a public-read domain for these public feed/story files. Do not store private chat files or secrets in this public bucket. Existing older images/videos already stored in Supabase are not bulk-moved by this code change; they remain available there until a separate verified migration is run. Configure an R2 lifecycle rule to abort incomplete multipart uploads after 7 days.

R2's current free tier includes 10 GB-month Standard storage, 1 million Class A requests and 10 million Class B requests monthly; internet egress is free. Usage above free allowances can be billed. See [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/).

