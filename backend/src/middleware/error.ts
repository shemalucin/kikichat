import type { ErrorRequestHandler, RequestHandler } from 'express'
import multer from 'multer'
import { ZodError } from 'zod'
import { ApiError } from '../lib/errors.js'

export const notFound: RequestHandler = (_req, _res, next) =>
  next(new ApiError(404, 'not_found', 'We couldn’t find that page. Please check the link and try again.'))

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  let apiError: ApiError
  if (error instanceof ApiError) {
    apiError = error
  } else if (error instanceof ZodError) {
    const fields: Record<string, string> = {}
    for (const issue of error.issues) {
      const key = String(issue.path[0] ?? 'form')
      fields[key] ??= issue.code === 'invalid_type'
        ? 'This field is required.'
        : 'Please check this information and try again.'
    }
    apiError = new ApiError(400, 'validation_failed', 'Please check the information you entered.', fields)
  } else if (error instanceof multer.MulterError) {
    apiError = new ApiError(400, 'upload_rejected', 'Please choose a supported image under 5 MB.', { avatar: 'Choose an image under 5 MB.' })
  } else if (error?.type === 'entity.parse.failed') {
    apiError = new ApiError(400, 'bad_json', 'We couldn’t process that request. Please try again.')
  } else if (error?.type === 'entity.too.large') {
    apiError = new ApiError(413, 'too_large', 'That file or request is too large. Please try a smaller one.')
  } else {
    // Full details stay in server logs; never return stack traces or DB/provider messages.
    console.error(error)
    apiError = new ApiError(500, 'server_error', 'Something went wrong. Please try again in a moment.')
  }
  const { status, code, message, fields } = apiError
  res.status(status).json({ error: { code, message, fields } })
}
