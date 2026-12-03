export class MisfitError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}
export function invalid(code = 'VALIDATION_ERROR') {
  return new MisfitError(400, code, 'Los datos no son válidos.')
}
export function misfitErrorHandler(error, req, res, next) {
  if (res.headersSent) return next(error)
  const unavailable =
    [
      'ECONNREFUSED',
      'ECONNRESET',
      'ENOTFOUND',
      'EAI_AGAIN',
      'ETIMEDOUT',
      '57P01',
      '57P02',
      '57P03',
      '53300',
      '42P01',
      '3F000',
      '42501'
    ].includes(error.code) ||
    /^08[0-9A-Z]{3}$/.test(error.code || '') ||
    /timeout|connection terminated/i.test(error.message || '')
  let status = error instanceof MisfitError ? error.status : unavailable ? 503 : 500
  let code =
    error instanceof MisfitError
      ? error.code
      : unavailable
        ? 'SERVICE_UNAVAILABLE'
        : 'INTERNAL_ERROR'
  let message =
    error instanceof MisfitError
      ? error.message
      : unavailable
        ? 'Servicio temporalmente no disponible.'
        : 'Error interno del servidor.'
  if (error.type === 'entity.too.large' || error.type === 'entity.parse.failed') {
    status = error.type === 'entity.too.large' ? 413 : 400
    code = 'VALIDATION_ERROR'
    message = 'El cuerpo JSON no es válido o supera el tamaño permitido.'
  }
  if (error.code === 'CORS_ORIGIN_DENIED') {
    status = 403
    code = 'ORIGIN_NOT_ALLOWED'
    message = 'Origen no permitido.'
  }
  console.error(JSON.stringify({ event: 'misfit_error', requestId: req.requestId, status, code }))
  if (status === 503) res.set('Retry-After', '30')
  if (status === 429) res.set('Retry-After', String(error.retryAfter || 60))
  return res
    .set('Cache-Control', 'no-store')
    .status(status)
    .json({ error: { code, message, requestId: req.requestId } })
}
