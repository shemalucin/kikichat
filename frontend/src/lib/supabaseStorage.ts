import { supabase, supabaseKey, supabaseStorageResumableEndpoint } from './supabase'

const TUS_CHUNK_SIZE = 6 * 1024 * 1024
const RETRY_DELAYS = [0, 3000, 5000, 10000, 20000]

type UploadOptions = {
  cacheControl?: string
  onProgress?: (uploadedBytes: number, totalBytes: number) => void
}

function encodeMetadata(value: string) {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function tusMetadata(values: Record<string, string>) {
  return Object.entries(values)
    .map(([key, value]) => key + ' ' + encodeMetadata(value))
    .join(',')
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

async function responseMessage(response: Response) {
  const body = await response.text().catch(() => '')
  return body.slice(0, 300) || response.statusText || 'Supabase Storage upload failed.'
}

async function readUploadOffset(uploadUrl: string, headers: Record<string, string>, totalBytes: number) {
  const response = await fetch(uploadUrl, { method: 'HEAD', headers })
  if (!response.ok) throw new Error('Could not resume this upload. Please choose the file again.')
  const offset = Number(response.headers.get('Upload-Offset'))
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > totalBytes) {
    throw new Error('Supabase returned an invalid upload position.')
  }
  return offset
}

/**
 * Uses the regular Storage upload for small files and Supabase TUS for files
 * over 6 MB. TUS sends 6 MB chunks and can resume from the server's last offset.
 */
export async function uploadSupabaseMedia(
  bucket: 'post-media' | 'stories-media',
  path: string,
  file: Blob,
  options: UploadOptions = {},
) {
  const contentType = file.type || 'application/octet-stream'
  if (contentType === 'application/octet-stream') throw new Error('This file has no supported media type.')

  if (file.size <= TUS_CHUNK_SIZE) {
    const { data, error } = await supabase.storage.from(bucket).upload(path, file, {
      cacheControl: options.cacheControl ?? '3600',
      contentType,
      upsert: false,
    })
    if (error) throw new Error(error.message || 'Supabase could not save this media file.')
    options.onProgress?.(file.size, file.size)
    return data.path
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  if (sessionError || !sessionData.session?.access_token || !supabaseKey) {
    throw new Error('Please sign in again before uploading large media.')
  }

  const authHeaders = {
    Authorization: 'Bearer ' + sessionData.session.access_token,
    apikey: supabaseKey,
    'Tus-Resumable': '1.0.0',
  }
  const metadata = tusMetadata({
    bucketName: bucket,
    objectName: path,
    contentType,
    cacheControl: options.cacheControl ?? '3600',
  })

  const created = await fetch(supabaseStorageResumableEndpoint, {
    method: 'POST',
    headers: {
      ...authHeaders,
      'Upload-Length': String(file.size),
      'Upload-Metadata': metadata,
    },
  })
  if (!created.ok) throw new Error(await responseMessage(created))
  const location = created.headers.get('Location')
  if (!location) throw new Error('Supabase did not return a resumable upload URL.')
  const uploadUrl = new URL(location, supabaseStorageResumableEndpoint).toString()

  let offset = 0
  let retry = 0
  while (offset < file.size) {
    const chunk = file.slice(offset, Math.min(offset + TUS_CHUNK_SIZE, file.size))
    try {
      const response = await fetch(uploadUrl, {
        method: 'PATCH',
        headers: {
          ...authHeaders,
          'Upload-Offset': String(offset),
          'Content-Type': 'application/offset+octet-stream',
        },
        body: chunk,
      })

      if (response.status === 409) {
        offset = await readUploadOffset(uploadUrl, authHeaders, file.size)
        retry = 0
        options.onProgress?.(offset, file.size)
        continue
      }
      if (!response.ok) {
        if (response.status >= 500 && retry < RETRY_DELAYS.length) throw new Error(await responseMessage(response))
        throw new Error(await responseMessage(response))
      }

      const nextOffset = Number(response.headers.get('Upload-Offset'))
      if (!Number.isSafeInteger(nextOffset) || nextOffset <= offset || nextOffset > file.size) {
        offset = await readUploadOffset(uploadUrl, authHeaders, file.size)
      } else {
        offset = nextOffset
      }
      retry = 0
      options.onProgress?.(offset, file.size)
    } catch (error) {
      if (retry >= RETRY_DELAYS.length) throw error
      await wait(RETRY_DELAYS[retry])
      retry += 1
      offset = await readUploadOffset(uploadUrl, authHeaders, file.size)
      options.onProgress?.(offset, file.size)
    }
  }

  return path
}
