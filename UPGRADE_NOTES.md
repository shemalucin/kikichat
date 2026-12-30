# KikiChat upgrade — 30 December 2026

This is an in-place upgrade. Existing users, posts, messages, stories, media and other database records are preserved.

## Updated in this branch
- Frontend Supabase initialization reads the public project URL and publishable key from `frontend/public/config.js`, and handles missing public configuration without crashing.
- Public Supabase connection values are configured for project `nhfbhnfpkfmnrbvfmaad`. The browser key is the publishable key; no service-role key is exposed.
- Frontend safe-read retry behavior is retained.
- The Help Center remains removed, as requested; this update does not reintroduce it.
- Backend draft publishing implementation and scheduler source are already present in the repository, including atomic publication through Supabase RPCs.

## Supabase
- Applied migration `atomic_draft_publishing` to the existing KikiChat Supabase project.
- Replaced the due-draft claim function with a full-row, service-role-only claim.
- Added atomic, idempotent post/story publication and restricted direct authenticated writes to `content_drafts`.
- No tables were dropped and no user/content rows were deleted.

## Deployment notes
- This pull request is awaiting successful build/deployment checks before merge.
- The scheduled publishing worker requires an always-on Node backend. The current Render service is on the free plan, which can sleep while idle; scheduled publication can therefore be delayed until the service wakes.
- Keep backend secret environment variables in Render. Never copy the Supabase service-role key into frontend config.
- Verify sign-in, image/video draft creation, immediate publishing and scheduled publishing with real accounts after deployment.

## Verification boundary
The migration application succeeded. The supplied upgrade archive reports successful frontend/backend builds and unit/integration/browser checks on its isolated test setup. The live Vercel deployment check for this pull request is currently failing, and the local dependency install timed out before a local build could complete. Live production authentication, real uploads, timed publication after deployment and full production trigger/RLS behavior still require post-deploy verification.
