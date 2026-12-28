import { execFile } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { admin } from '../lib/supabase.js'

type Job = { id: number; event_type: string; source_table: string; source_id: string; user_id: string | null; payload: Record<string, any> }
type Verdict = { flagged: boolean; category?: string; score?: number }
const ffmpeg = createRequire(import.meta.url)('ffmpeg-static') as string
const must = <T>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data }

export async function moderate(input: unknown): Promise<Verdict> {
  const key = process.env.OPENAI_API_KEY
  if (!key) throw new Error('OPENAI_API_KEY is not set')
  const r = await fetch('https://api.openai.com/v1/moderations', {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'omni-moderation-latest', input }),
  })
  if (!r.ok) throw new Error(`moderation ${r.status}`)
  const { categories: c, category_scores: s } = ((await r.json()) as any).results[0]
  // High thresholds limit false strikes. Self-harm never earns a strike.
  const category = ['sexual/minors', 'sexual', 'harassment/threatening', 'hate/threatening', 'hate', 'violence/graphic']
    .find((k) => c[k] && (k === 'sexual/minors' || s[k] > 0.7))
  return { flagged: Boolean(category), category, score: category ? s[category] : 0 }
}
const image = (buf: Buffer, type: string) => moderate([{ type: 'image_url', image_url: { url: `data:${type};base64,${buf.toString('base64')}` } }])

async function video(buf: Buffer): Promise<Verdict> {
  const dir = await mkdtemp(join(tmpdir(), 'kk-'))
  try {
    await writeFile(join(dir, 'in'), buf)
    await promisify(execFile)(ffmpeg, ['-i', join(dir, 'in'), '-vf', 'fps=1/3,scale=512:-2', '-frames:v', '20', join(dir, 'f%02d.jpg')], { timeout: 30000 })
    const frames = (await readdir(dir)).filter((f) => f.endsWith('.jpg'))
    if (!frames.length) throw new Error('no video frames')
    for (const f of frames) {
      const v = await image(await readFile(join(dir, f)), 'image/jpeg')
      if (v.flagged) return v
    }
    return { flagged: false }
  } finally { await rm(dir, { recursive: true, force: true }) }
}

const buckets: Record<string, string> = { messages: 'chat-attachments', stories: 'stories-media', posts: 'post-media', post_media: 'post-media' }
function locate(table: string, url: string) {
  const m = url.match(/\/object\/(?:public|sign|authenticated)\/([^/]+)\/([^?]+)/)
  if (m) return { bucket: m[1]!, path: decodeURIComponent(m[2]!) }
  return /^https?:/i.test(url) ? null : { bucket: buckets[table]!, path: url }
}

async function handle(job: Job) {
  const p = job.payload, files: { bucket: string; path: string; buf: Buffer; type: string }[] = []
  let bad: Verdict | null = null, unscanned = false
  if (p.content) { const v = await moderate(p.content); if (v.flagged) bad = v }
  for (const url of new Set<string>([p.media_url, ...(p.media_urls || [])].filter(Boolean))) {
    const at = locate(job.source_table, url)
    if (!at) { unscanned = true; continue }
    const blob = must(await admin.storage.from(at.bucket).download(at.path))!
    const buf = Buffer.from(await blob.arrayBuffer())
    files.push({ ...at, buf, type: blob.type })
    if (bad) continue
    let v: Verdict | null = null
    if (blob.type.startsWith('image/')) v = await image(buf, blob.type)
    else if (blob.type.startsWith('video/')) v = await video(buf)
    else unscanned = true
    if (v?.flagged) bad = v
  }
  const status = bad ? 'removed' : unscanned ? 'review' : 'approved'
  must(await admin.from(job.source_table).update({ moderation_status: status }).eq('id', job.source_id))
  if (bad) {
    for (const f of files) { // private copy for review, public copy removed
      must(await admin.storage.from('quarantine').upload(`${job.id}/${f.path}`, f.buf, { contentType: f.type, upsert: true }))
      must(await admin.storage.from(f.bucket).remove([f.path]))
    }
    if (job.user_id) must(await admin.rpc('record_violation', {
      p_user: job.user_id, p_category: bad.category,
      p_severity: bad.category === 'sexual/minors' ? 'critical' : (bad.score ?? 0) > 0.9 ? 'high' : 'medium',
      p_summary: 'Automated detection', p_table: job.source_table, p_source: job.source_id,
    }))
  }
  must(await admin.from('moderation_logs').insert({ user_id: job.user_id, event_type: job.event_type, source_table: job.source_table,
    source_id: job.source_id, decision: status, confidence: bad?.score ?? null, model: 'omni-moderation-latest' }))
}

let busy = false, reviewedAt = 0, moderationSettingCheckedAt = 0, moderationEnabled = true
export async function runModerationBatch() {
  if (busy || !process.env.OPENAI_API_KEY) return
  if (Date.now() - moderationSettingCheckedAt > 30_000) {
    moderationSettingCheckedAt = Date.now()
    const setting = await admin.from('platform_settings').select('value').eq('key', 'content_moderation_enabled').maybeSingle()
    if (!setting.error && setting.data) moderationEnabled = setting.data.value !== false
  }
  if (!moderationEnabled) return
  busy = true
  try {
    if (Date.now() - reviewedAt > 3_600_000) { reviewedAt = Date.now(); must(await admin.rpc('evaluate_suspensions')) }
    for (const job of (must(await admin.rpc('claim_moderation_jobs', { p_limit: 3 })) ?? []) as Job[]) {
      let status = 'done'
      try { await handle(job) } catch (error) { status = 'failed'; console.error('moderation job', job.id, error) }
      must(await admin.from('moderation_queue').update({ status }).eq('id', job.id))
    }
  } catch (error) { console.error('moderation', error) } finally { busy = false }
}
