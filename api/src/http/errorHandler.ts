import type { ErrorRequestHandler } from 'express'
import { z } from 'zod'
import { OrderError } from '../orders/domain/error'

export const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof OrderError) {
    res.status(error.status).json({ message: error.message })
    return
  }

  if (error instanceof z.ZodError) {
    res.status(400).json({
      message: error.issues
        .map(
          (issue) => `${issue.path.join('.') || 'Request'}: ${issue.message}`,
        )
        .join('; '),
    })
    return
  }

  if (error instanceof SyntaxError && 'status' in error) {
    res.status(400).json({ message: 'Invalid JSON body.' })
    return
  }

  if (error?.type === 'entity.too.large') {
    res.status(413).json({ message: 'Request body is too large.' })
    return
  }

  console.error(error)
  res.status(500).json({ message: 'The operation failed. Please try again.' })
}
