import { randomUUID } from 'node:crypto'
import { Router, type Request } from 'express'
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  HeadObjectCommand,
  ListPartsCommand,
  PutObjectCommand,
  UploadPartCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { z } from 'zod'
import { env } from '../config/env.js'
import { admin } from '../lib/supabase.js'
import { ApiError } from '../lib/errors.js'
import { requireAuth, type AuthedRequest } from '../middleware/auth.js'
import { deleteR2Object, getR2Client, isR2Configured, r2Bucket, r2KeyFromPublicUrl, r2PublicUrl, R2_PART_SIZE } from '../lib/r2.js'
import { removeMediaReferences, removeStoryMediaReference } from '../lib/media-storage.js'

export const mediaRouter = Router()
mediaRouter.use(requireAuth)

const MAX_VIDEO_BYTES = env.R2_MAX_VIDEO_BYTES
const MAX_IMAGE_BYTES = 25 * 1024 * 1024
const VIDEO_TYPES: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-m4v': 'm4v',
  'video/3gpp': '3gp',
  'video/x-msvideo': 'avi',
  'video/mpeg': 'mpeg',
  'video/ogg': 'ogv',
  'video/x-matroska': 'mkv',
}
const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}
const owner = (req: Request) => (req as AuthedRequest).user.id
const ownedMediaKey = (key: string, userId: string) =>
  (key.startsWith(`${userId}/videos/`) || key.startsWith(`${userId}/images/`)) && !key.includes('..')

function requireR2() {
  if (!isR2Configured()) throw new ApiError(503, 'storage_not_configured', 'Cloud media storage is not ready yet. Please try again later.')
}

const initSchema = z.object({
  size: z.number().int().positive().max(MAX_VIDEO_BYTES),
  contentType: z.string().min(1).max(100),
})
const uploadSchema = z.object({
  key: z.string().min(1).max(1024),
  uploadId: z.string().min(1).max(1024),
})
const completeSchema = uploadSchema.extend({
  size: z.number().int().positive().max(MAX_VIDEO_BYTES),
})

mediaRouter.post('/multipart/init', async (req, res) => {
  requireR2()
  const input = initSchema.safeParse(req.body)
  if (!input.success) throw new ApiError(400, 'invalid_upload', `Choose a supported video up to ${Math.round(MAX_VIDEO_BYTES / 1024 / 1024)} MB.`)
  const extension = VIDEO_TYPES[input.data.contentType]
  if (!extension) throw new ApiError(415, 'unsupported_media', 'This video format is not supported.')
  const userId = owner(req)
  const key = `${userId}/videos/${randomUUID()}.${extension}`
  const partCount = Math.ceil(input.data.size / R2_PART_SIZE)
  const client = getR2Client()
  const created = await client.send(new CreateMultipartUploadCommand({
    Bucket: r2Bucket(),
    Key: key,
    ContentType: input.data.contentType,
    CacheControl: 'public, max-age=31536000, immutable',
    Metadata: { ownerid: userId },
  }))
  if (!created.UploadId) throw new ApiError(502, 'upload_init_failed', 'Cloud storage did not create the upload session.')
  try {
    const parts = await Promise.all(Array.from({ length: partCount }, async (_, index) => ({
      partNumber: index + 1,
      url: await getSignedUrl(client, new UploadPartCommand({
        Bucket: r2Bucket(),
        Key: key,
        UploadId: created.UploadId!,
        PartNumber: index + 1,
      }), { expiresIn: 21600 }),
    })))
    res.status(201).json({ key, uploadId: created.UploadId, partSize: R2_PART_SIZE, parts })
  } catch (error) {
    await client.send(new AbortMultipartUploadCommand({ Bucket: r2Bucket(), Key: key, UploadId: created.UploadId })).catch(() => undefined)
    throw error
  }
})

/** Create a short-lived upload URL for a post photo or video thumbnail. */
mediaRouter.post('/object/upload-url', async (req, res) => {
  requireR2()
  const input = z.object({
    size: z.number().int().positive().max(MAX_IMAGE_BYTES),
    contentType: z.string().min(1).max(100),
  }).safeParse(req.body)
  if (!input.success) throw new ApiError(400, 'invalid_image', 'Choose a supported image up to 25 MB.')
  const extension = IMAGE_TYPES[input.data.contentType]
  if (!extension) throw new ApiError(415, 'unsupported_media', 'Use JPG, PNG, WebP or GIF images.')
  const userId = owner(req)
  const key = `${userId}/images/${randomUUID()}.${extension}`
  const client = getR2Client()
  const command = new PutObjectCommand({
    Bucket: r2Bucket(),
    Key: key,
    ContentType: input.data.contentType,
    CacheControl: 'public, max-age=31536000, immutable',
  })
  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 3600 })
  res.status(201).json({ key, uploadUrl, url: r2PublicUrl(key) })
})


mediaRouter.post('/object/complete', async (req, res) => {
  requireR2()
  const input = z.object({
    key: z.string().min(1).max(1024),
    size: z.number().int().positive().max(MAX_IMAGE_BYTES),
  }).safeParse(req.body)
  if (!input.success || !input.data.key.startsWith(`${owner(req)}/images/`) || input.data.key.includes('..')) {
    throw new ApiError(400, 'invalid_image', 'Invalid image upload details.')
  }
  const head = await getR2Client().send(new HeadObjectCommand({ Bucket: r2Bucket(), Key: input.data.key }))
  if (head.ContentLength !== input.data.size || !head.ContentType || !Object.keys(IMAGE_TYPES).includes(head.ContentType)) {
    await deleteR2Object(input.data.key).catch(() => undefined)
    throw new ApiError(400, 'invalid_image_upload', 'The uploaded image could not be verified.')
  }
  res.json({ key: input.data.key, url: r2PublicUrl(input.data.key), size: head.ContentLength })
})

mediaRouter.post('/multipart/complete', async (req, res) => {
  requireR2()
  const input = completeSchema.safeParse(req.body)
  if (!input.success || !ownedMediaKey(input.data.key, owner(req))) throw new ApiError(400, 'invalid_upload', 'Invalid upload details.')
  const { key, uploadId, size } = input.data
  const client = getR2Client()
  const listed = await client.send(new ListPartsCommand({ Bucket: r2Bucket(), Key: key, UploadId: uploadId }))
  const parts = (listed.Parts ?? []).sort((a, b) => (a.PartNumber ?? 0) - (b.PartNumber ?? 0))
  const expectedCount = Math.ceil(size / R2_PART_SIZE)
  if (parts.length !== expectedCount || parts.some((part, index) =>
    part.PartNumber !== index + 1 || !part.ETag || !Number.isFinite(part.Size) ||
    (index < parts.length - 1 && part.Size !== R2_PART_SIZE) ||
    (index === parts.length - 1 && (!part.Size || part.Size > R2_PART_SIZE)))) {
    throw new ApiError(400, 'incomplete_upload', 'The video upload is incomplete. Please retry the upload.')
  }
  const uploadedBytes = parts.reduce((total, part) => total + (part.Size ?? 0), 0)
  if (uploadedBytes !== size || uploadedBytes > MAX_VIDEO_BYTES) {
    await client.send(new AbortMultipartUploadCommand({ Bucket: r2Bucket(), Key: key, UploadId: uploadId })).catch(() => undefined)
    throw new ApiError(400, 'invalid_upload_size', 'The uploaded video size did not match the selected file.')
  }
  await client.send(new CompleteMultipartUploadCommand({
    Bucket: r2Bucket(),
    Key: key,
    UploadId: uploadId,
    MultipartUpload: { Parts: parts.map(part => ({ PartNumber: part.PartNumber!, ETag: part.ETag! })) },
  }))
  const head = await client.send(new HeadObjectCommand({ Bucket: r2Bucket(), Key: key }))
  if (head.ContentLength !== size || head.Metadata?.ownerid !== owner(req)) {
    await deleteR2Object(key).catch(() => undefined)
    throw new ApiError(502, 'upload_verification_failed', 'Cloud storage could not verify the uploaded video.')
  }
  res.json({ url: r2PublicUrl(key), key, size: head.ContentLength })
})

mediaRouter.delete('/multipart/abort', async (req, res) => {
  requireR2()
  const input = uploadSchema.safeParse(req.body)
  if (!input.success || !ownedMediaKey(input.data.key, owner(req))) throw new ApiError(400, 'invalid_upload', 'Invalid upload details.')
  await getR2Client().send(new AbortMultipartUploadCommand({
    Bucket: r2Bucket(), Key: input.data.key, UploadId: input.data.uploadId,
  }))
  res.json({ ok: true })
})

mediaRouter.delete('/object', async (req, res) => {
  requireR2()
  const input = z.object({ key: z.string().min(1).max(1024) }).safeParse(req.body)
  if (!input.success || !ownedMediaKey(input.data.key, owner(req))) throw new ApiError(400, 'invalid_object', 'Invalid media object.')
  await deleteR2Object(input.data.key)
  res.json({ ok: true })
})

mediaRouter.delete('/posts/:id', async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id)
  if (!id.success) throw new ApiError(400, 'invalid_post', 'Invalid post id.')
  const userId = owner(req)
  const found = await admin.from('posts')
    .select('id,user_id,media_url,media_urls,thumbnail_url')
    .eq('id', id.data).eq('user_id', userId).maybeSingle()
  if (found.error) throw new ApiError(500, 'database_error', 'Could not load this post.')
  if (!found.data) throw new ApiError(404, 'not_found', 'Post not found.')

  await removeMediaReferences(userId, [
    found.data.media_url,
    ...(Array.isArray(found.data.media_urls) ? found.data.media_urls : []),
    found.data.thumbnail_url,
  ])

  const deleted = await admin.from('posts').delete().eq('id', id.data).eq('user_id', userId).select('id').maybeSingle()
  if (deleted.error) throw new ApiError(500, 'database_error', 'The media was removed, but the post record could not be deleted.')
  if (!deleted.data) throw new ApiError(404, 'not_found', 'Post not found.')
  res.json({ ok: true })
})

mediaRouter.delete('/stories/:id', async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id)
  if (!id.success) throw new ApiError(400, 'invalid_story', 'Invalid story id.')
  const userId = owner(req)
  const found = await admin.from('stories')
    .select('id,user_id,media_url')
    .eq('id', id.data).eq('user_id', userId).maybeSingle()
  if (found.error) throw new ApiError(500, 'database_error', 'Could not load this story.')
  if (!found.data) throw new ApiError(404, 'not_found', 'Story not found.')
  await removeStoryMediaReference(userId, found.data.media_url)
  const deleted = await admin.from('stories').delete().eq('id', id.data).eq('user_id', userId).select('id').maybeSingle()
  if (deleted.error) throw new ApiError(500, 'database_error', 'The media was removed, but the story could not be deleted.')
  if (!deleted.data) throw new ApiError(404, 'not_found', 'Story not found.')
  res.json({ ok: true })
})
