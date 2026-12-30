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
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured for content moderation.')
  const parts: any[] = []
  if (typeof input === 'string') parts.push({ text: input })
  else if (Array.isArray(input)) for (const item of input as any[]) {
    const url = item?.image_url?.url
    const match = typeof url === 'string' ? url.match(/^data:([^;]+);base64,(.+)$/) : null
    if (match) parts.push({ inline_data: { mime_type: match[1], data: match[2] } })
    else if (typeof item?.text === 'string') parts.push({ text: item.text })
  }
  if (!parts.length) return { flagged: false, category: 'none', score: 0 }
  parts.unshift({ text: 'You are a strict content-safety classifier for a social platform used by teenagers. Examine the supplied text and images only. Return only JSON with keys flagged (boolean), category (one of sexual/minors, sexual, harassment/threatening, hate/threatening, hate, violence/graphic, self-harm, none, review), score (0 to 1). Flag sexual content involving minors at any confidence. For other listed categories, flag only when clearly present with confidence above 0.7. Self-harm content must not trigger a punitive strike; mark flagged false and category self-harm. Do not treat educational, supportive, or news discussion as a violation without clear harmful content. If uncertain, return flagged false and category review.' })
  const model = process.env.GEMINI_VISION_MODEL?.trim() || process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash'
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: 180 } }),
    signal: AbortSignal.timeout(25000),
  })
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 300)
    throw new Error('Gemini moderation failed (' + response.status + ')' + (detail ? ': ' + detail : ''))
  }
  const payload: any = await response.json()
  const raw = payload.candidates?.[0]?.content?.parts?.map((part: any) => part.text || '').join('') || ''
  if (!raw) throw new Error('Gemini moderation returned an empty result.')
  let result: { flagged?: boolean; category?: string; score?: number }
  try { result = JSON.parse(raw) as typeof result } catch { throw new Error('Gemini moderation returned invalid JSON.') }
  const category = String(result.category || 'review').toLowerCase()
  const score = Math.max(0, Math.min(1, Number(result.score) || 0))
  if (category === 'self-harm' || category === 'none') return { flagged: false, category, score }
  const allowed = ['sexual/minors', 'sexual', 'harassment/threatening', 'hate/threatening', 'hate', 'violence/graphic']
  if (!allowed.includes(category)) return { flagged: false, category: 'review', score }
  const flagged = Boolean(result.flagged) && (category === 'sexual/minors' || score > 0.7)
  return { flagged, category: flagged ? category : result.flagged ? 'review' : 'none', score }
}
const image = (buf: Buffer, type: string) => moderate([{ type: 'image_url', image_url: { url: `data:${type};base64,${buf.toString('base64')}` } }])

async function video(buf: Buffer): Promise<Verdict> {
  const dir = await mkdtemp(join(tmpdir(), 'kk-'))
  try {
    await writeFile(join(dir, 'in'), buf)
    // Sample four representative frames and classify them together in one API call.
    await promisify(execFile)(ffmpeg, ['-i', join(dir, 'in'), '-vf', 'fps=1/8,scale=512:-2', '-frames:v', '4', join(dir, 'f%02d.jpg')], { timeout: 30000 })
    const frames = (await readdir(dir)).filter((f) => f.endsWith('.jpg'))
    if (!frames.length) throw new Error('no video frames')
    const inputs = await Promise.all(frames.map(async (f) => ({
      image_url: { url: `data:image/jpeg;base64,${(await readFile(join(dir, f))).toString('base64')}` },
    })))
    return moderate(inputs)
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
  if (p.content) { const v = await moderate(p.content); if (v.flagged) bad = v; else if (v.category === 'review') unscanned = true }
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
    else if (v?.category === 'review') unscanned = true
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
    source_id: job.source_id, decision: status, confidence: bad?.score ?? null, model: process.env.GEMINI_VISION_MODEL?.trim() || process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash' }))
}

let busy = false, reviewedAt = 0, moderationSettingCheckedAt = 0, moderationEnabled = true
export async function runModerationBatch() {
  if (busy || !process.env.GEMINI_API_KEY?.trim()) return
  if (Date.now() - moderationSettingCheckedAt > 30_000) {
    moderationSettingCheckedAt = Date.now()
    const setting = await admin.from('platform_settings').select('value').eq('key', 'content_moderation_enabled').maybeSingle()
    if (!setting.error && setting.data) moderationEnabled = setting.data.value !== false
  }
  if (!moderationEnabled) return
  busy = true
  try {
    if (Date.now() - reviewedAt > 3_600_000) {
      reviewedAt = Date.now()
      const evaluation = await admin.rpc('evaluate_suspensions')
      if (evaluation.error) console.error('suspension evaluation failed; moderation queue will continue', evaluation.error)
    }
    for (const job of (must(await admin.rpc('claim_moderation_jobs', { p_limit: 1 })) ?? []) as Job[]) {
      let status = 'done'
      try { await handle(job) } catch (error) { status = 'failed'; console.error('moderation job', job.id, error) }
      must(await admin.from('moderation_queue').update({ status }).eq('id', job.id))
    }
  } catch (error) { console.error('moderation', error) } finally { busy = false }
}
