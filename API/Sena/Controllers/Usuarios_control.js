import { DBPostgres, transaction } from '../../BDPostgres.js'
import { getIdentity } from '../../src/auth.js'
import { HttpError, safeErrorResponse } from '../../src/http.js'
import { parse, uuid, profileSchema, addressSchema, cartSchema } from '../../src/validation.js'
import { anonymizeUser } from '../../src/users.js'

const handle = (work) => async (req, res) => {
  try {
    return await work(req, res)
  } catch (error) {
    return safeErrorResponse(req, res, error)
  }
}
const user = (req) => getIdentity(req).userId
const sessionId = (value) => {
  if (typeof value !== 'string' || !value.length || value.length > 255)
    throw new HttpError(400, 'Identificador de compra inválido')
  return value
}
export const todos_usuarios = handle(async (req, res) => {
  const usuarios = await DBPostgres.query(
    'SELECT u.id,u.nombre,u.apellido,u.email,u.apodo,u.foto_perfil,au.rol,au.baneado,au.administrador FROM sena.usuarios u JOIN sena.atributos_usuarios au ON au.id=u.id'
  )
  const compras = await DBPostgres.query(
    'SELECT cu.*, u.email FROM sena.compras_usuario cu JOIN sena.usuarios u ON u.id=cu.usuario_id ORDER BY cu.fecha_compra DESC'
  )
  const datos = await DBPostgres.query('SELECT * FROM sena.datos_techsells')
  return res.status(200).json({ usuarios: usuarios.rows, datos: datos.rows, compras: compras.rows })
})
export const Actualizar_usuarios = handle(async (req, res) => {
  const p = req.validated || parse(profileSchema, req.body)
  // Identity fields are changed through Clerk first; its signed event reconciles the database.
  await req.services.clerk.users.updateUser(user(req), {
    firstName: p.nombre,
    ...(p.apellido !== undefined ? { lastName: p.apellido || null } : {})
  })
  const { rows } = await DBPostgres.query(
    'UPDATE sena.usuarios SET nombre=$1,apellido=COALESCE($2,apellido),apodo=COALESCE($3,apodo) WHERE id=$4 RETURNING id',
    [p.nombre, p.apellido ?? null, p.apodo ?? null, user(req)]
  )
  if (!rows.length) throw new HttpError(404, 'Usuario no encontrado')
  return res.status(200).json({ Actualizado: rows })
})
export const borrar_usuarios = handle(async (req, res) => {
  await req.services.clerk.users.deleteUser(user(req))
  await transaction((client) => anonymizeUser(client, user(req)))
  return res
    .status(200)
    .json({ Borrado: [{ id: user(req) }], mensaje: 'Usuario borrado correctamente' })
})
export const perfil_usuarios = handle(async (req, res) => {
  const { rows } = await DBPostgres.query('SELECT * FROM sena.usuarios WHERE id=$1', [user(req)])
  if (!rows.length) throw new HttpError(404, 'perfil no encontrado')
  return res.status(200).json({ Perfil: rows })
})
export const notificaciones = handle(async (req, res) => {
  const { rows } = await DBPostgres.query(
    'SELECT * FROM sena.usuario_notificaciones WHERE usuario_id=$1 ORDER BY fecha_creacion DESC LIMIT 200',
    [user(req)]
  )
  return res.status(200).json(rows)
})
export const borrar_notificacion = handle(async (req, res) => {
  const { rows } = await DBPostgres.query(
    'DELETE FROM sena.notificaciones WHERE id=$1 AND usuario_id=$2 RETURNING id',
    [req.params.id, user(req)]
  )
  return res.status(200).json({ rows })
})
export const borrar_todas_notificaciones = handle(async (req, res) => {
  const { rows } = await DBPostgres.query(
    'DELETE FROM sena.notificaciones WHERE usuario_id=$1 RETURNING id',
    [user(req)]
  )
  return res.status(200).json({ rows })
})
export const contador_notificaciones = handle(async (req, res) => {
  const { rows } = await DBPostgres.query(
    'SELECT COUNT(*) FILTER (WHERE visto=false) FROM sena.notificaciones WHERE usuario_id=$1',
    [user(req)]
  )
  return res.status(200).json(rows[0].count)
})
export const marcar_visto = handle(async (req, res) => {
  await DBPostgres.query('UPDATE sena.notificaciones SET visto=true WHERE usuario_id=$1', [
    user(req)
  ])
  return res.status(200).json('exito')
})
export const favoritos = handle(async (req, res) => {
  const { rows } = await DBPostgres.query(
    'SELECT * FROM sena.todos_favoritos WHERE usuario_id=$1',
    [user(req)]
  )
  return res.status(200).json({ rows })
})
export const agregar_favorito = handle(async (req, res) => {
  const id = parse(uuid, req.body.idfavorito)
  const result = await DBPostgres.query(
    'INSERT INTO sena.favoritos (usuario_id,producto_id) VALUES ($1,$2) ON CONFLICT (usuario_id,producto_id) DO NOTHING RETURNING id',
    [user(req), id]
  )
  return res.status(200).json(result.rowCount ? 'exito' : 'ya existe')
})
export const quitar_favorito = handle(async (req, res) => {
  await DBPostgres.query('DELETE FROM sena.favoritos WHERE producto_id=$1 AND usuario_id=$2', [
    req.params.id,
    user(req)
  ])
  return res.status(200).json('exito')
})
export const carrito = handle(async (req, res) => {
  const { rows } = await DBPostgres.query(
    'SELECT * FROM sena.solicitar_carrito_usuario WHERE carrito_id=$1',
    [user(req)]
  )
  return res.status(200).json({ rows })
})
export const agregar_carrito = handle(async (req, res) => {
  const input = req.validated || parse(cartSchema, req.body)
  const result = await DBPostgres.query(
    'INSERT INTO sena.carritos_productos (carrito_id,producto_id,cantidad) VALUES ($1,$2,$3) ON CONFLICT (carrito_id,producto_id) DO NOTHING RETURNING producto_id',
    [user(req), input.idproducto, input.cantidad ?? 1]
  )
  return res.status(200).json(result.rowCount ? 'exito' : 'ya existe')
})
export const quitar_carrito = handle(async (req, res) => {
  await DBPostgres.query(
    'DELETE FROM sena.carritos_productos WHERE producto_id=$1 AND carrito_id=$2',
    [req.params.id, user(req)]
  )
  return res.status(200).json('exito')
})
export const modificar_cantidad = handle(async (req, res) => {
  const input = req.validated || parse(cartSchema, req.body)
  if (input.cantidad === undefined) throw new HttpError(400, 'Falta cantidad')
  const result = await DBPostgres.query(
    'UPDATE sena.carritos_productos SET cantidad=$1 WHERE carrito_id=$2 AND producto_id=$3 RETURNING producto_id',
    [input.cantidad, user(req), input.idproducto]
  )
  if (!result.rowCount) throw new HttpError(404, 'Producto no encontrado en el carrito')
  return res.status(200).json('exito actualizando')
})
export const historial_compras = handle(async (req, res) => {
  const { rows } = await DBPostgres.query(
    'SELECT * FROM sena.compras_usuario WHERE usuario_id=$1',
    [user(req)]
  )
  return res.status(200).json({ rows })
})
export const detalle_compra = handle(async (req, res) => {
  const id = sessionId(req.params.id)
  const isAdmin = req.permissions?.administrador === true
  const accessible = await DBPostgres.query(
    'SELECT usuario_id,estado FROM sena.compras WHERE sesion_id_compra=$1 AND (usuario_id=$2 OR $3::boolean)',
    [id, user(req), isAdmin]
  )
  if (!accessible.rowCount) throw new HttpError(404, 'Compra no encontrada')
  const { rows } = await DBPostgres.query(
    'SELECT * FROM sena.detalle_compra WHERE sesion_id_compra=$1',
    [id]
  )
  const order = accessible.rows[0]
  return res.status(200).json({
    rows: rows.map((row) => ({
      ...row,
      puede_marcar_enviado: isAdmin && order.estado === 'Compra exitosa',
      puede_marcar_recibido: order.usuario_id === user(req) && order.estado === 'Compra exitosa'
    }))
  })
})
export const agregar_direccion = handle(async (req, res) => {
  const d = req.validated || parse(addressSchema, req.body)
  const created = await transaction(async (client) => {
    await client.query('SELECT id FROM sena.usuarios WHERE id=$1 FOR UPDATE', [user(req)])
    const exists = await client.query(
      'SELECT id FROM sena.direcciones_usuarios WHERE usuario_id=$1 AND telefono=$2',
      [user(req), d.telefono]
    )
    if (exists.rowCount) return false
    if (d.predeterminada)
      await client.query(
        'UPDATE sena.direcciones_usuarios SET predeterminada=false WHERE usuario_id=$1',
        [user(req)]
      )
    await client.query(
      'INSERT INTO sena.direcciones_usuarios (usuario_id,nombre_comprador,direccion,ciudad,codigo_postal,telefono,nota,predeterminada) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [
        user(req),
        d.nombre_comprador,
        d.direccion,
        d.ciudad,
        d.codigo_postal,
        d.telefono,
        d.nota ?? null,
        d.predeterminada
      ]
    )
    return true
  })
  return res.status(200).json(created ? 'direccion creada con exito' : 'ya existe')
})
export const eliminar_direccion = handle(async (req, res) => {
  const result = await DBPostgres.query(
    'DELETE FROM sena.direcciones_usuarios WHERE id=$1 AND usuario_id=$2 RETURNING id',
    [req.params.id, user(req)]
  )
  return res.status(200).json(result.rowCount ? 'borrado' : 'no existe')
})
export const obtener_direcciones = handle(async (req, res) => {
  const { rows } = await DBPostgres.query(
    'SELECT * FROM sena.direcciones_usuarios WHERE usuario_id=$1 ORDER BY predeterminada DESC, fecha_agregado DESC',
    [user(req)]
  )
  return res.status(200).json(rows)
})
export const editar_direccion_predeterminada = handle(async (req, res) => {
  const id = parse(uuid, req.body.id_direccion)
  await transaction(async (client) => {
    await client.query('SELECT id FROM sena.usuarios WHERE id=$1 FOR UPDATE', [user(req)])
    const owned = await client.query(
      'SELECT id FROM sena.direcciones_usuarios WHERE usuario_id=$1 AND id=$2',
      [user(req), id]
    )
    if (!owned.rowCount) throw new HttpError(404, 'Dirección no encontrada')
    await client.query(
      'UPDATE sena.direcciones_usuarios SET predeterminada=false WHERE usuario_id=$1',
      [user(req)]
    )
    await client.query(
      'UPDATE sena.direcciones_usuarios SET predeterminada=true WHERE usuario_id=$1 AND id=$2',
      [user(req), id]
    )
  })
  return res.status(200).json('exito')
})
export const marcar_enviado = handle(async (req, res) => {
  const id = sessionId(req.body.idcompra)
  await transaction(async (client) => {
    const { rows } = await client.query(
      'SELECT usuario_id,estado,enviado FROM sena.compras WHERE sesion_id_compra=$1 FOR UPDATE',
      [id]
    )
    if (!rows.length) throw new HttpError(404, 'Compra no encontrada')
    if (rows[0].estado !== 'Compra exitosa') throw new HttpError(409, 'La compra no está pagada')
    if (rows[0].enviado) return
    await client.query('UPDATE sena.compras SET enviado=true WHERE sesion_id_compra=$1', [id])
    await client.query(
      'INSERT INTO sena.notificaciones (usuario_id,titulo,descripcion) VALUES ($1,$2,$3)',
      [rows[0].usuario_id, 'Pedido enviado', 'Tu pedido ' + id + ' está en camino']
    )
  })
  return res.status(200).json('exito')
})
export const marcar_recibido = handle(async (req, res) => {
  const id = sessionId(req.body.idcompra)
  await transaction(async (client) => {
    const { rows } = await client.query(
      'SELECT usuario_id,enviado,recibido,estado FROM sena.compras WHERE sesion_id_compra=$1 AND usuario_id=$2 FOR UPDATE',
      [id, user(req)]
    )
    if (!rows.length) throw new HttpError(404, 'Compra no encontrada')
    if (!rows[0].enviado || rows[0].estado !== 'Compra exitosa')
      throw new HttpError(409, 'El pedido aún no está enviado')
    if (rows[0].recibido) return
    await client.query(
      'UPDATE sena.compras SET recibido=true WHERE sesion_id_compra=$1 AND usuario_id=$2',
      [id, user(req)]
    )
    await client.query(
      'INSERT INTO sena.notificaciones (usuario_id,titulo,descripcion) VALUES ($1,$2,$3)',
      [user(req), 'Pedido recibido', 'Tu pedido ' + id + ' ha sido notificado como recibido']
    )
  })
  return res.status(200).json('exito')
})
