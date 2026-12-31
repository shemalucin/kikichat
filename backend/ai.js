// Express router: AI companion + admin review.  app.use('/api', require('./ai').router)
const express = require('express');
const { db, moderateText, moderateImage } = require('./moderation');
const router = express.Router();
// Per route, so other /api routes keep their own body limits.
const small = express.json({ limit: '32kb' }), big = express.json({ limit: '7mb' });
const must = r => { if (r.error) throw r.error; return r.data; };
const wrap = fn => (req, res) => fn(req, res).catch(e => {
  console.error(e.message);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});
const auth = (req, res, next) => (async () => {
  const { data } = await db.auth.getUser((req.headers.authorization || '').replace('Bearer ', ''));
  if (!data?.user) return res.status(401).json({ error: 'Please sign in again.' });
  const p = must(await db.from('profiles').select('account_status').eq('id', data.user.id).single());
  if (p.account_status !== 'active') return res.status(403).json({ error: 'account_not_active' });
  req.uid = data.user.id;
  next();
})().catch(() => res.status(500).json({ error: 'Please try again.' }));

const signed = async f => f ? (await db.storage.from('ai-companion-avatars').createSignedUrl(f, 3600)).data?.signedUrl : null;
router.get('/ai/companion', auth, wrap(async (req, res) => {
  const companion = must(await db.from('user_ai_companions').select('*').eq('user_id', req.uid).maybeSingle());
  if (companion) companion.avatar = await signed(companion.avatar_url);
  const messages = must(await db.from('ai_companion_messages').select('role,content,created_at')
    .eq('user_id', req.uid).order('created_at', { ascending: false }).limit(50)).reverse();
  res.json({ companion, messages });
}));

// Create, or edit name/photo.
router.post('/ai/companion', auth, big, wrap(async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (name.length < 2 || name.length > 30) return res.status(400).json({ error: 'Choose a name of 2–30 characters.' });
  if ((await moderateText(name)).flagged) return res.status(400).json({ error: 'Please choose another name.' });
  const row = { user_id: req.uid, ai_name: name, updated_at: new Date().toISOString() };
  if (['nova', 'orbit', 'aurora', 'luna'].includes(req.body.preset)) Object.assign(row, { avatar_preset: req.body.preset, avatar_url: null });
  if (req.body.photo) {
    const m = String(req.body.photo).match(/^data:(image\/(png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
    const buf = m && Buffer.from(m[3], 'base64');
    if (!buf || buf.length > 5 * 1024 * 1024) return res.status(400).json({ error: 'Use a PNG, JPG or WebP under 5 MB.' });
    if ((await moderateImage(buf, m[1])).flagged) return res.status(400).json({ error: 'That photo is not allowed.' });
    row.avatar_url = `${req.uid}/avatar-${Date.now()}.${m[2]}`;
    must(await db.storage.from('ai-companion-avatars').upload(row.avatar_url, buf, { contentType: m[1] }));
  }
  must(await db.from('user_ai_companions').upsert(row));
  res.json({ ok: true });
}));

router.delete('/ai/messages', auth, wrap(async (req, res) => {
  must(await db.from('ai_companion_messages').delete().eq('user_id', req.uid));
  res.json({ ok: true });
}));

const last = new Map();
router.post('/ai/companion-chat', auth, small, wrap(async (req, res) => {
  const text = String(req.body.message || '').trim().slice(0, 2000);
  if (!text) return res.status(400).json({ error: 'Type a message first.' });
  if (Date.now() - (last.get(req.uid) || 0) < 3000) return res.status(429).json({ error: 'Slow down a little.' });
  last.set(req.uid, Date.now());
  const c = must(await db.from('user_ai_companions').select('ai_name').eq('user_id', req.uid).single());
  const check = await moderateText(text);
  let reply;
  if (check.selfHarm) {
    reply = 'I’m really glad you told me. You deserve support from a person right now. Please reach out to someone you trust, or contact local emergency services if you might be in danger. Are you safe at this moment?';
  } else if (check.flagged) {
    reply = 'I can’t help with that. Let’s talk about something else.';
  } else {
    const history = must(await db.from('ai_companion_messages').select('role,content')
      .eq('user_id', req.uid).order('created_at', { ascending: false }).limit(14)).reverse();
    const messages = [
      { role: 'system', content: `You are ${JSON.stringify(c.ai_name)}, a warm, intelligent, helpful AI companion in KikiChat. You are an AI; say so if asked. Users may be teenagers: no romantic or sexual roleplay. If someone mentions self-harm or danger, urge them to reach a trusted person or emergency services. Reply in the language the user writes in (English or Kinyarwanda). Be brief.` },
      ...history.map(({ role, content }) => ({ role, content })), { role: 'user', content: text }];
    // Two Groq models: the second is used if the first fails.
    for (const model of [process.env.GROQ_MODEL || 'openai/gpt-oss-120b', process.env.GROQ_FALLBACK_MODEL || 'openai/gpt-oss-20b']) {
      try {
        const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST', signal: AbortSignal.timeout(15000),
          headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, messages, max_completion_tokens: 2000, reasoning_effort: 'low' })
        });
        if (!r.ok) throw new Error(`groq ${r.status}`);
        reply = (await r.json()).choices[0].message.content?.slice(0, 8000);
        if (reply) break;
      } catch (e) { console.error(model, e.message); }
    }
    if (!reply) return res.status(503).json({ error: 'Your companion is busy. Try again shortly.' });
  }
  const now = Date.now();
  must(await db.from('ai_companion_messages').insert([
    { user_id: req.uid, role: 'user', content: text, created_at: new Date(now).toISOString() },
    { user_id: req.uid, role: 'assistant', content: reply, created_at: new Date(now + 1).toISOString() }]));
  res.json({ reply });
}));

// Human review. Send header x-admin-key.
const admin = (req, res, next) => process.env.ADMIN_KEY && req.headers['x-admin-key'] === process.env.ADMIN_KEY
  ? next() : res.status(403).end();
router.get('/admin/reviews', admin, wrap(async (req, res) => {
  res.json(must(await db.from('profiles').select('id,username,suspended_until,user_violations!user_violations_user_id_fkey(category,severity,summary,created_at)')
    .eq('account_status', 'suspended_review').order('suspended_until')));
}));
router.post('/admin/reviews/:id', admin, small, wrap(async (req, res) => {
  if (!['ban', 'restore'].includes(req.body.decision)) return res.status(400).json({ error: 'decision: ban or restore' });
  must(await db.rpc('review_suspension', { p_user: req.params.id, p_ban: req.body.decision === 'ban', p_note: String(req.body.note || '') }));
  res.json({ ok: true });
}));
router.post('/moderation/evaluate-suspension', admin, wrap(async (req, res) => {
  res.json({ restored: must(await db.rpc('evaluate_suspensions')) });
}));
module.exports = { router };
