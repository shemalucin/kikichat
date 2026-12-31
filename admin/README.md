# KikiChat Admin Panel

A dedicated administration dashboard for KikiChat. It is a standalone React + Vite single-page app that
lives in this `admin/` folder and talks only to the existing Express API in `backend/`
(`/api/admin/auth/*` and `/api/admin/panel/*`). The Express backend uses the Supabase secret key; the
Admin Panel never holds Supabase credentials or service keys.

## Modules (15)

| Group | Module | What it does |
| --- | --- | --- |
| Overview | Dashboard & Analytics | Live totals (users, new today, online, posts, videos, stories, comments, queues), 14-day growth charts, latest signups/posts/reports |
| People | User Management | Search/filter accounts, full profile + auth info, edit profile/email, counts, violation and report history, delete with confirmation |
| People | Verification | Review verification requests, approve/reject with a note, grant or revoke blue **verified** and orange **Premium** badges |
| People | Suspensions & Bans | Suspend (1–3650 days), permanently ban, silently shadowban (content held + new content auto-held), restore accounts |
| People | Roles & Permissions | Super Admin / Moderator / Support Agent roles, add/remove admins, change roles (last Super Admin is protected) |
| Trust & Safety | Content Moderation | Posts, comments and stories: hold for review, hide (removed from public API), restore, permanently delete |
| Trust & Safety | Reports & Flags | Community reports with target preview and decisions (review, dismiss, remove content, suspend/ban author) + AI action requests |
| Trust & Safety | Trending & Algorithm | Live Trending ranking, pin/unpin posts with a duration, remove from Trending, trending hashtags |
| Trust & Safety | Security & Spam | Failed sign-in monitoring, suspicious IPs, block/unblock IPs (enforced on every API call), banned keywords (auto-hold new content), content scan |
| Operations | Support Tickets | Help Center tickets with message thread, replies, status and priority; account recovery reports with ID document links and decisions |
| Operations | Announcements | Publish/unpublish announcements and send notification broadcasts to everyone or selected user IDs (uses the existing notifications inbox) |
| Operations | Ads & Monetization | Create/review/approve/pause/end ad campaigns, serve approved campaigns via `/api/ads`, record and monitor wallet transactions, revenue and payouts |
| Platform | Platform Settings | Platform name, logo URL, brand color, support email, maintenance mode/message, registration, moderation, AI assistant, legal page overrides |
| Platform | Activity Logs | Searchable audit trail of every administrator action with details, IP address and timestamp |
| Platform | Backup & Health | Server uptime/memory/load, Supabase reachability, DB size/largest tables, recent server errors, JSON backup export |
| Platform | Account & Password | Admin's own role, permissions and password change (current password verified) |

## Authentication and security

- Sign-in uses a normal KikiChat account email + password verified by Supabase Auth, then requires a row in
  `admin_users`. Passwords are hashed by Supabase Auth and never stored or hardcoded here.
- The owner email configured as `ADMIN_EMAIL` on the backend is provisioned as **Super Admin** on its first
  admin sign-in. Everyone else is added by a Super Admin under **Roles & Permissions**.
- Access tokens live in `sessionStorage` (per browser tab) and refresh once automatically on expiry.
- Every `/api/admin/panel/*` route checks the administrator's role permission on the server
  (`backend/src/routes/admin/permissions.ts`). The legacy inline admin view on the website enforces the same
  permissions.
- Admin sign-in attempts and website sign-in failures are recorded in `login_attempts`; blocked IPs are
  refused at the API gateway.

## Required deployment steps

1. **Database:** apply `backend/supabase/migrations/20270140000000_admin_panel.sql` in the Supabase SQL Editor
   (after the earlier migrations). It adds admin roles, shadowban/suspension fields, verification requests,
   security tables, ads and wallet ledger, pin columns, audit details, default settings, comment moderation,
   content guards, the pin-aware `trending_posts`, `admin_growth_series` and `admin_database_health`.
2. **Backend:** deploy the updated `backend/` to Render (it contains the new admin API). No new environment
   variables are required; the existing `ADMIN_EMAIL` owner value is reused. CORS already allows
   `https://kikichat-admin.onrender.com` and `http://localhost:5174`.
3. **Admin Panel:** deploy this `admin/` folder as its own Render static site. `render.yaml` already contains
   the `kikichat-admin` service (`rootDir: admin`, `npm ci --include=dev && npm run build`, publish `dist`,
   rewrite all routes to `/index.html`).
4. Set the backend address in `admin/public/config.js` (`window.KIKICHAT_ADMIN_API_URL`) if your backend is
   not `https://kikichatbackend.onrender.com`. This file is runtime configuration — no rebuild needed.
5. Open the Admin Panel, sign in with the owner account, then apply the migration. Until the migration is
   applied the curated admin screens that depend on new tables will show a database error.

## Local development and UI checks

```bash
cd admin
bun install         # or npm ci
bun run dev -- --host 0.0.0.0 --port 5174
```

To preview the whole panel without Supabase or a deployed backend, run the fixture API and open the dev
server with `?api=`:

```bash
node admin/tests/mock-api.mjs          # http://localhost:10000
# then open http://localhost:5174/?api=http://localhost:10000
# demo sign-in: admin@kiki.test / Admin1234
```

`admin/tests/mock-api.mjs` is a local-only preview fixture. Production always uses the real Express API.

## Build

```bash
bun run build       # tsc -b && vite build -> admin/dist
```

`admin/package-lock.json` is committed so Render's `npm ci` works. `admin/dist`, `node_modules` and build
info files are ignored by Git.
