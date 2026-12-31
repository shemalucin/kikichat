import { Router } from 'express';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { admin } from '../lib/supabase.js';
import { ApiError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { detectImage } from '../middleware/upload.js';
import { sendRecoveryEmail } from '../services/email.service.js';
export const recoveryRouter = Router();
const BUCKET = 'recovery-documents';
const limit = (max) => rateLimit({ windowMs: 60 * 60 * 1000, limit: max, standardHeaders: 'draft-8', legacyHeaders: false });
const account = z.object({
    email: z.string().trim().toLowerCase().email().max(254),
    phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/),
    username: z.string().trim().toLowerCase().regex(/^@?[a-z0-9._]{3,30}$/).transform(v => v.replace(/^@/, '')),
    details: z.string().trim().min(30).max(2000),
});
const invalid = (error) => new ApiError(400, 'bad_request', 'Check the highlighted fields.', Object.fromEntries(error.issues.map(i => [String(i.path[0]), 'Enter a valid value.'])));
// Step 2 is only accepted with a token the server issued for these exact Step 1 answers.
const sign = (data, expires) => createHmac('sha256', process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || randomBytes(32))
    .update('recovery:' + expires + JSON.stringify(data)).digest('hex');
recoveryRouter.post('/step1', limit(20), (req, res) => {
    const parsed = account.safeParse(req.body);
    if (!parsed.success)
        throw invalid(parsed.error);
    const expires = Date.now() + 30 * 60 * 1000;
    res.json({ token: expires + '.' + sign(parsed.data, expires) });
});
const files = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 2, fields: 8, fieldSize: 4096 } })
    .fields([{ name: 'idDocument', maxCount: 1 }, { name: 'selfie', maxCount: 1 }]);
recoveryRouter.post('/submit', limit(5), files, async (req, res) => {
    const parsed = account.safeParse(req.body);
    if (!parsed.success)
        throw invalid(parsed.error);
    const [expires, mac] = String(req.body.token ?? '').split('.');
    const expected = sign(parsed.data, Number(expires));
    if (!mac || mac.length !== expected.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(expected)) || Number(expires) < Date.now())
        throw new ApiError(400, 'step1_required', 'Step 1 has expired or changed. Please complete it again.');
    if (req.body.consent !== 'yes')
        throw new ApiError(400, 'bad_request', 'Consent is required to submit identity documents.');
    const upload = req.files;
    const idFile = upload?.idDocument?.[0], selfie = upload?.selfie?.[0];
    if (!idFile || !selfie)
        throw new ApiError(400, 'bad_request', 'Upload both your ID and a photo of yourself.');
    const images = [idFile, selfie].map(f => ({ buffer: f.buffer, ...detectImage(f.buffer) }));
    const input = parsed.data;
    const reference = 'KC-' + randomBytes(6).toString('hex').toUpperCase();
    const folder = createHash('sha256').update(reference + randomBytes(16).toString('hex')).digest('hex');
    const paths = [`${folder}/id.${images[0].extension}`, `${folder}/selfie.${images[1].extension}`];
    const { data: profile } = await admin.from('profiles').select('id').eq('username', input.username).maybeSingle();
    const owner = profile ? (await admin.auth.admin.getUserById(profile.id)).data.user : null;
    for (let i = 0; i < 2; i++) {
        const { error } = await admin.storage.from(BUCKET).upload(paths[i], images[i].buffer, { contentType: images[i].mime });
        if (error) {
            await admin.storage.from(BUCKET).remove(paths);
            throw new ApiError(503, 'upload_failed', 'Your files could not be saved. Please retry.');
        }
    }
    const { error } = await admin.from('recovery_requests').insert({ ...input, reference, id_path: paths[0], selfie_path: paths[1],
        matched_user_id: profile?.id ?? null, email_matches: owner?.email?.toLowerCase() === input.email });
    if (error) {
        await admin.storage.from(BUCKET).remove(paths);
        throw new ApiError(503, 'database_error', 'Your report could not be saved. Please retry.');
    }
    const emailed = await sendRecoveryEmail(input.email, reference, 'submitted');
    res.status(201).json({ reference, emailed, minimumDays: 5 });
});
recoveryRouter.post('/status', limit(30), async (req, res) => {
    const parsed = z.object({ reference: z.string().trim().toUpperCase().max(20), email: z.string().trim().toLowerCase().email() }).safeParse(req.body);
    if (!parsed.success)
        throw new ApiError(400, 'bad_request', 'Enter your reference number and email.');
    const { data, error } = await admin.from('recovery_requests').select('reference,status,admin_note,created_at,updated_at')
        .eq('reference', parsed.data.reference).eq('email', parsed.data.email).maybeSingle();
    if (error)
        throw new ApiError(503, 'database_error', 'Status is unavailable just now.');
    if (!data)
        throw new ApiError(404, 'not_found', 'No report matches that reference and email.');
    res.json({ report: data });
});
recoveryRouter.use('/admin', requireAuth, async (req, _res, next) => {
    const { data } = await admin.from('admin_users').select('user_id').eq('user_id', req.user.id).maybeSingle();
    next(data ? undefined : new ApiError(403, 'forbidden', 'Admins only.'));
});
recoveryRouter.get('/admin', async (_req, res) => {
    const { data, error } = await admin.from('recovery_requests').select('id,reference,email,phone,username,details,email_matches,matched_user_id,status,admin_note,created_at').order('created_at', { ascending: false }).limit(200);
    if (error)
        throw new ApiError(503, 'database_error', 'Reports could not be loaded.');
    res.json({ reports: data });
});
recoveryRouter.get('/admin/:id/documents', async (req, res) => {
    const { data } = await admin.from('recovery_requests').select('id_path,selfie_path').eq('id', String(req.params.id)).maybeSingle();
    if (!data?.id_path || !data.selfie_path)
        throw new ApiError(404, 'not_found', 'Documents are no longer stored.');
    const signed = await admin.storage.from(BUCKET).createSignedUrls([data.id_path, data.selfie_path], 60);
    if (signed.error)
        throw new ApiError(503, 'storage_error', 'Documents could not be opened.');
    console.info('recovery documents viewed', { report: req.params.id, by: req.user.id });
    res.json({ idUrl: signed.data[0].signedUrl, selfieUrl: signed.data[1].signedUrl });
});
recoveryRouter.patch('/admin/:id', async (req, res) => {
    const parsed = z.object({ status: z.enum(['in_review', 'more_info', 'approved', 'rejected']), note: z.string().trim().max(1000) }).safeParse(req.body);
    if (!parsed.success)
        throw new ApiError(400, 'bad_request', 'Choose a status.');
    const { status, note } = parsed.data;
    const { data, error } = await admin.from('recovery_requests').update({ status, admin_note: note, reviewed_by: req.user.id, updated_at: new Date().toISOString() })
        .eq('id', String(req.params.id)).select('reference,email,matched_user_id,id_path,selfie_path').single();
    if (error)
        throw new ApiError(503, 'database_error', 'The report could not be updated.');
    // Keep identity documents only while a decision is pending.
    if ((status === 'approved' || status === 'rejected') && data.id_path) {
        const removed = await admin.storage.from(BUCKET).remove([data.id_path, data.selfie_path]);
        if (!removed.error)
            await admin.from('recovery_requests').update({ id_path: null, selfie_path: null }).eq('id', String(req.params.id));
    }
    let notified = false;
    if (data.matched_user_id)
        notified = !(await admin.from('notifications').insert({ recipient_id: data.matched_user_id, type: 'recovery_update', category: 'system', priority: 'high',
            title: 'Account recovery report updated', body: `Report ${data.reference} is now: ${status.replace('_', ' ')}.`, target_url: '#/help' })).error;
    const emailed = await sendRecoveryEmail(data.email, data.reference, status, note);
    res.json({ notified, emailed });
});
