import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { clientKey } from '../middleware/rateLimit.js';
export const musicRouter = Router();
/** Fetches one Deezer 30-second preview for browsers that cannot download it directly. Only numeric ids, so it cannot be pointed elsewhere. */
musicRouter.get('/preview/:id', rateLimit({ windowMs: 60_000, limit: 30, keyGenerator: clientKey }), async (req, res, next) => {
    try {
        const id = String(req.params.id);
        if (!/^\d{1,15}$/.test(id))
            return void res.sendStatus(400);
        const signal = AbortSignal.timeout(10_000);
        const track = (await (await fetch(`https://api.deezer.com/track/${id}`, { signal })).json());
        const url = track.preview ? new URL(track.preview) : null;
        if (!url || url.protocol !== 'https:' || !url.hostname.endsWith('.dzcdn.net'))
            return void res.sendStatus(404);
        const audio = await fetch(url, { signal });
        if (!audio.ok)
            return void res.sendStatus(502);
        res.type('audio/mpeg').send(Buffer.from(await audio.arrayBuffer()));
    }
    catch (error) {
        next(error);
    }
});
