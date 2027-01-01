# KIKICHAT

For this upgrade, start with **UPGRADE_NOTES.md** (new migration, always-on scheduling, public connection setup, verification limits and ZIP deployment instructions).

## Admin Control Center (`admin/`)

`admin/` is a standalone React + Vite application that uses the existing KikiChat Express API. It provides live
aggregate metrics, paginated user management, verification and suspension actions, post moderation, reports,
human-reviewed AI action requests, support tickets, account recovery (Super Admin only), administrator role
management, announcements, platform settings, audit logs, account password reset, and backend health. API
capabilities that do not exist in the current backend (for example AI usage telemetry, historical analytics,
backup/restore, and storage-capacity controls) are clearly marked unavailable rather than filled with mock data.

- **No database scripts or migrations were applied for this build.** The app uses the existing `admin_users`,
  `admin_audit_log`, support, report, settings, announcement, and recovery tables and API routes.
- **No new environment variables are required.** The public API URL defaults in `admin/src/api.ts` to
  `https://kikichatbackend.onrender.com`; update that code only if the existing backend hostname changes.
- **Render:** `render.yaml` already defines `kikichat-admin` as a static site rooted at `admin/`. Its build
  command runs `npm ci --include=dev && npm run build` and publishes `dist/` with an SPA rewrite.
- **Website link:** authenticated account menus open the standalone panel using the public
  `window.KIKICHAT_ADMIN_URL` value in `frontend/public/config.js`; this is a URL, not a secret or environment variable.
- **Sign-in:** the console calls the existing `/api/auth/login`, then checks `/api/admin/me` before showing any
  data. Only accounts already granted an `admin_users` role (or provisioned by the backend's existing
  `ADMIN_EMAIL` setting) can enter. The console never creates a first administrator or stores passwords; the
  access token is kept only in the current browser tab's `sessionStorage` and revoked on sign-out.
- **Server-side roles:** `super_admin`, `moderator`, and `support_agent` are enforced by backend middleware,
  not just hidden UI. The final Super Admin cannot be demoted or removed, and self-role changes are blocked.
- **Current constraints:** the existing schema has only those three roles and the current backend does not
  expose AI telemetry, time-series analytics, backup/restore, or database SQL operations. Those features need
  reviewed backend/schema work before they can be offered as real controls. No administrator password or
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

The Admin Control Center changes in this branch add no database tables and do not require a migration. It uses the existing `admin_users`, `admin_audit_log`, platform settings, content reports, support tickets and account-recovery APIs. No SQL script was applied as part of this work.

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
