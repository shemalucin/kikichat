import multer from 'multer'
import { ApiError } from '../lib/errors.js'

export const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10, fieldSize: 2048 },
}).single('avatar')

/** Checks the file's first bytes; the browser's declared type can be faked. */
export function detectImage(buffer: Buffer): { extension: string; mime: string } {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { extension: 'jpg', mime: 'image/jpeg' }
  if (buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return { extension: 'png', mime: 'image/png' }
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return { extension: 'webp', mime: 'image/webp' }
  throw new ApiError(400, 'bad_image', 'The photo must be a JPG, PNG or WebP image.', { avatar: 'Choose a JPG, PNG or WebP image.' })
}
