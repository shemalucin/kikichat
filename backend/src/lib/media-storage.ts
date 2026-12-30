import { env } from '../config/env.js'
import { ApiError } from './errors.js'
import { admin } from './supabase.js'
import { deleteR2Object, r2KeyFromPublicUrl } from './r2.js'

function supabaseObject(value: string, userId: string): { bucket: string; key: string } | null {
  try {
    const base = new URL(env.SUPABASE_URL)
    const candidate = new URL(value)
    if (candidate.origin !== base.origin) return null
    for (const bucket of ['post-media', 'stories-media']) {
      const marker = `/storage/v1/object/public/${bucket}/`
      if (!candidate.pathname.includes(marker)) continue
      const key = decodeURIComponent(candidate.pathname.slice(candidate.pathname.indexOf(marker) + marker.length))
      if (key.startsWith(`${userId}/`) && !key.includes('..')) return { bucket, key }
    }
    return null
  } catch {
    return null
  }
}

/** Remove only media URLs that resolve to this user's own R2 or legacy Supabase objects. */
export async function removeMediaReferences(userId: string, values: (string | null | undefined)[]) {
  const r2Keys = new Set<string>()
  const legacy = new Map<string, Set<string>>()
  for (const value of values) {
    if (!value) continue
    const r2Key = r2KeyFromPublicUrl(value, userId)
    if (r2Key) r2Keys.add(r2Key)
    const old = supabaseObject(value, userId)
    if (old) {
      const paths = legacy.get(old.bucket) ?? new Set<string>()
      paths.add(old.key)
      legacy.set(old.bucket, paths)
    }
  }

  try {
    await Promise.all([...r2Keys].map(key => deleteR2Object(key)))
  } catch {
    throw new ApiError(502, 'media_cleanup_failed', 'Could not remove the media from cloud storage. The post was not deleted.')
  }

  for (const [bucket, keys] of legacy) {
    const { error } = await admin.storage.from(bucket).remove([...keys])
    if (error) throw new ApiError(502, 'media_cleanup_failed', 'Could not remove the old media from cloud storage. The post was not deleted.')
  }
}

/** Story rows historically stored storage object paths instead of public URLs. */
export async function removeStoryMediaReference(userId: string, value: string | null | undefined) {
  if (!value) return
  if (/^https?:\/\//i.test(value)) {
    await removeMediaReferences(userId, [value])
    return
  }
  if (!value.startsWith(`${userId}/`) || value.includes('..')) return
  const { error } = await admin.storage.from('stories-media').remove([value])
  if (error) throw new ApiError(502, 'media_cleanup_failed', 'Could not remove this story media from cloud storage. The story was not deleted.')
}
