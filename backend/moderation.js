// Moderation worker.  require('./moderation').start()
const { createClient } = require('@supabase/supabase-js');
const { execFile } = require('child_process');
const { promisify } = require('util');
const fs = require('fs/promises'), os = require('os'), path = require('path');
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const must = r => { if (r.error) throw r.error; return r.data; };

async function moderate(input) {
  const r = await fetch('https://api.openai.com/v1/moderations', {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'omni-moderation-latest', input })
  });
  if (!r.ok) throw new Error(`moderation ${r.status}`);
  const { categories: c, category_scores: s } = (await r.json()).results[0];
  // High thresholds to limit false strikes. Self-harm never earns a strike.
  const hit = ['sexual/minors', 'sexual', 'harassment/threatening', 'hate/threatening', 'hate', 'violence/graphic']
    .find(k => c[k] && (k === 'sexual/minors' || s[k] > 0.7));
  return { flagged: !!hit, category: hit, score: s[hit],
    selfHarm: c['self-harm'] || c['self-harm/intent'] || c['self-harm/instructions'] };
}
const moderateText = t => moderate(t);
const image = (buf, type) => moderate([{ type: 'image_url', image_url: { url: `data:${type};base64,${buf.toString('base64')}` } }]);

async function video(buf) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kk-'));
  try {
    await fs.writeFile(path.join(dir, 'in'), buf);
    await promisify(execFile)(require('ffmpeg-static'), ['-i', path.join(dir, 'in'), '-vf', 'fps=1/3,scale=512:-2', '-frames:v', '20', path.join(dir, 'f%02d.jpg')], { timeout: 30000 });
    const frames = (await fs.readdir(dir)).filter(f => f.endsWith('.jpg'));
    if (!frames.length) throw new Error('no frames');
    for (const f of frames) {
      const v = await image(await fs.readFile(path.join(dir, f)), 'image/jpeg');
      if (v.flagged) return v;
    }
    return { flagged: false };
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

const BUCKET = { messages: 'chat-attachments', posts: 'post-media', post_media: 'post-media', stories: 'stories-media' };
function locate(table, url) {
  const m = url.match(/\/object\/(?:public|sign)\/([^/]+)\/([^?]+)/);
  return m ? { bucket: m[1], file: decodeURIComponent(m[2]) } : /^https?:/.test(url) ? null : { bucket: BUCKET[table], file: url };
}

async function handle(job) {
  const p = job.payload, files = [];
  let bad = null, unscanned = false;
  if (p.content) { const v = await moderate(p.content); if (v.flagged) bad = v; }
  for (const url of [...new Set([p.media_url, ...(p.media_urls || [])].filter(Boolean))]) {
    const loc = locate(job.source_table, url);
    if (!loc) { unscanned = true; continue; }
    const blob = must(await db.storage.from(loc.bucket).download(loc.file));
    const buf = Buffer.from(await blob.arrayBuffer());
    files.push({ ...loc, buf, type: blob.type });
    if (bad) continue;
    let v = null;
    if (blob.type.startsWith('image/')) v = await image(buf, blob.type);
    else if (blob.type.startsWith('video/')) v = await video(buf);
    else unscanned = true;
    if (v?.flagged) bad = v;
  }
  const status = bad ? 'removed' : unscanned ? 'review' : 'approved';
  must(await db.from(job.source_table).update({ moderation_status: status }).eq('id', job.source_id));
  if (bad) {
    for (const f of files) { // keep a private copy for review, remove the public one
      must(await db.storage.from('quarantine').upload(`${job.id}/${f.file}`, f.buf, { contentType: f.type, upsert: true }));
      must(await db.storage.from(f.bucket).remove([f.file]));
    }
    if (job.user_id) must(await db.rpc('record_violation', { p_user: job.user_id, p_category: bad.category,
      p_severity: bad.category === 'sexual/minors' ? 'critical' : bad.score > 0.9 ? 'high' : 'medium', p_summary: 'Automated detection',
      p_table: job.source_table, p_source: job.source_id }));
  }
  must(await db.from('moderation_logs').insert({ user_id: job.user_id, event_type: job.event_type, source_table: job.source_table,
    source_id: job.source_id, decision: status, confidence: bad?.score ?? null, model: 'omni-moderation-latest' }));
}

async function tick() {
  const jobs = must(await db.rpc('claim_moderation_jobs', { p_limit: 4 }));
  await Promise.all(jobs.map(async job => {
    let status = 'done';
    try { await handle(job); } catch (e) { status = 'failed'; console.error('job', job.id, e.message); }
    must(await db.from('moderation_queue').update({ status }).eq('id', job.id));
  }));
}
function start() {
  const loop = () => tick().catch(e => console.error(e.message)).finally(() => setTimeout(loop, 1500));
  loop();
  const review = () => db.rpc('evaluate_suspensions').then(r => r.error && console.error(r.error.message));
  review(); setInterval(review, 3600000);
}
const moderateImage = image;
module.exports = { db, moderateText, moderateImage, start };
