# KikiChat Admin Control Center

Standalone React + Vite console for the existing KikiChat Express API.

## Authentication and authorization

- Sign-in uses the existing `POST /api/auth/login` endpoint. The console then verifies the session with `GET /api/admin/me` before rendering protected modules.
- It uses the existing Supabase-authenticated session and server-only Supabase admin client. No Supabase secret or password is included in this app.
- The short-lived access token is stored only in `sessionStorage`; sign-out revokes the current token through the existing auth API.
- All protected reads and mutations check administrator membership and role on the backend. The supported roles are `super_admin`, `moderator`, and `support_agent` from the existing `admin_users` table.
- There is no public administrator registration or first-admin bootstrap in this UI. An account must already be in `admin_users` or be provisioned by the backend's existing `ADMIN_EMAIL` setting.

## Existing backend modules used

The app calls existing routes for overview metrics, user pages and actions, posts, reports, AI action requests, role membership, help tickets, account recovery, announcements, platform settings, audit logs, and `/api/health`. No API keys or database credentials are sent to the browser.

AI provider telemetry, historical analytics, backup/restore, storage capacity, and SQL execution are intentionally marked unavailable because the current backend has no corresponding safe admin endpoints. The UI does not fabricate those values.

## Render deployment

The root `render.yaml` already defines a static site named `kikichat-admin`:

- Root directory: `admin`
- Build: `npm ci --include=dev && npm run build`
- Publish directory: `dist`
- SPA fallback: `/*` rewritten to `/index.html`

The admin API defaults to the public backend URL `https://kikichatbackend.onrender.com` in `src/api.ts`. If that public hostname changes, update this constant and deploy the admin site; no new environment variable is required.

## Database changes

This implementation does not add or apply migrations, SQL scripts, or new tables. It depends on the repository's existing admin and platform schema. If the existing Supabase project is restricted or its schema is unavailable, live data and protected operations remain unavailable; the console reports those API errors rather than substituting sample data.
