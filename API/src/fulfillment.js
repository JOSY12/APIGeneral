import { transaction } from '../BDPostgres.js'

const completeTypes = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded'
])
const expiredTypes = new Set(['checkout.session.expired', 'checkout.session.async_payment_failed'])
export async function allLineItems(stripe, sessionId) {
  const items = []
  let after
  do {
    const page = await stripe.checkout.sessions.listLineItems(sessionId, {
      limit: 100,
      expand: ['data.price.product'],
      ...(after ? { starting_after: after } : {})
    })
    items.push(...page.data)
    if (!page.has_more) return items
    if (!page.data.length || items.length >= 1000) throw new Error('INVALID_STRIPE_PAGINATION')
    after = page.data.at(-1).id
  } while (true)
}
function normalize(lines) {
  return lines.map((line) => {
    const product = line.price?.product
    const id = product?.metadata?.product_id
    if (
      typeof id !== 'string' ||
      !/^[0-9a-f-]{36}$/i.test(id) ||
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      !Number.isSafeInteger(line.price?.unit_amount) ||
      line.price.unit_amount <= 0 ||
      line.price.currency?.toLowerCase() !== 'usd'
    )
      throw new Error('INVALID_STRIPE_LINE')
    return {
      id,
      nombre: product.name,
      unit_amount: line.price.unit_amount,
      cantidad: line.quantity,
      foto: product.images?.[0] || null
    }
  })
}
function sameItems(expected, actual) {
  const key = (rows) =>
    rows.map((p) => [p.id, p.cantidad, p.unit_amount]).sort((a, b) => a[0].localeCompare(b[0]))
  return JSON.stringify(key(expected)) === JSON.stringify(key(actual))
}
async function recordEvent(client, event) {
  const row = await client.query(
    'INSERT INTO sena.webhook_eventos (proveedor,evento_id,tipo) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING evento_id',
    ['stripe', event.id, event.type]
  )
  return Boolean(row.rowCount)
}
export async function fulfillEvent(event, stripe) {
  if (!event?.id || typeof event.id !== 'string') throw new Error('INVALID_EVENT')
  if (!completeTypes.has(event.type) && !expiredTypes.has(event.type)) return { ignored: true }
  const session = event.data?.object
  if (!session?.id || (session.mode && session.mode !== 'payment')) return { ignored: true }
  const flow = session.metadata?.flow
  if (flow === 'fastcheckout') {
    return transaction(async (client) => {
      if (!(await recordEvent(client, event))) return { duplicate: true }
      const attempt = await client.query(
        'SELECT * FROM sena.guest_checkout_intentos WHERE id=$1 FOR UPDATE',
        [session.metadata.intento_guest_id]
      )
      if (!attempt.rowCount) throw new Error('GUEST_ATTEMPT_NOT_FOUND')
      const row = attempt.rows[0]
      if (row.sesion_id && row.sesion_id !== session.id) throw new Error('SESSION_MISMATCH')
      if (row.estado === 'pagado') return { duplicate: true }
      if (expiredTypes.has(event.type)) {
        await client.query(
          "UPDATE sena.guest_checkout_intentos SET estado='expirado' WHERE id=$1",
          [row.id]
        )
        return {}
      }
      if (session.payment_status !== 'paid') return { ignored: true }
      if (
        Number(row.importe_total) !== session.amount_total ||
        session.currency?.toLowerCase() !== 'usd'
      )
        throw new Error('GUEST_AMOUNT_MISMATCH')
      await client.query(
        "UPDATE sena.guest_checkout_intentos SET estado='pagado',sesion_id=$1 WHERE id=$2",
        [session.id, row.id]
      )
      return {}
    })
  }
  // Sessions issued by the previous version carry userid but no attempt ID.
  const userId = session.metadata?.userid
  if (!userId || (flow && flow !== 'sena')) return { ignored: true }
  if (expiredTypes.has(event.type)) {
    return transaction(async (client) => {
      if (!(await recordEvent(client, event))) return { duplicate: true }
      if (session.metadata.intento_id) {
        const changed = await client.query(
          "UPDATE sena.checkout_intentos SET estado='expirado' WHERE id=$1 AND usuario_id=$2 AND estado IN ('creado','listo') RETURNING id",
          [session.metadata.intento_id, userId]
        )
        if (changed.rowCount)
          await client.query(
            "UPDATE sena.reservas_stock SET estado='liberada' WHERE intento_id=$1 AND estado='activa'",
            [session.metadata.intento_id]
          )
      }
      return {}
    })
  }
  if (session.payment_status !== 'paid') return { ignored: true }
  if (session.currency?.toLowerCase() !== 'usd') throw new Error('UNSUPPORTED_CURRENCY')
  const items = normalize(await allLineItems(stripe, session.id))
  if (
    !items.length ||
    items.reduce((sum, p) => sum + p.unit_amount * p.cantidad, 0) !== session.amount_total
  )
    throw new Error('AMOUNT_MISMATCH')
  if (new Set(items.map((p) => p.id)).size !== items.length)
    throw new Error('DUPLICATE_STRIPE_PRODUCT')
  const paymentId =
    typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id
  if (!paymentId) throw new Error('MISSING_PAYMENT')
  return transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,4))', [session.id])
    if (!(await recordEvent(client, event))) return { duplicate: true }
    const existing = await client.query(
      'SELECT id,procesada_en FROM sena.compras WHERE sesion_id_compra=$1 FOR UPDATE',
      [session.id]
    )
    if (existing.rowCount) {
      if (!existing.rows[0].procesada_en) {
        // Old partially applied transactions cannot safely have their stock deducted again.
        await client.query('UPDATE sena.compras SET requiere_revision=true WHERE id=$1', [
          existing.rows[0].id
        ])
        return { review: true, legacy: true }
      }
      return { duplicate: true }
    }
    let address
    let attempt
    if (session.metadata.intento_id) {
      const result = await client.query(
        'SELECT * FROM sena.checkout_intentos WHERE id=$1 AND usuario_id=$2 FOR UPDATE',
        [session.metadata.intento_id, userId]
      )
      attempt = result.rows[0]
      if (!attempt || (attempt.sesion_id && attempt.sesion_id !== session.id))
        throw new Error('ATTEMPT_MISMATCH')
      if (
        Number(attempt.importe_total) !== session.amount_total ||
        !sameItems(attempt.articulos, items)
      )
        throw new Error('ATTEMPT_AMOUNT_MISMATCH')
      address = attempt.direccion
    } else {
      const result = await client.query(
        'SELECT * FROM sena.direcciones_usuarios WHERE usuario_id=$1 AND predeterminada=true',
        [userId]
      )
      if (result.rowCount !== 1) throw new Error('LEGACY_ADDRESS_MISSING')
      address = result.rows[0]
    }
    const products = await client.query(
      'SELECT id,stock FROM sena.productos WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE',
      [items.map((p) => p.id)]
    )
    if (products.rowCount !== items.length) throw new Error('PAID_PRODUCT_MISSING')
    let review = false
    for (const p of items) {
      const stock = products.rows.find((row) => row.id === p.id).stock
      const held = await client.query(
        "SELECT COALESCE(SUM(cantidad),0) AS unidades FROM sena.reservas_stock WHERE producto_id=$1 AND estado='activa' AND expira_en>now() AND ($2::uuid IS NULL OR intento_id<>$2)",
        [p.id, attempt?.id || null]
      )
      if (stock - Number(held.rows[0].unidades) < p.cantidad) review = true
    }
    await client.query(
      'INSERT INTO sena.compras (usuario_id,sesion_id_compra,pago_id_compra,estado,procesada_en,requiere_revision) VALUES ($1,$2,$3,$4,now(),$5)',
      [
        userId,
        session.id,
        paymentId,
        review ? 'Pago recibido - revisión de stock' : 'Compra exitosa',
        review
      ]
    )
    await client.query(
      'INSERT INTO sena.direcciones_compras (id,nombre_comprador,ciudad,direccion,nota,telefono,codigo_postal) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [
        session.id,
        address.nombre_comprador,
        address.ciudad,
        address.direccion,
        address.nota || null,
        address.telefono,
        address.codigo_postal
      ]
    )
    for (const p of items) {
      await client.query(
        'INSERT INTO sena.compras_productos (sesion_id_compra,producto_id,cantidad,precio_unitario,nombre_producto,imagen_producto) VALUES ($1,$2,$3,$4,$5,$6)',
        [session.id, p.id, p.cantidad, p.unit_amount / 100, p.nombre, p.foto]
      )
      if (!review) {
        const updated = await client.query(
          "UPDATE sena.productos SET stock=stock-$1,estado=CASE WHEN stock-$1=0 THEN 'Agotado' ELSE estado END WHERE id=$2 AND stock>=$1 RETURNING id",
          [p.cantidad, p.id]
        )
        if (!updated.rowCount) throw new Error('STOCK_CONFLICT')
        await client.query(
          'DELETE FROM sena.carritos_productos WHERE carrito_id=$1 AND producto_id=$2 AND cantidad<=$3',
          [userId, p.id, p.cantidad]
        )
        await client.query(
          'UPDATE sena.carritos_productos SET cantidad=cantidad-$3 WHERE carrito_id=$1 AND producto_id=$2 AND cantidad>$3',
          [userId, p.id, p.cantidad]
        )
      }
    }
    if (attempt) {
      await client.query('UPDATE sena.checkout_intentos SET estado=$1,sesion_id=$2 WHERE id=$3', [
        review ? 'revision' : 'completado',
        session.id,
        attempt.id
      ])
      await client.query('UPDATE sena.reservas_stock SET estado=$1 WHERE intento_id=$2', [
        review ? 'liberada' : 'consumida',
        attempt.id
      ])
    }
    await client.query(
      'INSERT INTO sena.notificaciones (usuario_id,titulo,descripcion) VALUES ($1,$2,$3)',
      [
        userId,
        review ? 'Compra pendiente de revisión' : 'Compra exitosa',
        review
          ? 'Recibimos tu pago. Estamos revisando la disponibilidad de tu pedido.'
          : 'Compra finalizada exitosamente: ' + session.id
      ]
    )
    return { review }
  })
}
