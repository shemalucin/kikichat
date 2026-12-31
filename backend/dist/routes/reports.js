import { Router } from 'express';
import { z } from 'zod';
import { admin } from '../lib/supabase.js';
import { ApiError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { reportLimiter } from '../middleware/rateLimit.js';
export const reportsRouter = Router();
reportsRouter.use(requireAuth, reportLimiter);
const schema = z.object({
    targetType: z.enum(['post', 'comment', 'user', 'story']),
    targetId: z.string().uuid(),
    reason: z.enum(['spam', 'harassment', 'hate', 'nudity', 'violence', 'scam', 'impersonation', 'other']),
    details: z.string().trim().max(1000).default(''),
});
reportsRouter.post('/', async (req, res) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success)
        throw new ApiError(400, 'bad_request', 'Choose a valid report reason and try again.');
    const { targetType, targetId, reason, details } = parsed.data;
    const reporterId = req.user.id;
    let ownerId = null;
    let exists = false;
    if (targetType === 'post') {
        const result = await admin.from('posts').select('id,user_id').eq('id', targetId).maybeSingle();
        if (result.error)
            throw new ApiError(503, 'database_error', 'Could not check this post.');
        exists = Boolean(result.data);
        ownerId = result.data?.user_id ?? null;
    }
    else if (targetType === 'comment') {
        const result = await admin.from('comments').select('id,user_id').eq('id', targetId).maybeSingle();
        if (result.error)
            throw new ApiError(503, 'database_error', 'Could not check this comment.');
        exists = Boolean(result.data);
        ownerId = result.data?.user_id ?? null;
    }
    else if (targetType === 'story') {
        const result = await admin.from('stories').select('id,user_id').eq('id', targetId).maybeSingle();
        if (result.error)
            throw new ApiError(503, 'database_error', 'Could not check this story.');
        exists = Boolean(result.data);
        ownerId = result.data?.user_id ?? null;
    }
    else {
        const result = await admin.from('profiles').select('id').eq('id', targetId).maybeSingle();
        if (result.error)
            throw new ApiError(503, 'database_error', 'Could not check this account.');
        exists = Boolean(result.data);
        ownerId = result.data?.id ?? null;
    }
    if (!exists)
        throw new ApiError(404, 'not_found', 'The item you tried to report is no longer available.');
    if (ownerId === reporterId)
        throw new ApiError(400, 'bad_request', 'You cannot report your own content or account.');
    const { data, error } = await admin.from('content_reports')
        .insert({ reporter_id: reporterId, target_type: targetType, target_id: targetId, reason, details })
        .select('id').single();
    if (error?.code === '23505')
        throw new ApiError(409, 'duplicate_report', 'You have already reported this item. Our team will review it.');
    if (error || !data)
        throw new ApiError(503, 'database_error', 'Could not submit your report. Please try again.');
    res.status(201).json({ ok: true, reportId: data.id });
});
