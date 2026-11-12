export class HttpError extends Error {
  constructor(status, message, code = 'REQUEST_ERROR') {
    super(message)
    this.status = status
    this.code = code
  }
}
function temporarilyUnavailable(error) {
  const code = error.code || error.cause?.code || ''
  return (
    [
      'ECONNREFUSED',
      'ECONNRESET',
      'ENOTFOUND',
      'EAI_AGAIN',
      'ETIMEDOUT',
      'EHOSTUNREACH',
      'ENETUNREACH',
      '57P01',
      '57P02',
      '57P03',
      '53300'
    ].includes(code) ||
    /^08[0-9A-Z]{3}$/.test(code) ||
    /^(timeout exceeded when trying to connect|connection terminated unexpectedly|connection terminated due to connection timeout)$/i.test(
      error.message || ''
    )
  )
}
function unavailableResponse(req, res) {
  return res.set('Retry-After', '30').status(503).json({
    error: 'Servicio temporalmente no disponible. Inténtalo de nuevo en un momento.',
    requestId: req.requestId
  })
}
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error)
  const status =
    error.status ||
    (temporarilyUnavailable(error) ? 503 : error.type === 'entity.too.large' ? 413 : 500)
  console.error(
    JSON.stringify({
      event: 'request_error',
      requestId: req.requestId,
      status,
      code: error.code || 'INTERNAL_ERROR'
    })
  )
  if (status === 503) return unavailableResponse(req, res)
  return res.status(status).json({
    error: status < 500 ? error.message : 'Error interno del servidor',
    requestId: req.requestId
  })
}
export function safeErrorResponse(req, res, error) {
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message })
  console.error(
    JSON.stringify({
      event: 'controller_error',
      requestId: req.requestId,
      code: error.code || 'INTERNAL_ERROR'
    })
  )
  if (temporarilyUnavailable(error)) return unavailableResponse(req, res)
  if (error.code === '23505') return res.status(409).json({ error: 'El registro ya existe' })
  if (['23503', '23514', '22P02'].includes(error.code))
    return res.status(400).json({ error: 'Datos inválidos o recurso relacionado inexistente' })
  return res.status(500).json({ error: 'Error interno del servidor', requestId: req.requestId })
}
