import { admin } from '../lib/supabase.js'
import { deleteDriveMediaForModeration } from '../routes/googleDrive.js'

type ExpiredMedia = { story_id: string; user_id: string; media_url: string }
let running = false

/**
 * The database cron removes expired story rows after 24 hours and places their
 * media URLs into a cleanup queue. This worker removes the corresponding file
 * from private Google Drive or Supabase Storage, then acknowledges the queue row.
 */
export async function cleanupExpiredStoryMedia() {
  if (running) return
  running = true
  try {
    const { data, error } = await admin.from('expired_story_media_cleanup')
      .select('story_id,user_id,media_url')
      .order('created_at', { ascending: true })
      .limit(40)
    if (error) throw error

    for (const item of (data ?? []) as ExpiredMedia[]) {
      try {
        const url = item.media_url
        const privatePrefix = 'storage://stories-media-private/'
        if (url.startsWith(privatePrefix)) {
          const path = decodeURIComponent(url.slice(privatePrefix.length))
          const removed = await admin.storage.from('stories-media-private').remove([path])
          if (removed.error) throw removed.error
        } else {
          const driveMatch = url.match(/\/api\/drive\/google\/media\/([0-9a-f-]{36})(?:[?#].*)?$/i)
          if (driveMatch) {
            await deleteDriveMediaForModeration(item.user_id, driveMatch[1]!)
          } else {
            const publicMatch = url.match(/\/object\/(?:public|sign|authenticated)\/stories-media\/(.+?)(?:\?.*)?$/)
            const path = publicMatch ? decodeURIComponent(publicMatch[1]!) : url
            if (/^https?:/i.test(path)) throw new Error('Unknown legacy story media URL; left in cleanup queue.')
            const removed = await admin.storage.from('stories-media').remove([path])
            if (removed.error) throw removed.error
          }
        }
        const acknowledged = await admin.from('expired_story_media_cleanup').delete().eq('story_id', item.story_id)
        if (acknowledged.error) throw acknowledged.error
      } catch (error) {
        console.error('Expired story media cleanup failed for story', item.story_id, error)
      }
    }
  } catch (error) {
    console.error('Expired story media cleanup worker failed:', error)
  } finally {
    running = false
  }
}
