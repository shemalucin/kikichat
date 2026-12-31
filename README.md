# KIKICHAT

For this upgrade, start with **UPGRADE_NOTES.md** (new migration, always-on scheduling, public connection setup, verification limits and ZIP deployment instructions).

## Admin Panel (dedicated app in `admin/`)

The platform now has a dedicated Admin Panel: a standalone React + Vite app in `admin/` that talks to the
KikiChat Express API (`/api/admin/auth/*` and `/api/admin/panel/*`). It ships 15 modules — Dashboard &
Analytics, User Management, Verification, Suspensions & Bans (suspend/ban/shadowban), Roles & Permissions
(Super Admin/Moderator/Support Agent), Content Moderation, Reports & Flags, Trending & Algorithm, Security &
Spam, Support Tickets & Recovery, Announcements & Broadcasts, Ads & Monetization, Platform Settings, Activity
Logs, and Backup & Health — plus the admin's own Account & Password page.

- **Apply `backend/supabase/migrations/20270140000000_admin_panel.sql`** in the Supabase SQL Editor before
  deploying the new backend. It adds admin roles, shadowban/suspension fields, verification requests, security
  tables, ads and wallet ledger, pin columns, audit details, default branding/policy settings, comment
  moderation, content guards (shadowbanned authors and banned keywords are held for review), pin-aware
  `trending_posts`, `admin_growth_series` and `admin_database_health`.
- **Deploy:** `render.yaml` now includes `kikichat-admin` (static site from `admin/`). Redeploy `backend/`
  with the updated code, then deploy the blueprint; set the backend URL in `admin/public/config.js` if it is
  not `https://kikichatbackend.onrender.com`. Full details are in `admin/README.md`.
- **Admin sign-in:** use a KikiChat account whose email matches the backend's `ADMIN_EMAIL` (it becomes Super
  Admin on first admin sign-in), or add any existing account under Roles & Permissions. Passwords are checked
  by Supabase Auth, never stored by the panel, and can be changed from Account & Password.
- **Frontend:** verified badges now display across the site (blue "Verified" and orange "Premium"); Settings >
  Account status lets members request verification; branding settings (name, accent color, logo favicon) are
  applied by `/api/settings/public`; and an optional "Open Admin Panel" link appears in the account menu when
  `window.KIKICHAT_ADMIN_URL` is set in `frontend/public/config.js`.
- **Not done from this workspace:** deploying to the Render account and pushing to a separate GitHub
  repository need Render/GitHub access that this v0 workspace does not have; the code is committed in the
  connected repository under `admin/` and the Render blueprint is ready. No admin password was supplied, so no
  credential was created or hardcoded.

## Creator dashboard, views and creation — latest changes

- **Apply `backend/supabase/migrations/20270139000000_unified_content_views.sql`** in the Supabase SQL Editor (after the earlier migrations). It adds one qualified-view ledger, `content_view_events`, covering posts (images, videos, songs, text, links) and stories. A view counts only for a signed-in viewer who is not the creator, only while the content exists and is visible, and at most once per viewer and item every 30 minutes. Repeat views after the cooldown count again; reach always counts distinct people. Existing `creator_view_events` and `story_views` history is backfilled once without duplicates, and deleting a post or story removes its events.
- **One recording path:** the app calls `record_content_view(content_type, content_id, source)` for posts and stories. It also keeps `post_views` (Trending) and `story_views` (seen state) in sync, and falls back to the older RPCs if this migration has not been run yet. Videos and Reels only count after 3 seconds of playback; `record_creator_view` still works for older cached clients.
- **Dashboard (`#/insights`):** rebuilt with a period switcher (7/30 days), qualified views hero with growth, unique reach, likes, comments, shares and saves, a zero-filled daily views chart, a non-overlapping "Views by content type" breakdown (Stories, Videos, Images, Songs, Text, Links), and a "Content performance" section with filters for All content / Stories / Images / Videos / Songs plus a per-item detail dialog with a 30-day chart. All numbers come from the same ledger through `creator_views_summary`, `creator_content_list` and `creator_content_detail`; old dashboard RPCs are kept as wrappers so cached clients stay consistent.
- **Songs section:** profile now has a **Songs** tab showing each song card with the song cover and the post's own image or video still. On the profile's **Images** and **Videos** tabs the floating song badge is hidden, so switching tabs never leaves the song cover on those grids. The Story studio's music list also shows track artwork. Song rows are read from the unified metrics (`kind = 'song'`), and the dashboard only shows the cover in the Songs/All sections — Images and Videos rows show their own media only.
- **Creating stories, images and videos:** the Create page now has a **Story** tab that opens the Story studio (with `#/create/story` and a Story shortcut in the home composer), alongside the existing Video, Image and Link tabs. The chosen song for an image post now lives in the Create page state and is cleared whenever the tab changes, so moving to Video or Image always starts with no leftover song artwork.
- **Checks:** `frontend/tests/insights.test.ts` covers section filtering and song-cover visibility; `frontend/tests/dashboard.html` + `dashboard.tsx` is an isolated fixture harness used to verify the dashboard, profile tabs and Create page in a browser. The SQL migration was verified in PGlite against a fixture schema (cooldown, self-views, story visibility/expiry, totals, kinds, per-item rows, legacy RPC parity, delete cleanup, idempotent backfill).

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
  The Admin Panel needs `20270140000000_admin_panel.sql`; the unified views dashboard needs `20270139000000_unified_content_views.sql`.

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
