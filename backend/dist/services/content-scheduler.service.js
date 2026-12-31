import { admin } from '../lib/supabase.js';
let running = false;
/** Durable rows live in Postgres. Restarting the API never loses queued content. */
export async function publishScheduledDrafts() {
    if (running)
        return;
    running = true;
    try {
        const { data, error } = await admin.rpc('claim_due_content_drafts');
        if (error)
            throw error;
        for (const draft of (data ?? [])) {
            const result = await admin.rpc('publish_content_draft', { p_id: draft.id, p_user_id: null });
            // On transport failure the claim stays publishing and is reclaimed after ten minutes.
            // The atomic RPC prevents duplicate content even if a response was lost.
            if (result.error)
                console.error('Scheduled draft RPC failed:', draft.id, result.error.message);
            else if (result.data?.status === 'failed')
                console.error('Scheduled content draft failed:', draft.id, result.data.last_error);
        }
    }
    catch (error) {
        console.error('Scheduled content worker failed:', error);
    }
    finally {
        running = false;
    }
}
