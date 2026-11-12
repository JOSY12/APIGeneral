import { randomUUID } from 'node:crypto'
import { DBPostgres, transaction } from '../BDPostgres.js'
import { env } from './config/env.js'
import { HttpError } from './http.js'
import { parse, uuid } from './validation.js'

export function requestKey(req) {
  const value = req.get('Idempotency-Key') || randomUUID()
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(value)) throw new HttpError(400, 'Idempotency-Key inválida')
  return value
}
export async function createCheckout(req, userId) {
  if (!process.env.STRIPE_SECRET_KEY || !env.stripeRedirect)
    throw new HttpError(503, 'Checkout no configurado')
  const redirect = new URL(env.stripeRedirect)
  if (!['http:', 'https:'].includes(redirect.protocol) || redirect.username || redirect.password)
    throw new HttpError(503, 'Destino de retorno inválido')
  const selected = req.body?.idproducto
  if (selected) parse(uuid, selected)
  const key = requestKey(req)
  const attempt = await transaction(async (client) => {
    // Serialize idempotent retries even before the attempt row exists.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,2))', [userId + ':' + key])
    const existing = await client.query(
      'SELECT * FROM sena.checkout_intentos WHERE usuario_id=$1 AND request_key=$2 FOR UPDATE',
      [userId, key]
    )
    if (existing.rowCount) {
      const row = existing.rows[0]
      if (!['creado', 'listo'].includes(row.estado) || new Date(row.expira_en) <= new Date())
        throw new HttpError(409, 'Intento vencido o completado; inicia uno nuevo')
      return row
    }
    const address = await client.query(
      'SELECT * FROM sena.direcciones_usuarios WHERE usuario_id=$1 AND predeterminada=true',
      [userId]
    )
    if (address.rowCount !== 1)
      throw new HttpError(400, 'no tienes una direccion de envio predeterminada')
    const account = await client.query('SELECT email FROM sena.usuarios WHERE id=$1', [userId])
    if (!account.rowCount) throw new HttpError(404, 'Usuario no encontrado')
    if (!account.rows[0].email)
      throw new HttpError(400, 'Agrega un correo a tu cuenta antes de iniciar una compra')
    const cart = await client.query(
      'SELECT cp.producto_id,cp.cantidad FROM sena.carritos_productos cp WHERE cp.carrito_id=$1' +
        (selected ? ' AND cp.producto_id=$2' : '') +
        ' ORDER BY cp.producto_id',
      selected ? [userId, selected] : [userId]
    )
    if (!cart.rowCount || cart.rowCount > 100)
      throw new HttpError(400, 'El carrito está vacío o contiene demasiados productos')
    const ids = cart.rows.map((x) => x.producto_id)
    const products = await client.query(
      'SELECT p.*,(SELECT ip.url FROM sena.imagenes_producto ip WHERE ip.producto_id=p.id LIMIT 1) AS foto FROM sena.productos p WHERE p.id=ANY($1::uuid[]) ORDER BY p.id FOR UPDATE OF p',
      [ids]
    )
    const items = []
    for (const p of products.rows) {
      const quantity = cart.rows.find((x) => x.producto_id === p.id).cantidad
      if (
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 10000 ||
        p.estado !== 'Disponible' ||
        !Number.isSafeInteger(p.precio) ||
        p.precio < 1
      )
        throw new HttpError(400, 'Producto o cantidad inválidos')
      const held = await client.query(
        "SELECT COALESCE(SUM(cantidad),0) AS unidades FROM sena.reservas_stock WHERE producto_id=$1 AND estado='activa' AND expira_en>now()",
        [p.id]
      )
      if (p.stock - Number(held.rows[0].unidades) < quantity)
        throw new HttpError(409, 'Stock insuficiente: ' + p.nombre)
      items.push({
        id: p.id,
        nombre: p.nombre,
        precio: p.precio,
        unit_amount: p.precio * 100,
        cantidad: quantity,
        foto: p.foto
      })
    }
    if (items.length !== ids.length) throw new HttpError(400, 'Producto no disponible')
    const total = items.reduce((sum, item) => sum + item.unit_amount * item.cantidad, 0)
    if (!Number.isSafeInteger(total) || total > 99999999)
      throw new HttpError(400, 'Importe fuera de los límites del proveedor')
    const { rows } = await client.query(
      "INSERT INTO sena.checkout_intentos (usuario_id,request_key,importe_total,articulos,direccion,email,expira_en) VALUES ($1,$2,$3,$4,$5,$6,now()+interval '35 minutes') RETURNING *",
      [
        userId,
        key,
        total,
        JSON.stringify(items),
        JSON.stringify(address.rows[0]),
        account.rows[0].email
      ]
    )
    for (const item of items)
      await client.query(
        'INSERT INTO sena.reservas_stock (intento_id,producto_id,cantidad,expira_en) VALUES ($1,$2,$3,$4)',
        [rows[0].id, item.id, item.cantidad, rows[0].expira_en]
      )
    return rows[0]
  })
  const stripe = req.services.stripe
  // Stable payload and key across retries, including failures after Stripe accepted the request.
  const params = {
    line_items: attempt.articulos.map((p) => ({
      price_data: {
        currency: attempt.moneda,
        unit_amount: p.unit_amount,
        product_data: {
          name: p.nombre,
          ...(p.foto ? { images: [p.foto] } : {}),
          metadata: { product_id: p.id }
        }
      },
      quantity: p.cantidad
    })),
    payment_method_types: ['card'],
    customer_email: attempt.email,
    mode: 'payment',
    success_url: env.stripeRedirect.replace(/\/$/, '') + '/u/compras',
    cancel_url: env.stripeRedirect.replace(/\/$/, '') + '/u/carrito',
    expires_at: Math.floor(new Date(attempt.expira_en).getTime() / 1000) - 60,
    metadata: { userid: userId, intento_id: attempt.id, flow: 'sena' },
    payment_intent_data: { metadata: { userid: userId, intento_id: attempt.id, flow: 'sena' } }
  }
  const session = await stripe.checkout.sessions.create(params, {
    idempotencyKey: 'apigeneral_' + attempt.id
  })
  await DBPostgres.query(
    "UPDATE sena.checkout_intentos SET sesion_id=$1,estado='listo' WHERE id=$2 AND estado IN ('creado','listo')",
    [session.id, attempt.id]
  )
  if (!session.url) throw new HttpError(502, 'El proveedor no devolvió una URL de pago')
  return session.url
}
