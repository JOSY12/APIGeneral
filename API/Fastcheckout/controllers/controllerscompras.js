import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { DBPostgres, transaction } from '../../BDPostgres.js'
import { parse } from '../../src/validation.js'
import { HttpError, safeErrorResponse } from '../../src/http.js'
import { env } from '../../src/config/env.js'
import { requestKey } from '../../src/checkout.js'

// Snapshot of the existing independent storefront catalogue, including its original /10 price transform.
const catalog = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url), 'utf8'))
const inputSchema = z.object({
  compras: z
    .array(
      z.object({
        id: z.number().int().positive(),
        cantidad: z.number().int().min(1).max(100)
      })
    )
    .min(1)
    .max(100)
})

export async function comprarstripe(req, res) {
  try {
    if (!process.env.STRIPE_SECRET_KEY) throw new HttpError(503, 'Checkout no configurado')
    const origin = req.headers.origin
    if (!origin || !env.origins.includes(origin))
      throw new HttpError(403, 'Origen de compra no autorizado')
    const input = parse(inputSchema, req.body)
    const quantities = new Map()
    for (const row of input.compras)
      quantities.set(row.id, (quantities.get(row.id) || 0) + row.cantidad)
    const items = [...quantities]
      .sort((a, b) => a[0] - b[0])
      .map(([id, cantidad]) => {
        const product = catalog.find((p) => p.id === id)
        if (!product || cantidad > 100) throw new HttpError(400, 'Producto o cantidad inválidos')
        return { ...product, cantidad }
      })
    const total = items.reduce((sum, p) => sum + p.precio * 100 * p.cantidad, 0)
    const key = requestKey(req)
    const attempt = await transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,3))', [
        origin + ':' + key
      ])
      const old = await client.query(
        'SELECT * FROM sena.guest_checkout_intentos WHERE origen=$1 AND request_key=$2 FOR UPDATE',
        [origin, key]
      )
      if (old.rowCount) {
        if (JSON.stringify(old.rows[0].articulos) !== JSON.stringify(items)) {
          // jsonb key order is different: compare canonical ids and quantities instead.
          const before = old.rows[0].articulos.map((p) => [p.id, p.cantidad])
          if (JSON.stringify(before) !== JSON.stringify(items.map((p) => [p.id, p.cantidad])))
            throw new HttpError(409, 'Idempotency-Key ya usada para otro carrito')
        }
        if (['pagado', 'expirado'].includes(old.rows[0].estado))
          throw new HttpError(409, 'Intento completado o vencido')
        return old.rows[0]
      }
      const { rows } = await client.query(
        'INSERT INTO sena.guest_checkout_intentos (origen,request_key,articulos,importe_total) VALUES ($1,$2,$3,$4) RETURNING *',
        [origin, key, JSON.stringify(items), total]
      )
      return rows[0]
    })
    const session = await req.services.stripe.checkout.sessions.create(
      {
        line_items: attempt.articulos.map((p) => ({
          price_data: {
            currency: 'usd',
            unit_amount: p.precio * 100,
            product_data: {
              name: p.nombre,
              description: p.categoria,
              images: [p.img],
              metadata: { catalog_id: String(p.id) }
            }
          },
          quantity: p.cantidad
        })),
        mode: 'payment',
        payment_method_types: ['card'],
        metadata: { flow: 'fastcheckout', intento_guest_id: attempt.id },
        success_url: origin + '/exito',
        cancel_url: origin + '/fallo'
      },
      { idempotencyKey: 'fastcheckout_' + attempt.id }
    )
    if (!session.url) throw new HttpError(502, 'El proveedor no devolvió una URL de pago')
    await DBPostgres.query(
      "UPDATE sena.guest_checkout_intentos SET sesion_id=$1,estado='listo' WHERE id=$2 AND estado IN ('creado','listo')",
      [session.id, attempt.id]
    )
    return res.status(200).json(session.url)
  } catch (error) {
    return safeErrorResponse(req, res, error)
  }
}
