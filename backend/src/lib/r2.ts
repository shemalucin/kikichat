import {
  AbortMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  ListPartsCommand,
  CompleteMultipartUploadCommand,
  HeadObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { env } from '../config/env.js'

let cachedClient: S3Client | null = null

export const R2_PART_SIZE = 8 * 1024 * 1024

export function isR2Configured() {
  return Boolean(
    env.R2_ACCOUNT_ID &&
    env.R2_ACCESS_KEY_ID &&
    env.R2_SECRET_ACCESS_KEY &&
    env.R2_BUCKET_NAME &&
    env.R2_PUBLIC_URL,
  )
}

export function getR2Client() {
  if (!isR2Configured()) throw new Error('Cloudflare R2 storage is not configured.')
  if (!cachedClient) {
    cachedClient = new S3Client({
      region: 'auto',
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID!,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
      },
    })
  }
  return cachedClient
}

export function r2Bucket() {
  if (!env.R2_BUCKET_NAME) throw new Error('R2_BUCKET_NAME is missing.')
  return env.R2_BUCKET_NAME
}

export function r2PublicUrl(key: string) {
  if (!env.R2_PUBLIC_URL) throw new Error('R2_PUBLIC_URL is missing.')
  const base = env.R2_PUBLIC_URL.replace(/\/+$/, '')
  return `${base}/${key.split('/').map(encodeURIComponent).join('/')}`
}

/** Resolve only URLs hosted on our configured public R2 domain. */
export function r2KeyFromPublicUrl(value: string, userId: string): string | null {
  if (!env.R2_PUBLIC_URL) return null
  try {
    const publicBase = new URL(env.R2_PUBLIC_URL)
    const candidate = new URL(value)
    const prefix = publicBase.pathname.replace(/\/+$/, '')
    if (candidate.origin !== publicBase.origin) return null
    if (!candidate.pathname.startsWith(`${prefix}/`)) return null
    const encodedKey = candidate.pathname.slice(prefix.length + 1)
    const key = decodeURIComponent(encodedKey)
    return key.startsWith(`${userId}/videos/`) ? key : null
  } catch {
    return null
  }
}

export async function deleteR2Object(key: string) {
  await getR2Client().send(new DeleteObjectCommand({ Bucket: r2Bucket(), Key: key }))
}

export const r2Commands = {
  CreateMultipartUploadCommand,
  UploadPartCommand: undefined,
  ListPartsCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  getSignedUrl,
}
