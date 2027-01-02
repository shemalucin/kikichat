# Kiki upgrade: deployment and verification

This is an in-place upgrade of the supplied Kiki project, not a replacement application. Existing React/Vite, Express, Supabase authentication, storage, APIs, music and AI providers remain in use.

## Packages

- `kiki-full-upgraded.zip`: complete editable project source, original public media, lockfiles, deployment configuration, the new SQL migration and tests. Dependency folders and generated `dist`/`htdocs` folders are intentionally excluded. Build these from the source when deploying the Node backend.
- `kiki-htdocs-upgraded.zip`: compiled frontend files at the ZIP root. Extract its **contents** into the host's `htdocs` directory, including `.htaccess`. It is not a PHP or Node backend and does not contain database credentials or existing database records.

## Required deployment steps

1. Back up the existing database. Apply only previously unapplied original migrations, in filename order, then apply `backend/supabase/migrations/20270138000000_atomic_draft_publishing.sql`. Do not rerun setup.sql on an existing database. A new empty database needs setup.sql and any migrations not included there; the original setup.sql does not include the newer creator/draft features.
2. Deploy the updated Express backend and keep its existing private environment variables. Its worker must run on an **always-on Node host**. Static htdocs hosting alone cannot run the publishing worker. The supplied Render blueprint is unchanged and currently specifies a free backend; the original README warns that this service sleeps when idle. Move that service to an always-on configuration before relying on unattended schedules.
3. Set the website origin in backend `CLIENT_ORIGINS`. Keep or update the existing backend address in the frontend's `config.js`.
4. Set `window.KIKICHAT_SUPABASE_URL` and `window.KIKICHAT_SUPABASE_PUBLISHABLE_KEY` in public `config.js` using the existing project's **public URL and publishable/anon key**. Build-time VITE variables remain supported. Never put a service-role/secret key in the frontend. The uploaded archive did not contain these public connection values; no real connection was invented. Until configured, the frontend displays a setup notice instead of crashing.
5. Upload the htdocs ZIP contents and reload. `config.js` is intentionally network-only in the existing service worker, so public connection changes need no rebuild.
6. Sign in to your real site and verify an image/video draft, a story with stickers/music, one immediate publish, and one scheduled publish. Verify with two real accounts that another user's drafts remain inaccessible. These live checks cannot be performed here without your deployed credentials and database.

## Upgraded behavior

- Draft studio: persisted uploads, image/video previews, edit/save, immediate publishing, future-time scheduling in device time zone with UTC storage, and existing draft/scheduled/publishing/published/failed badges. Stories reject multi-image galleries.
- Publishing: full creator metadata in claims; each publication locks the draft and creates content + records completion in one Postgres transaction. Unique draft IDs and published-status checks prevent duplicate publishes. Failed inserts roll back and expose an editable failed draft. Stale in-flight rows are reclaimed after ten minutes following a crash or lost network response.
- Worker: checks every **one second** instead of the original thirty seconds, runs on startup, and uses durable database rows. It does not depend on a browser remaining open. This reduces normal scheduling delay; **exact-to-the-millisecond publication is not guaranteed**, and network delays, outages, backlogs or a sleeping host can delay publication. Due content is never deliberately published early. Stories expire 24 hours after actual publication.
- Groups: removed from global sidebar/mobile navigation and accessible from a dedicated entry within Chat. Existing group page, gifts, members, uploads and permissions are preserved, with a back-to-Chat link.
- Shared text tools: anchored in-chat GIF/emoji panel rather than a full-screen phone takeover; emoji categories/search, GIF search/categories, editorial Trending, and local recent selections. The curated GIF catalog contains **44 distinct URLs** checked for successful image/gif responses. Trending is an editorial list, not a live provider ranking. Remote GIF availability can change.
- GIFs are serialized as `![GIF](https://...)` in existing text columns, so direct/group messages, comments/replies, captions, stories and biography preserve them without new media columns. Renderers allow only HTTPS Giphy/Tenor media URLs. No HTML is interpreted.
- Six collapsible formatting buttons: bold, italic, underline, strike, code and quote. Buttons wrap on narrow screens; selected text and surrounding text are preserved. Search inputs have no insertion/formatting controls. Structured sign-in/security/URL/numeric fields keep their existing behavior; free-form authored text gets the tools.
- Phone layout fixes for composer tools, media previews, group layouts, draft actions and date inputs; viewport-aware panel placement and Escape/outside-click dismissal.

## APIs and database changes

- Added authenticated `POST /api/content/drafts/:id/publish`. Ownership is derived from the existing verified user session, not client-submitted user IDs.
- Existing draft list/create/edit/delete endpoints remain, with shared validation and explicit JSON-null preservation for music/stickers.
- SQL migration replaces `claim_due_content_drafts()` with a full-row, service-role-only claim function and adds service-role-only `publish_content_draft(uuid, uuid)`.
- Direct authenticated writes to content_drafts are revoked; the existing authenticated Express API is the writer. Owner-filtered reads remain unchanged.
- No original migration or setup history was rewritten, no live schema/data was changed here, and no database records or users were exported.

## Verification performed

- Frontend TypeScript + production Vite build: passed.
- Backend TypeScript build: passed.
- Frontend unit tests: 11 passed (six styles, preservation, GIF serialization/safety/search, search exclusion).
- Backend unit tests: 7 passed (image/video/story/voice/text/link validation and UTC scheduling).
- Real local PostgreSQL 18 integration: passed using an isolated minimal schema: image gallery + wallpaper, video publish, story music/stickers/audience/style + expiry, idempotency, future-time exclusion, ownership, UTC offsets, failure rollback + retry, stale-claim recovery, and private RPC permissions. This checks the new migration against a fixture, not your full live schema or its existing triggers.
- Chromium browser checks using actual upgraded components with isolated network responses: GIF search/insertion/preview; six formatting styles; excluded search; image/video/story draft save and image edit/publish; story scheduling with UTC payload; Groups entry in Chat; group rich messages and inline picker. No same-origin HTTP failures or page exceptions were recorded.
- Composer panel and Draft Studio had no horizontal page overflow at 320×640, 360×720, 390×844, 430×932, 844×390, 768×1024 and 1280×1800. Phone screenshots of drafts, Chat, group picker and six-style toolbar were inspected.
- htdocs generation verifies all required files and root HTML/bundled static-media references: passed.
- Live authentication, real uploads, full production RLS/trigger behavior, provider calls and timed publication on the deployed host: **not verified**. Browser tests use fixture image/video bytes, so real video playback/transcoding was not verified. Hardware phone keyboards and every app page were not audited; do not treat the viewport checks as a zero-bugs guarantee for every device.

## Reproduce checks

Use Node 22.12+ (the existing project pins the Node 22 line) and Bun.

```sh
cd frontend
bun install
bun run test
bun run build
node scripts/prepare-htdocs.mjs

cd ../backend
bun install
bun run test
bun run build
```

Original npm lockfiles remain available for the existing npm-based deployment workflows. The newly added test scripts use Bun.

The PostgreSQL fixture is `backend/tests/scheduler.integration.sql`. Run it only in a NEW EMPTY throwaway database; it creates fixture roles/tables and is not a production migration.

For browser checks, start `bun run dev --host 0.0.0.0 --port 5190` in frontend, install Python Playwright + its Chromium on your own machine if needed, then run `python3 tests/browser_check.py`. `tests/ui.html` and `tests/ui.tsx` are isolated test harnesses and are not emitted into htdocs by the production build.

## Modified and added files

The generated `UPGRADE_FILE_LIST.md` lists every changed/added source path relative to the uploaded ZIP. Generated bundles are rebuilt as a complete set; the htdocs archive includes the corresponding production output.

## Verification badges (blue and white ticks)

Deploy in this order:

1. Run `backend/supabase/migrations/20270145000000_verification_badge_tiers.sql` in the Supabase SQL Editor. Existing "verified" accounts become blue ticks.
2. Deploy the backend.
3. Deploy the website and the admin app.

Admin API (requires the `users.verify` permission: Super Admin or Moderator):

- `PUT /api/admin/users/:id/verification` with `{"tier":"blue"}` or `{"tier":"white"}` assigns or changes a tick.
- `DELETE /api/admin/users/:id/verification` revokes it.

Both return `{"userId": "...", "verification": "blue" | "white" | null}`. The admin user lists include `verification` on each account. The website reads badges from `verified_badges`, which clients cannot write to. The previous `POST /api/admin/users/:id/verify` route is removed.
