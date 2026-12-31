import { Router } from 'express';
import { z } from 'zod';
import { admin } from '../lib/supabase.js';
import { requireAuth } from '../middleware/auth.js';
import { ApiError } from '../lib/errors.js';
import { validateDraft, validateSchedule } from '../lib/content-drafts.js';
export const contentRouter = Router();
contentRouter.use(requireAuth);
const mediaUrl = z.string().url().max(2048).refine(value => /^https?:\/\//i.test(value), 'Media URL must use HTTP or HTTPS');
const draftSchema = z.object({
    caption: z.string().max(5000).default(''),
    mediaType: z.enum(['text', 'image', 'video', 'link', 'voice']).default('text'),
    wallpaperId: z.string().max(80).default('black'),
    musicData: z.unknown().nullable().optional(),
    stickerData: z.unknown().nullable().optional(),
    targetType: z.enum(['post', 'story']).default('post'),
    mediaUrl: mediaUrl.nullable().optional(),
    mediaUrls: z.array(mediaUrl).max(10).optional(),
    externalUrl: z.string().url().max(2048).optional().or(z.literal('')),
    backgroundStyle: z.string().max(80).default('cyber_dark'),
    audience: z.enum(['followers', 'close_friends']).default('followers'),
    scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
});
const idSchema = z.string().uuid();
const owner = (req) => req.user.id;
const fields = 'id,caption,media_type,target_type,media_url,media_urls,external_url,background_style,audience,wallpaper_id,music_data,sticker_data,status,scheduled_at,published_post_id,published_story_id,last_error,created_at,updated_at';
contentRouter.get('/drafts', async (req, res) => {
    const { data, error } = await admin.from('content_drafts').select(fields).eq('user_id', owner(req)).order('updated_at', { ascending: false }).limit(100);
    if (error)
        throw new ApiError(500, 'database_error', 'Could not load drafts.');
    res.json({ drafts: data ?? [] });
});
contentRouter.post('/drafts', async (req, res) => {
    const parsed = draftSchema.safeParse(req.body);
    if (!parsed.success)
        throw new ApiError(400, 'bad_request', 'Invalid draft details.');
    validateDraft(parsed.data);
    const scheduledAt = parsed.data.scheduledAt ?? null;
    validateSchedule(scheduledAt);
    const input = parsed.data;
    const { data, error } = await admin.from('content_drafts').insert({
        user_id: owner(req), caption: input.caption, media_type: input.mediaType, target_type: input.targetType,
        media_url: input.mediaUrl ?? null, media_urls: input.mediaUrls ?? null, external_url: input.externalUrl || null,
        background_style: input.backgroundStyle, audience: input.audience, wallpaper_id: input.wallpaperId, music_data: input.musicData ?? null, sticker_data: input.stickerData ?? null,
        status: scheduledAt ? 'scheduled' : 'draft', scheduled_at: scheduledAt,
    }).select(fields).single();
    if (error)
        throw new ApiError(500, 'database_error', 'Could not save this draft.');
    res.status(201).json({ draft: data });
});
contentRouter.patch('/drafts/:id', async (req, res) => {
    const id = idSchema.safeParse(req.params.id), parsed = draftSchema.partial().safeParse(req.body);
    if (!id.success || !parsed.success)
        throw new ApiError(400, 'bad_request', 'Invalid draft update.');
    const input = parsed.data;
    const current = await admin.from('content_drafts').select(fields).eq('id', id.data).eq('user_id', owner(req)).in('status', ['draft', 'scheduled', 'failed']).maybeSingle();
    if (current.error)
        throw new ApiError(500, 'database_error', 'Could not read this draft.');
    if (!current.data)
        throw new ApiError(404, 'not_found', 'Draft not found.');
    const merged = { caption: input.caption ?? current.data.caption, mediaType: input.mediaType ?? current.data.media_type,
        targetType: input.targetType ?? current.data.target_type, mediaUrl: input.mediaUrl === undefined ? current.data.media_url : input.mediaUrl,
        mediaUrls: input.mediaUrls ?? current.data.media_urls ?? [], externalUrl: input.externalUrl ?? current.data.external_url ?? '',
        backgroundStyle: input.backgroundStyle ?? current.data.background_style, audience: input.audience ?? current.data.audience, wallpaperId: input.wallpaperId ?? current.data.wallpaper_id, musicData: input.musicData === undefined ? current.data.music_data : input.musicData, stickerData: input.stickerData === undefined ? current.data.sticker_data : input.stickerData };
    validateDraft(merged);
    const patch = { updated_at: new Date().toISOString() };
    if (input.caption !== undefined)
        patch.caption = input.caption;
    if (input.mediaType !== undefined)
        patch.media_type = input.mediaType;
    if (input.targetType !== undefined)
        patch.target_type = input.targetType;
    if (input.mediaUrl !== undefined)
        patch.media_url = input.mediaUrl;
    if (input.mediaUrls !== undefined)
        patch.media_urls = input.mediaUrls;
    if (input.externalUrl !== undefined)
        patch.external_url = input.externalUrl || null;
    if (input.backgroundStyle !== undefined)
        patch.background_style = input.backgroundStyle;
    if (input.audience !== undefined)
        patch.audience = input.audience;
    if (input.wallpaperId !== undefined)
        patch.wallpaper_id = input.wallpaperId;
    if (input.musicData !== undefined)
        patch.music_data = input.musicData;
    if (input.stickerData !== undefined)
        patch.sticker_data = input.stickerData;
    if (input.scheduledAt !== undefined) {
        validateSchedule(input.scheduledAt);
        patch.scheduled_at = input.scheduledAt;
        patch.status = input.scheduledAt ? 'scheduled' : 'draft';
    }
    else if (input.targetType !== undefined || input.mediaType !== undefined) {
        if (current.data.status === 'scheduled')
            patch.status = 'scheduled';
    }
    const { data, error } = await admin.from('content_drafts').update(patch).eq('id', id.data).eq('user_id', owner(req)).in('status', ['draft', 'scheduled', 'failed']).select(fields).maybeSingle();
    if (error)
        throw new ApiError(500, 'database_error', 'Could not update this draft.');
    if (!data)
        throw new ApiError(404, 'not_found', 'Draft not found.');
    res.json({ draft: data });
});
contentRouter.post('/drafts/:id/publish', async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success)
        throw new ApiError(400, 'bad_request', 'Invalid draft id.');
    const current = await admin.from('content_drafts').select('id,status').eq('id', id.data).eq('user_id', owner(req)).maybeSingle();
    if (current.error)
        throw new ApiError(500, 'database_error', 'Could not read this draft.');
    if (!current.data)
        throw new ApiError(404, 'not_found', 'Draft not found.');
    if (current.data.status === 'publishing')
        throw new ApiError(409, 'conflict', 'This draft is already being published.');
    const { data, error } = await admin.rpc('publish_content_draft', { p_id: id.data, p_user_id: owner(req) });
    if (error)
        throw new ApiError(500, 'database_error', 'Could not publish. Apply the atomic draft publishing migration and try again.');
    if (data?.status === 'failed')
        throw new ApiError(422, 'publish_failed', data.last_error || 'Publishing failed. Edit the draft and try again.');
    res.json({ draft: data });
});
contentRouter.delete('/drafts/:id', async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success)
        throw new ApiError(400, 'bad_request', 'Invalid draft id.');
    const { data, error } = await admin.from('content_drafts').delete().eq('id', id.data).eq('user_id', owner(req)).in('status', ['draft', 'scheduled', 'failed']).select('id').maybeSingle();
    if (error)
        throw new ApiError(500, 'database_error', 'Could not delete this draft.');
    if (!data)
        throw new ApiError(404, 'not_found', 'Draft not found or already published.');
    res.json({ ok: true });
});
