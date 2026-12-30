import { env } from '../config/env.js'
import { ApiError } from './errors.js'
import { admin } from './supabase.js'
import { deleteR2Object, r2KeyFromPublicUrl } from './r2.js'

function supabasePostMediaKey(value: string, userId: string): string | null {
  try {
    const base = new URL(env.SUPABASE_URL)
    const candidate = new URL(value)
    const marker = '/storage/v1/object/public/post-media/'
    if (candidate.origin !== base.origin || !candidate.pathname.includes(marker)) return null
    const key = decodeURIComponent(candidate.pathname.slice(candidate.pathname.indexOf(marker) + marker.length))
    return key.startsWith(`${userId}/`) && !key.includes('..') ? key : null
  } catch {
    return null
  }
}

/** Remove only media URLs that resolve to this user's own R2 or legacy Supabase objects. */
export async function removeMediaReferences(userId: string, values: (string | null | undefined)[]) {
  const r2Keys = new Set<string>()
  const legacyKeys = new Set<string>()
  for (const value of values) {
    if (!value) continue
    const r2Key = r2KeyFromPublicUrl(value, userId)
    if (r2Key) r2Keys.add(r2Key)
    const oldKey = supabasePostMediaKey(value, userId)
    if (oldKey) legacyKeys.add(oldKey)
  }

  try {
    await Promise.all([...r2Keys].map(key => deleteR2Object(key)))
  } catch {
    throw new ApiError(502, 'media_cleanup_failed', 'Could not remove the video from cloud storage. The post was not deleted.')
  }

  if (legacyKeys.size) {
    const { error } = await admin.storage.from('post-media').remove([...legacyKeys])
    if (error) throw new ApiError(502, 'media_cleanup_failed', 'Could not remove the post media from cloud storage. The post was not deleted.')
  }
}
