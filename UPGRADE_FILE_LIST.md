# Source changes

Generated dist/htdocs output is replaced by freshly compiled output and excluded from the source list. Original source files not listed here are preserved.

## Modified
- `README.md`
- `backend/package.json`
- `backend/src/routes/content.ts`
- `backend/src/server.ts`
- `backend/src/services/content-scheduler.service.ts`
- `frontend/index.html`
- `frontend/package.json`
- `frontend/public/config.js`
- `frontend/src/App.tsx`
- `frontend/src/config.ts`
- `frontend/src/emoji/EmojiField.tsx`
- `frontend/src/emoji/EmojiPanel.tsx`
- `frontend/src/emoji/emoji.css`
- `frontend/src/lib/supabase.ts`
- `frontend/src/platform/ChatPage.tsx`
- `frontend/src/platform/Comments.tsx`
- `frontend/src/platform/DraftsPage.tsx`
- `frontend/src/platform/GroupChatPage.tsx`
- `frontend/src/platform/Platform.tsx`
- `frontend/src/platform/PostCard.tsx`
- `frontend/src/platform/ProfilePage.tsx`
- `frontend/src/platform/ReelComments.tsx`
- `frontend/src/platform/ReelViewer.tsx`
- `frontend/src/platform/chat.css`
- `frontend/src/platform/drafts.css`
- `frontend/src/platform/group-chat.css`
- `frontend/src/platform/help/HelpAi.tsx`
- `frontend/src/platform/help/HelpContact.tsx`
- `frontend/src/platform/help/HelpReport.tsx`
- `frontend/src/platform/stories/Stories.tsx`
- `frontend/src/platform/stories/StoryComments.tsx`
- `frontend/src/platform/stories/StoryStudio.tsx`
- `frontend/src/platform/stories/StoryViewer.tsx`
- `frontend/src/platform/stories/stories.css`

## Added
- `UPGRADE_NOTES.md`
- `backend/bun.lock`
- `backend/src/lib/content-drafts.ts`
- `backend/supabase/migrations/20270138000000_atomic_draft_publishing.sql`
- `backend/tests/content-drafts.test.ts`
- `backend/tests/scheduler.integration.sql`
- `frontend/bun.lock`
- `frontend/src/emoji/GifPanel.tsx`
- `frontend/src/emoji/RichText.tsx`
- `frontend/src/emoji/gifs.ts`
- `frontend/src/emoji/rich-text.ts`
- `frontend/tests/browser_check.py`
- `frontend/tests/rich-text.test.ts`
- `frontend/tests/ui.html`
- `frontend/tests/ui.tsx`
- `UPGRADE_FILE_LIST.md`
