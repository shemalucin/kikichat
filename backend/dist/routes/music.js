import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { clientKey } from '../middleware/rateLimit.js';
export const musicRouter = Router();
const cache = new Map();
const CACHE_TTL = 5 * 60_000;
function cached(key) {
    const item = cache.get(key);
    if (!item || item.expires < Date.now()) {
        cache.delete(key);
        return undefined;
    }
    return item.value;
}
function store(key, value) {
    if (cache.size > 500)
        for (const [k, v] of cache)
            if (v.expires < Date.now())
                cache.delete(k);
    cache.set(key, { value, expires: Date.now() + CACHE_TTL });
    return value;
}
const musicLimit = rateLimit({ windowMs: 60_000, limit: 60, keyGenerator: clientKey });
/** Deezer has no browser CORS headers. Keep catalogue requests server-side and cache successes. */
musicRouter.get('/search', musicLimit, async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    const index = Math.max(0, Math.min(1000, Number(req.query.index) || 0));
    const endpoint = q ? 'search' : 'chart/0/tracks';
    const key = `deezer:${endpoint}:${q.toLowerCase()}:${index}`;
    const hit = cached(key);
    if (hit)
        return res.json(hit);
    try {
        const url = new URL(`https://api.deezer.com/${endpoint}`);
        url.searchParams.set('limit', '25');
        url.searchParams.set('index', String(index));
        if (q)
            url.searchParams.set('q', q);
        const response = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'Accept': 'application/json' } });
        if (!response.ok)
            return res.status(502).json({ message: 'Music search is temporarily unavailable.' });
        const payload = await response.json();
        if (payload.error || !Array.isArray(payload.data))
            return res.status(502).json({ message: payload.error?.message || 'Music provider returned an invalid response.' });
        return res.json(store(key, payload));
    }
    catch {
        const stale = cache.get(key)?.value;
        if (stale)
            return res.json(stale);
        return res.status(504).json({ message: 'Music search timed out. Please try again.' });
    }
});
/** Lyrics lookup uses LRCLIB's public metadata endpoint; absent lyrics are a normal empty result. */
musicRouter.get('/lyrics', musicLimit, async (req, res) => {
    const title = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 160) : '';
    const artist = typeof req.query.artist === 'string' ? req.query.artist.trim().slice(0, 160) : '';
    const duration = Math.max(0, Math.min(3600, Number(req.query.duration) || 0));
    if (!title || !artist)
        return res.status(400).json({ message: 'Song title and artist are required.' });
    const key = `lyrics:${title.toLowerCase()}:${artist.toLowerCase()}:${Math.round(duration)}`;
    const hit = cached(key);
    if (hit)
        return res.json(hit);
    try {
        const url = new URL('https://lrclib.net/api/get');
        url.searchParams.set('track_name', title);
        url.searchParams.set('artist_name', artist);
        if (duration)
            url.searchParams.set('duration', String(Math.round(duration)));
        const response = await fetch(url, {
            signal: AbortSignal.timeout(7000),
            headers: { 'Accept': 'application/json', 'User-Agent': 'KikiChat/1.0 (https://kikichat.site.je)', 'Lrclib-Client': 'KikiChat/1.0' },
        });
        if (response.status === 404)
            return res.json(store(key, { available: false, plainLyrics: null, syncedLyrics: null }));
        if (response.status === 429)
            return res.status(429).json({ message: 'Lyrics are being requested too quickly. Try again shortly.' });
        if (!response.ok)
            return res.status(502).json({ message: 'Lyrics are temporarily unavailable.' });
        const data = await response.json();
        return res.json(store(key, { available: Boolean(data.plainLyrics || data.syncedLyrics), plainLyrics: data.plainLyrics || null, syncedLyrics: data.syncedLyrics || null, instrumental: Boolean(data.instrumental) }));
    }
    catch {
        return res.status(504).json({ message: 'Lyrics lookup timed out.' });
    }
});
/** Fetches one Deezer 30-second preview for browsers that cannot download it directly. */
musicRouter.get('/preview/:id', rateLimit({ windowMs: 60_000, limit: 30, keyGenerator: clientKey }), async (req, res, next) => {
    try {
        const id = String(req.params.id);
        if (!/^\d{1,15}$/.test(id))
            return void res.sendStatus(400);
        const signal = AbortSignal.timeout(10_000);
        const response = await fetch(`https://api.deezer.com/track/${id}`, { signal });
        if (!response.ok)
            return void res.sendStatus(502);
        const track = await response.json();
        const url = track.preview ? new URL(track.preview) : null;
        if (track.error || !url || url.protocol !== 'https:' || !url.hostname.endsWith('.dzcdn.net'))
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
