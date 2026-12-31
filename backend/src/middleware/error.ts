import type { ErrorRequestHandler, RequestHandler } from 'express'
import multer from 'multer'
import { ZodError } from 'zod'
import { ApiError } from '../lib/errors.js'
import { recordError } from '../lib/runtime-log.js'

export const notFound: RequestHandler = (req, _res, next) =>
  next(new ApiError(404, 'not_found', `No such endpoint: ${req.method} ${req.path}`))

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  let apiError: ApiError
  if (error instanceof ApiError) {
    apiError = error
  } else if (error instanceof ZodError) {
    const fields: Record<string, string> = {}
    for (const issue of error.issues) fields[String(issue.path[0] ?? 'form')] ??= issue.code === 'invalid_type' ? 'This field is required.' : issue.message
    apiError = new ApiError(400, 'validation_failed', 'Check the highlighted fields.', fields)
  } else if (error instanceof multer.MulterError) {
    apiError = new ApiError(400, 'upload_rejected', 'The photo must be one image under 5 MB.', { avatar: 'Choose an image under 5 MB.' })
  } else if (error?.type === 'entity.parse.failed') {
    apiError = new ApiError(400, 'bad_json', 'The request body is not valid JSON.')
  } else if (error?.type === 'entity.too.large') {
    apiError = new ApiError(413, 'too_large', 'The request is too large.')
  } else {
    console.error(error)
    apiError = new ApiError(500, 'server_error', 'Something went wrong on our side. Try again.')
  }
  const { status, code, message, fields } = apiError
  // 4xx responses are normal client mistakes; only server-side failures belong in the admin error log.
  if (status >= 500) recordError({ status, code, message, method: req.method, path: req.path })
  res.status(status).json({ error: { code, message, fields } })
}
