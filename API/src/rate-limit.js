import { createHash } from 'node:crypto'
import { DBPostgres } from '../BDPostgres.js'
export function rateLimit(
  namespace,
  limit = 60,
  seconds = 60,
  identify = (req) => req.identity?.userId || req.ip
) {
  return async (req, res, next) => {
    const bucket =
      namespace +
      ':' +
      createHash('sha256')
        .update(String(identify(req)))
        .digest('hex')
    const { rows } = await DBPostgres.query(
      "INSERT INTO sena.request_limits (bucket,solicitudes,reinicia_en) VALUES ($1,1,now()+$2*interval '1 second') ON CONFLICT (bucket) DO UPDATE SET solicitudes=CASE WHEN sena.request_limits.reinicia_en<=now() THEN 1 ELSE sena.request_limits.solicitudes+1 END,reinicia_en=CASE WHEN sena.request_limits.reinicia_en<=now() THEN EXCLUDED.reinicia_en ELSE sena.request_limits.reinicia_en END RETURNING solicitudes,GREATEST(1,CEIL(EXTRACT(epoch FROM reinicia_en-now()))) AS espera",
      [bucket, seconds]
    )
    if (rows[0].solicitudes > limit) {
      res.set('Retry-After', String(rows[0].espera))
      return res.status(429).json({ error: 'Demasiadas solicitudes; vuelve a intentar más tarde' })
    }
    next()
  }
}
