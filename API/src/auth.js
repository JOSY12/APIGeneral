import { getAuth } from '@clerk/express'
import { DBPostgres } from '../BDPostgres.js'
export function getIdentity(req) {
  return req.identity || getAuth(req)
}
export function requireSignedIn(req, res, next) {
  if (!getIdentity(req).userId) return res.status(401).json({ error: 'Debes iniciar sesión' })
  next()
}
export async function requireActiveUser(req, res, next) {
  const { rows } = await DBPostgres.query(
    'SELECT administrador, baneado, rol FROM sena.atributos_usuarios WHERE id = $1',
    [getIdentity(req).userId]
  )
  if (!rows.length) return res.status(403).json({ error: 'Tu perfil aún no se ha sincronizado' })
  if (rows[0].baneado) return res.status(403).json({ error: 'Usuario suspendido' })
  req.permissions = rows[0]
  next()
}
export function requireAdmin(req, res, next) {
  if (req.permissions?.administrador !== true)
    return res.status(403).json({ error: 'Se requiere permiso de administrador' })
  next()
}
