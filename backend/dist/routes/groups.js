import { Router } from 'express';
import { z } from 'zod';
import { admin } from '../lib/supabase.js';
import { ApiError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
export const groupsRouter = Router();
groupsRouter.use(requireAuth);
const createGroupSchema = z.object({
    name: z.string().trim().min(2).max(60),
    description: z.string().max(500).default(''),
    avatarUrl: z.string().max(2048).nullable().optional(),
    memberIds: z.array(z.string().uuid()).max(100).default([]),
});
groupsRouter.post('/', async (req, res) => {
    const parsed = createGroupSchema.safeParse(req.body);
    if (!parsed.success)
        throw new ApiError(400, 'bad_request', 'Check the group name, description and invited members.');
    const ownerId = req.user.id;
    const { name, description, avatarUrl } = parsed.data;
    const memberIds = [...new Set(parsed.data.memberIds)].filter(id => id !== ownerId);
    if (avatarUrl && !avatarUrl.startsWith('/group-avatars/') && !/^https:\/\//i.test(avatarUrl)) {
        throw new ApiError(400, 'bad_request', 'Choose a valid group avatar.');
    }
    const requestedIds = [ownerId, ...memberIds];
    const { data: profiles, error: profileError } = await admin
        .from('profiles').select('id').in('id', requestedIds);
    if (profileError)
        throw new ApiError(500, 'database_error', 'Could not verify the group members.');
    const validIds = new Set((profiles ?? []).map(profile => profile.id));
    if (!validIds.has(ownerId)) {
        throw new ApiError(409, 'profile_not_ready', 'Finish setting up your profile before creating a group.');
    }
    if (memberIds.some(id => !validIds.has(id))) {
        throw new ApiError(400, 'bad_request', 'One or more invited accounts are no longer available.');
    }
    // The caller's Supabase token is verified by requireAuth. The server performs
    // this narrowly-scoped multi-row create with its private service-role client,
    // while all subsequent group reads and messages remain protected by RLS.
    const { data: group, error: groupError } = await admin
        .from('chat_groups')
        .insert({ name, description, avatar_url: avatarUrl ?? null, owner_id: ownerId })
        .select('id')
        .single();
    if (groupError || !group) {
        console.error('Group creation failed:', groupError?.code, groupError?.message);
        throw new ApiError(500, 'database_error', 'Could not create this group. Please try again.');
    }
    const memberships = [
        { group_id: group.id, user_id: ownerId, role: 'owner' },
        ...memberIds.map(user_id => ({ group_id: group.id, user_id, role: 'member' })),
    ];
    const { error: membersError } = await admin.from('chat_group_members').insert(memberships);
    if (membersError) {
        console.error('Group membership creation failed:', membersError.code, membersError.message);
        const cleanup = await admin.from('chat_groups').delete().eq('id', group.id);
        if (cleanup.error)
            console.error('Could not roll back incomplete group:', cleanup.error.code, cleanup.error.message);
        throw new ApiError(500, 'database_error', 'The group could not be initialized. Please try again.');
    }
    res.status(201).json({ groupId: group.id });
});
