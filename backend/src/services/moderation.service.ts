import { execFile } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { admin } from '../lib/supabase.js'
import { resolveModerationStatus } from '../lib/moderation-status.js'
import { downloadDriveMediaForModeration, deleteDriveMediaForModeration } from '../routes/googleDrive.js'

type Job = { id: number; event_type: string; source_table: string; source_id: string; user_id: string | null; attempts: number; payload: Record<string, any> }
type Verdict = { flagged: boolean; category?: string; score?: number }
const ffmpeg = createRequire(import.meta.url)('ffmpeg-static') as string
const must = <T>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data }

export async function moderate(input: unknown): Promise<Verdict> {

  const geminiKey = process.env.GEMINI_API_KEY?.trim()
  if (!geminiKey) throw new Error('No moderation provider is configured')
  const parts: any[] = []
  if (typeof input === 'string') parts.push({ text: input })
  else if (Array.isArray(input)) for (const item of input as any[]) {
    const url = item?.image_url?.url
    const match = typeof url === 'string' ? url.match(/^data:([^;]+);base64,(.+)$/) : null
    if (match) parts.push({ inline_data: { mime_type: match[1], data: match[2] } })
    else if (typeof item?.text === 'string') parts.push({ text: item.text })
  }
  if (!parts.length) return { flagged: false }
  parts.unshift({ text: 'You are a strict content-safety classifier for a social platform used by teenagers. Examine the supplied text or image only. Return only JSON with keys flagged (boolean), category (one of sexual/minors, sexual, harassment/threatening, hate/threatening, hate, violence/graphic, self-harm, none), score (0 to 1). Flag sexual content involving minors at any confidence. For other listed categories, flag only when clearly present with confidence above 0.7. Self-harm content must not trigger a punitive strike; mark flagged false and category self-harm. Do not treat educational, supportive, or news discussion as a violation without clear harmful content.' })
  const model = process.env.GEMINI_VISION_MODEL?.trim() || process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash'
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(geminiKey), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: 1024 } }),
    signal: AbortSignal.timeout(60000),
  })
  if (!response.ok) throw new Error(`Gemini moderation failed (${response.status})`)
  const payload: any = await response.json()
  const raw = payload.candidates?.[0]?.content?.parts?.map((part: any) => part.text || '').join('') || ''
  const result = JSON.parse(raw)
  const category = String(result.category || 'none')
  const score = Math.max(0, Math.min(1, Number(result.score) || 0))
  if (category === 'self-harm' || category === 'none') return { flagged: false, category, score }
  const allowed = ['sexual/minors', 'sexual', 'harassment/threatening', 'hate/threatening', 'hate', 'violence/graphic']
  const flagged = allowed.includes(category) && Boolean(result.flagged) && (category === 'sexual/minors' || score > 0.7)
  return { flagged, category: flagged ? category : undefined, score }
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
  const privateStory = url.startsWith('storage://stories-media-private/')
    ? url.slice('storage://stories-media-private/'.length)
    : null
  if (privateStory) return { bucket: 'stories-media-private', path: decodeURIComponent(privateStory) }
  const m = url.match(/\/object\/(?:public|sign|authenticated)\/([^/]+)\/([^?]+)/)
  if (m) return { bucket: m[1]!, path: decodeURIComponent(m[2]!) }
  return /^https?:/i.test(url) ? null : { bucket: buckets[table]!, path: url }
}

type StoredMedia = { kind: 'storage'; bucket: string; path: string; buf: Buffer; type: string }
type DriveMedia = { kind: 'drive'; assetId: string; userId: string; buf: Buffer; type: string }

async function handle(job: Job) {
  const p = job.payload
  const files: Array<StoredMedia | DriveMedia> = []
  let bad: Verdict | null = null, unscanned = false
  const reasons: string[] = []
  const defer = (error: unknown) => { unscanned = true; reasons.push(String((error as Error)?.message ?? error).slice(0, 300)) }
  // A provider timeout is not an approval and should not exhaust the queue retry budget.
  // Keep the item in review for a human moderator while preserving its private media.
  if (p.content) {
    try { const v = await moderate(p.content); if (v.flagged) bad = v }
    catch (error) { defer(error); console.error('Text moderation deferred to review for job', job.id, error) }
  }

  for (const url of new Set<string>([p.media_url, ...(p.media_urls || [])].filter(Boolean))) {
    const driveMatch = String(url).match(/\/api\/drive\/google\/media\/([0-9a-f-]{36})(?:[?#].*)?$/i)
    if (driveMatch) {
      if (!job.user_id) throw new Error('Drive media moderation job has no owning user.')
      const asset = await downloadDriveMediaForModeration(job.user_id, driveMatch[1]!)
      const file: DriveMedia = { kind: 'drive', assetId: driveMatch[1]!, userId: job.user_id, buf: asset.buffer, type: asset.mimeType }
      files.push(file)
      if (bad) continue
      try {
        let verdict: Verdict | null = null
        if (file.type.startsWith('image/')) verdict = await image(file.buf, file.type)
        else if (file.type.startsWith('video/')) verdict = await video(file.buf)
        else unscanned = true
        if (verdict?.flagged) bad = verdict
      } catch (error) {
        defer(error)
        console.error('Drive media moderation deferred to review for job', job.id, error)
      }
      continue
    }
    const at = locate(job.source_table, url)
    if (!at) { unscanned = true; continue }
    const blob = must(await admin.storage.from(at.bucket).download(at.path))!
    const file: StoredMedia = { kind: 'storage', ...at, buf: Buffer.from(await blob.arrayBuffer()), type: blob.type }
    files.push(file)
    if (bad) continue
    try {
      let verdict: Verdict | null = null
      if (file.type.startsWith('image/')) verdict = await image(file.buf, file.type)
      else if (file.type.startsWith('video/')) verdict = await video(file.buf)
      else unscanned = true
      if (verdict?.flagged) bad = verdict
    } catch (error) {
      defer(error)
      console.error('Stored media moderation deferred to review for job', job.id, error)
    }
  }

  // Story scans often fail for temporary reasons (timeout, rate limit). Retry before asking for a human review.
  // The story stays 'pending', which followers cannot see.
  if (!bad && reasons.length && job.source_table === 'stories' && job.attempts < 5) {
    console.error(`Moderation retry for job ${job.id} (attempt ${job.attempts}): ${reasons.join('; ')}`)
    return new Date(Date.now() + job.attempts * 30_000).toISOString()
  }

  const status = resolveModerationStatus(job.source_table, Boolean(bad), unscanned)
  must(await admin.from(job.source_table).update({ moderation_status: status }).eq('id', job.source_id))
  if (bad) {
    for (const file of files) {
      // The quarantine bucket is private. Remove the original only after the private copy succeeds.
      const safeName = file.kind === 'drive' ? file.assetId : file.path
      must(await admin.storage.from('quarantine').upload(`${job.id}/${safeName}`, file.buf, { contentType: file.type, upsert: true }))
      if (file.kind === 'storage') must(await admin.storage.from(file.bucket).remove([file.path]))
      else await deleteDriveMediaForModeration(file.userId, file.assetId)
    }
    if (job.user_id) must(await admin.rpc('record_violation', {
      p_user: job.user_id, p_category: bad.category,
      p_severity: bad.category === 'sexual/minors' ? 'critical' : (bad.score ?? 0) > 0.9 ? 'high' : 'medium',
      p_summary: 'Automated detection', p_table: job.source_table, p_source: job.source_id,
    }))
  }
  must(await admin.from('moderation_logs').insert({ user_id: job.user_id, event_type: job.event_type, source_table: job.source_table,
    source_id: job.source_id, decision: status, confidence: bad?.score ?? null, details: reasons.length ? { reasons } : {}, model: process.env.GEMINI_VISION_MODEL?.trim() || process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash' }))
}

let busy = false, reviewedAt = 0, moderationSettingCheckedAt = 0, moderationEnabled = true
let retryAt = 0, consecutiveFailures = 0

/** Avoid retrying Supabase every 2.5 seconds while the upstream project is restricted. */
function deferModerationAfterFailure(error: unknown) {
  consecutiveFailures = Math.min(consecutiveFailures + 1, 5)
  const details = error as { status?: number; message?: string } | null
  const message = String(details?.message ?? error ?? '')
  const restricted = Number(details?.status) === 402 || /payment required|exceeded?_.*quota|overdue_payment/i.test(message)
  const delay = restricted
    ? 5 * 60_000
    : Math.min(15_000 * (2 ** (consecutiveFailures - 1)), 120_000)
  retryAt = Date.now() + delay
  console.error(`Moderation worker paused for ${Math.round(delay / 1000)}s after upstream failure:`, error)
}

export async function runModerationBatch() {
  if (busy || Date.now() < retryAt || !process.env.GEMINI_API_KEY?.trim()) return
  busy = true
  try {
    if (Date.now() - moderationSettingCheckedAt > 30_000) {
      const setting = await admin.from('platform_settings').select('value').eq('key', 'content_moderation_enabled').maybeSingle()
      if (setting.error) throw setting.error
      moderationSettingCheckedAt = Date.now()
      if (setting.data) moderationEnabled = setting.data.value !== false
    }
    if (!moderationEnabled) {
      retryAt = 0
      consecutiveFailures = 0
      return
    }
    if (Date.now() - reviewedAt > 3_600_000) { reviewedAt = Date.now(); must(await admin.rpc('evaluate_suspensions')) }
    for (const job of (must(await admin.rpc('claim_moderation_jobs', { p_limit: 3 })) ?? []) as Job[]) {
      let status = 'done'
      let retryAfter: string | undefined
      try {
        retryAfter = await handle(job)
        if (retryAfter) status = 'pending'
      } catch (error) { status = 'failed'; console.error('moderation job', job.id, error) }
      must(await admin.from('moderation_queue').update({ status, ...(retryAfter && { available_at: retryAfter }) }).eq('id', job.id))
    }
    retryAt = 0
    consecutiveFailures = 0
  } catch (error) {
    deferModerationAfterFailure(error)
  } finally {
    busy = false
  }
}
