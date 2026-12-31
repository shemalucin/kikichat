# KikiChat AI, moderation and follow limit

## Render
1. Copy ai.js and moderation.js into the backend.
2. npm i express @supabase/supabase-js ffmpeg-static
3. app.use('/api', require('./ai').router); require('./moderation').start();
   Mount before any small global JSON body limit; CORS must allow your site and GET, POST, DELETE.
4. Environment: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GROQ_API_KEY, OPENAI_API_KEY, ADMIN_KEY
   Optional: GROQ_MODEL (openai/gpt-oss-120b), GROQ_FALLBACK_MODEL (openai/gpt-oss-20b)

## Frontend (kiki-ai.js)
mountKikiAI({ tabBar, panel, supabase, api })   // next to the Unread tab
guardAccount(supabase, user.id)                 // after sign-in
handleFollow(supabase.from('follows').insert(row), revertButton)   // in the Follow handler
The panel is shown by the AI button; hide it when another tab is chosen.

## Database
supabase/ files are ALREADY APPLIED to the live project. Commit them; do not run them again.
Chat history uses ai_companion_messages; follow log uses follow_action_events.

## Admin (header x-admin-key)
GET /api/admin/reviews, POST /api/admin/reviews/:id {decision: ban|restore, note}
POST /api/moderation/evaluate-suspension

## Limits
Audio and documents are held unscanned. Image scans cannot reliably detect child abuse material.
Edits to existing posts are not rescanned. A sleeping Render service scans nothing.
