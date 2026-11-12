export class HttpError extends Error {
  constructor(status, message, code = 'REQUEST_ERROR') {
    super(message)
    this.status = status
    this.code = code
  }
}
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error)
  const status = error.status || (error.type === 'entity.too.large' ? 413 : 500)
  console.error(
    JSON.stringify({
      event: 'request_error',
      requestId: req.requestId,
      status,
      code: error.code || 'INTERNAL_ERROR'
    })
  )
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
  if (error.code === '23505') return res.status(409).json({ error: 'El registro ya existe' })
  if (['23503', '23514', '22P02'].includes(error.code))
    return res.status(400).json({ error: 'Datos inválidos o recurso relacionado inexistente' })
  return res.status(500).json({ error: 'Error interno del servidor', requestId: req.requestId })
}
