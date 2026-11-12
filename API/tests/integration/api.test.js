import test, { before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHmac } from 'node:crypto'
import dotenv from 'dotenv'
import pg from 'pg'
import request from 'supertest'
import Stripe from 'stripe'
import { assertLocalDatabase } from '../../scripts/guard-local.js'

const local = dotenv.parse(await readFile(new URL('../../.env.local', import.meta.url)))
if (process.env.TEST_DATABASE_URL) local.TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
assertLocalDatabase(local.TEST_DATABASE_URL, 'apigeneral_test')
process.env.DATABASE_URL = local.TEST_DATABASE_URL
process.env.NODE_ENV = 'test'
process.env.STRIPE_SECRET_KEY = 'sk_test_offline'
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_offline_fixture'
const clerkSecret = Buffer.from('offline_clerk_webhook_fixture').toString('base64')
process.env.CLERK_WEBHOOK_SIGNING_SECRET = 'whsec_' + clerkSecret
const { createApp } = await import('../../src/app.js')
const { DBPostgres } = await import('../../BDPostgres.js')
const { migrate } = await import('../../scripts/migrate.js')
const sql = new pg.Pool({ connectionString: local.TEST_DATABASE_URL })
const product = '22222222-2222-4222-8222-222222222222'
const hidden = '33333333-3333-4333-8333-333333333333'
const originalAddress = '55555555-5555-4555-8555-555555555555'
const seed = await readFile(new URL('../../database/seed.local.sql', import.meta.url), 'utf8')
let app, calls, sessions, sequence
const signer = new Stripe('sk_test_offline')
const clerk = { users: { updateUser: async () => ({}), deleteUser: async () => ({}) } }
function providers() {
  return {
    webhooks: signer.webhooks,
    checkout: {
      sessions: {
        create: async (params, options) => {
          calls.push({ params, options })
          const same = [...sessions.values()].find((s) => s.key === options.idempotencyKey)
          if (same) return same
          const id = 'cs_test_' + ++sequence
          const value = {
            id,
            url: 'https://checkout.stripe.com/' + id,
            key: options.idempotencyKey,
            params
          }
          sessions.set(id, value)
          return value
        },
        listLineItems: async (id) => ({
          data: sessions.get(id).params.line_items.map((p, i) => ({
            id: 'li_' + i,
            quantity: p.quantity,
            price: {
              unit_amount: p.price_data.unit_amount,
              currency: p.price_data.currency,
              product: p.price_data.product_data
            }
          })),
          has_more: false
        })
      }
    }
  }
}
const as = (method, path, id = 'user_buyer') =>
  request(app)[method](path).set('Origin', 'http://localhost:5173').set('X-Test-User', id)
function eventFor(sessionId, eventId = 'evt_paid') {
  const session = sessions.get(sessionId)
  const params = session.params
  return {
    id: eventId,
    type: 'checkout.session.completed',
    data: {
      object: {
        id: sessionId,
        mode: 'payment',
        payment_status: 'paid',
        currency: 'usd',
        payment_intent: 'pi_' + sessionId,
        amount_total: params.line_items.reduce(
          (sum, p) => sum + p.price_data.unit_amount * p.quantity,
          0
        ),
        metadata: params.metadata
      }
    }
  }
}
function deliver(event) {
  const payload = JSON.stringify(event)
  const signature = signer.webhooks.generateTestHeaderString({
    payload,
    secret: process.env.STRIPE_WEBHOOK_SECRET
  })
  return request(app)
    .post('/sena/stripe/webhook')
    .set('Content-Type', 'application/json')
    .set('stripe-signature', signature)
    .send(payload)
}
function clerkEvent(type, id = 'user_new', updated = Date.now()) {
  return {
    type,
    timestamp: updated,
    data: {
      id,
      updated_at: updated,
      email_addresses: [{ id: 'email_1', email_address: id + '@example.invalid' }],
      primary_email_address_id: 'email_1',
      first_name: 'Nuevo',
      last_name: 'Local',
      username: id,
      image_url: null,
      public_metadata: { administrador: false, baneado: false, rol: 'Comprador' }
    }
  }
}
function deliverClerk(event, id = 'msg_' + Date.now()) {
  const body = JSON.stringify(event),
    timestamp = String(Math.floor(Date.now() / 1000))
  const signature = createHmac('sha256', Buffer.from(clerkSecret, 'base64'))
    .update(id + '.' + timestamp + '.' + body)
    .digest('base64')
  return request(app)
    .post('/sena/clerk/webhook')
    .set('Content-Type', 'application/json')
    .set('svix-id', id)
    .set('svix-timestamp', timestamp)
    .set('svix-signature', 'v1,' + signature)
    .send(body)
}
before(async () => {
  await sql.query(
    "DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF; END $$;"
  )
  const exists = await sql.query("SELECT to_regclass('sena.usuarios') AS t")
  if (!exists.rows[0].t) {
    const dump = (
      await readFile(new URL('../../database/schema.original.sql', import.meta.url), 'utf8')
    )
      .replace(/^\\(?:un)?restrict .*$/gm, '')
      .replace('CREATE SCHEMA public;', 'CREATE SCHEMA IF NOT EXISTS public;')
    await sql.query(dump)
  }
  await migrate(local.TEST_DATABASE_URL)
})
beforeEach(async () => {
  // The hostname AND database name were checked above. Never truncate the manual local DB.
  await sql.query(
    'TRUNCATE sena.usuarios,sena.categorias,sena.productos,sena.webhook_eventos,sena.clerk_sync_state,sena.request_limits,sena.guest_checkout_intentos CASCADE'
  )
  await sql.query(seed)
  calls = []
  sessions = new Map()
  sequence = 0
  app = createApp({
    authenticate: (req, res, next) => next(),
    readAuth: (req) => ({ userId: req.get('X-Test-User') || null }),
    stripe: providers(),
    clerk
  })
})
after(async () => {
  await sql.end()
  await DBPostgres.end()
})

test('public health, catalogue, category-name filters and hidden product protection', async () => {
  assert.equal((await request(app).get('/health')).status, 200)
  const response = await request(app).get('/sena/pu/productos').query({ 'Categorias[]': 'Demo' })
  assert.equal(response.status, 200)
  assert.equal(response.body.Productos.length, 1)
  assert.equal((await request(app).get('/sena/pu/productos/' + hidden)).status, 404)
  assert.equal((await request(app).get('/sena/pu/productos').query({ Pagina: -1 })).status, 400)
})
test('anonymous, buyer, banned and administrator access are distinct', async () => {
  assert.equal((await request(app).get('/sena/u/usuarios')).status, 401)
  assert.equal((await as('get', '/sena/u/usuarios')).status, 403)
  assert.equal((await as('get', '/sena/u/perfil', 'user_banned')).status, 403)
  assert.equal((await as('get', '/sena/u/usuarios', 'user_admin')).status, 200)
  assert.equal((await request(app).get('/sena/pu/productos_admin')).status, 401)
  assert.equal((await as('get', '/sena/pu/productos_admin')).status, 403)
  assert.equal((await as('get', '/sena/pu/productos_admin', 'user_admin')).status, 200)
})
test('SQL apostrophes are data, and the legacy category delete URL still works', async () => {
  const created = await as('post', '/sena/p/crear_categoria', 'user_admin').send({
    nombre: "O'Reilly"
  })
  assert.equal(created.status, 200)
  const row = await sql.query('SELECT id FROM sena.categorias WHERE nombre=$1', ["O'Reilly"])
  assert.equal(row.rowCount, 1)
  assert.equal(
    (await as('delete', '/sena/p/borrar_categoria/:' + row.rows[0].id, 'user_admin')).status,
    200
  )
})

test('administrator user listings include stable identity and separate nullable names', async () => {
  const response = await as('get', '/sena/u/usuarios', 'user_admin')
  assert.equal(response.status, 200)
  const buyer = response.body.usuarios.find((row) => row.id === 'user_buyer')
  assert.equal(buyer.nombre, 'Comprador demo')
  assert.equal(buyer.apellido, 'Local')
  assert.equal(buyer.administrador, false)
})
test('product validation and multi-table edits roll back on relational errors', async () => {
  assert.equal(
    (await as('post', '/sena/p/crear_producto', 'user_admin').send({ nombre: 'Algo' })).status,
    400
  )
  const result = await as('put', '/sena/p/productos/' + product, 'user_admin').send({
    nombre: 'Nuevo nombre',
    precio: 25,
    stock: 0,
    estado: 'Agotado',
    descripcion: 'Cambio válido salvo la categoría',
    fotos: [{ public_id: 'new', url: 'https://example.org/new.png' }],
    categorias: [{ id: '99999999-9999-4999-8999-999999999999' }]
  })
  assert.equal(result.status, 400)
  assert.equal(
    (await sql.query('SELECT nombre FROM sena.productos WHERE id=$1', [product])).rows[0].nombre,
    'Producto demo local'
  )
  assert.equal(
    (
      await sql.query('SELECT public_id FROM sena.imagenes_producto WHERE producto_id=$1', [
        product
      ])
    ).rows[0].public_id,
    'demo/local'
  )
})
test('invalid default address leaves the previous address unchanged', async () => {
  assert.equal(
    (
      await as('put', '/sena/u/predeterminar_direccion').send({
        id_direccion: '99999999-9999-4999-8999-999999999999'
      })
    ).status,
    404
  )
  assert.equal(
    (
      await sql.query('SELECT predeterminada FROM sena.direcciones_usuarios WHERE id=$1', [
        originalAddress
      ])
    ).rows[0].predeterminada,
    true
  )
})
test('negative quantities are rejected and duplicate favourites are idempotent', async () => {
  assert.equal(
    (await as('put', '/sena/u/carrito_cantidad').send({ idproducto: product, cantidad: -1 }))
      .status,
    400
  )
  await Promise.all(
    [1, 2].map(() => as('post', '/sena/u/agregar_favorito').send({ idfavorito: product }))
  )
  assert.equal(
    (await sql.query("SELECT count(*)::int AS n FROM sena.favoritos WHERE usuario_id='user_buyer'"))
      .rows[0].n,
    1
  )
})
test('checkout checks shipping first and retries with stable provider idempotency', async () => {
  await sql.query(
    "UPDATE sena.direcciones_usuarios SET predeterminada=false WHERE usuario_id='user_buyer'"
  )
  assert.equal((await as('post', '/sena/stripe_compras/comprar').send({})).status, 400)
  assert.equal(calls.length, 0)
  await sql.query('UPDATE sena.direcciones_usuarios SET predeterminada=true WHERE id=$1', [
    originalAddress
  ])
  const a = await as('post', '/sena/stripe_compras/comprar')
    .set('Idempotency-Key', 'retry_1')
    .send({})
  const b = await as('post', '/sena/stripe_compras/comprar')
    .set('Idempotency-Key', 'retry_1')
    .send({})
  assert.equal(a.status, 200)
  assert.equal(b.status, 200)
  assert.equal(a.body, b.body)
  assert.equal(calls[0].options.idempotencyKey, calls[1].options.idempotencyKey)
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM sena.reservas_stock')).rows[0].n, 1)
})
test('concurrent buyers cannot reserve the same last unit', async () => {
  await sql.query('UPDATE sena.productos SET stock=1 WHERE id=$1', [product])
  const responses = await Promise.all(
    ['user_buyer', 'user_other'].map((id) =>
      as('post', '/sena/stripe_compras/comprar', id).send({})
    )
  )
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409])
})
test('signed payment fulfillment is atomic, idempotent and preserves historical prices', async () => {
  assert.equal((await as('post', '/sena/stripe_compras/comprar').send({})).status, 200)
  const event = eventFor('cs_test_1')
  assert.equal((await deliver(event)).status, 200)
  assert.equal((await deliver(event)).status, 200)
  assert.equal((await deliver({ ...event, id: 'evt_duplicate_object' })).status, 200)
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM sena.compras')).rows[0].n, 1)
  assert.equal(
    (await sql.query('SELECT stock FROM sena.productos WHERE id=$1', [product])).rows[0].stock,
    9
  )
  await sql.query('UPDATE sena.productos SET precio=90 WHERE id=$1', [product])
  const detail = await as('get', '/sena/u/detalle_compra/cs_test_1')
  assert.equal(detail.status, 200)
  assert.equal(detail.body.rows[0].precio, 20)
  assert.equal(detail.body.rows[0].puede_marcar_enviado, false)
  assert.equal(detail.body.rows[0].puede_marcar_recibido, true)
  const adminDetail = await as('get', '/sena/u/detalle_compra/cs_test_1', 'user_admin')
  assert.equal(adminDetail.status, 200)
  assert.equal(adminDetail.body.rows[0].precio, 20)
  assert.equal(adminDetail.body.rows[0].puede_marcar_enviado, true)
  assert.equal(adminDetail.body.rows[0].puede_marcar_recibido, false)
  assert.equal((await as('get', '/sena/u/detalle_compra/cs_test_1', 'user_other')).status, 404)
  assert.equal(
    (await as('put', '/sena/u/marcar_enviado').send({ idcompra: 'cs_test_1' })).status,
    403
  )
  assert.equal(
    (await as('put', '/sena/u/marcar_enviado', 'user_admin').send({ idcompra: 'cs_test_1' }))
      .status,
    200
  )
  assert.equal(
    (await as('put', '/sena/u/marcar_recibido', 'user_other').send({ idcompra: 'cs_test_1' }))
      .status,
    404
  )
  assert.equal(
    (await as('put', '/sena/u/marcar_recibido', 'user_admin').send({ idcompra: 'cs_test_1' }))
      .status,
    404
  )
  assert.equal(
    (await as('put', '/sena/u/marcar_recibido').send({ idcompra: 'cs_test_1' })).status,
    200
  )
  assert.equal((await as('delete', '/sena/p/productos/' + product, 'user_admin')).status, 409)
  await assert.rejects(
    sql.query('DELETE FROM sena.productos WHERE id=$1', [product]),
    (error) => error.code === '23503'
  )
  await assert.rejects(
    sql.query("DELETE FROM sena.usuarios WHERE id='user_buyer'"),
    (error) => error.code === '23503'
  )
})
test('failure halfway through fulfillment rolls back and the same event can repair it', async () => {
  await as('post', '/sena/stripe_compras/comprar').send({})
  await sql.query(
    "CREATE OR REPLACE FUNCTION sena.test_fail_item() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END; $$; CREATE TRIGGER test_fail_item BEFORE INSERT ON sena.compras_productos FOR EACH ROW EXECUTE FUNCTION sena.test_fail_item();"
  )
  try {
    assert.equal((await deliver(eventFor('cs_test_1'))).status, 500)
    assert.equal((await sql.query('SELECT count(*)::int AS n FROM sena.compras')).rows[0].n, 0)
    assert.equal(
      (await sql.query('SELECT stock FROM sena.productos WHERE id=$1', [product])).rows[0].stock,
      10
    )
    assert.equal(
      (
        await sql.query(
          "SELECT count(*)::int AS n FROM sena.webhook_eventos WHERE proveedor='stripe'"
        )
      ).rows[0].n,
      0
    )
  } finally {
    await sql.query(
      'DROP TRIGGER test_fail_item ON sena.compras_productos; DROP FUNCTION sena.test_fail_item();'
    )
  }
  assert.equal((await deliver(eventFor('cs_test_1'))).status, 200)
  assert.equal(
    (await sql.query('SELECT count(*)::int AS n FROM sena.compras_productos')).rows[0].n,
    1
  )
})
test('invalid signatures finish immediately and cannot update users or orders', async () => {
  assert.equal(
    (await request(app).post('/sena/stripe/webhook').send({ type: 'checkout.session.completed' }))
      .status,
    400
  )
  assert.equal(
    (await request(app).post('/sena/clerk/webhook').send(clerkEvent('user.updated'))).status,
    400
  )
  assert.equal(
    (await sql.query('SELECT count(*)::int AS n FROM sena.webhook_eventos')).rows[0].n,
    0
  )
})
test('Clerk signatures, duplicates, lowercase roles and stale events work against real PostgreSQL', async () => {
  const event = clerkEvent('user.created', 'user_new', 10000)
  assert.equal((await deliverClerk(event, 'msg_create')).status, 200)
  assert.equal((await deliverClerk(event, 'msg_create')).status, 200)
  const updated = clerkEvent('user.updated', 'user_new', 20000)
  updated.data.first_name = 'Actualizado'
  assert.equal((await deliverClerk(updated, 'msg_update')).status, 200)
  assert.equal((await deliverClerk(event, 'msg_old')).status, 200)
  const row = (await sql.query("SELECT nombre FROM sena.usuarios WHERE id='user_new'")).rows[0]
  assert.equal(row.nombre, 'Actualizado')
  assert.equal(
    (await sql.query("SELECT rol FROM sena.atributos_usuarios WHERE id='user_new'")).rows[0].rol,
    'comprador'
  )
  const deleted = { type: 'user.deleted', timestamp: 30000, data: { id: 'user_new' } }
  assert.equal((await deliverClerk(deleted, 'msg_delete')).status, 200)
  assert.equal((await deliverClerk(updated, 'msg_late_update')).status, 200)
  assert.equal(
    (await sql.query("SELECT nombre FROM sena.usuarios WHERE id='user_new'")).rows[0].nombre,
    'Usuario eliminado'
  )
})
test('Clerk users without email synchronize, deduplicate and acquire email on update', async () => {
  const event = clerkEvent('user.created', 'user_without_email', 10000)
  event.data.email_addresses = []
  event.data.first_name = null
  event.data.username = null
  assert.equal((await deliverClerk(event, 'msg_no_email')).status, 200)
  assert.equal((await deliverClerk(event, 'msg_no_email')).status, 200)
  const row = (
    await sql.query('SELECT email,nombre FROM sena.usuarios WHERE id=$1', [event.data.id])
  ).rows[0]
  assert.deepEqual(row, { email: null, nombre: 'Usuario' })
  assert.equal(
    (await sql.query('SELECT rol FROM sena.atributos_usuarios WHERE id=$1', [event.data.id]))
      .rows[0].rol,
    'comprador'
  )
  assert.equal(
    (
      await sql.query('SELECT count(*)::int AS n FROM sena.notificaciones WHERE usuario_id=$1', [
        event.data.id
      ])
    ).rows[0].n,
    1
  )
  // A second email-less account must not collide with a synthetic email or UNIQUE.
  event.data.id = 'user_without_email_2'
  assert.equal((await deliverClerk(event, 'msg_no_email_2')).status, 200)
  const updated = clerkEvent('user.updated', 'user_without_email', 20000)
  assert.equal((await deliverClerk(updated, 'msg_email_added')).status, 200)
  assert.equal(
    (await sql.query('SELECT email FROM sena.usuarios WHERE id=$1', [updated.data.id])).rows[0]
      .email,
    updated.data.email_addresses[0].email_address
  )
})

test('an email-less buyer cannot reserve inventory or create a Stripe session', async () => {
  await sql.query("UPDATE sena.usuarios SET email=NULL WHERE id='user_buyer'")
  const response = await as('post', '/sena/stripe_compras/comprar').send({})
  assert.equal(response.status, 400)
  assert.match(response.body.error, /correo/)
  assert.equal(calls.length, 0)
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM sena.reservas_stock')).rows[0].n, 0)
  assert.equal(
    (await sql.query('SELECT count(*)::int AS n FROM sena.checkout_intentos')).rows[0].n,
    0
  )
})

test('guest checkout keeps the existing payload but ignores manipulated prices and images', async () => {
  const response = await request(app)
    .post('/fastcheckout/compras/stripe')
    .set('Origin', 'http://localhost:5173')
    .send({
      compras: [
        {
          id: 1,
          nombre: 'Manipulado',
          precio: 0.01,
          img: 'https://attacker.invalid/evil',
          cantidad: 2
        }
      ]
    })
  assert.equal(response.status, 200)
  assert.equal(typeof response.body, 'string')
  assert.equal(calls[0].params.line_items[0].price_data.unit_amount, 2000)
  assert.equal(calls[0].params.line_items[0].price_data.product_data.name, 'Nike Air Monarch IV')
  assert.equal((await deliver(eventFor('cs_test_1'))).status, 200)
  assert.equal(
    (await sql.query('SELECT estado FROM sena.guest_checkout_intentos')).rows[0].estado,
    'pagado'
  )
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM sena.compras')).rows[0].n, 0)
})
test('body size, CORS and durable request limits are enforced', async () => {
  assert.equal(
    (
      await request(app)
        .post('/fastcheckout/compras/stripe')
        .set('Origin', 'https://attacker.invalid')
        .send({})
    ).status,
    403
  )
  assert.equal(
    (
      await request(app)
        .post('/fastcheckout/compras/stripe')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ x: 'x'.repeat(270000) }))
    ).status,
    413
  )
  for (let i = 0; i < 60; i++)
    await request(app)
      .post('/fastcheckout/compras/stripe')
      .set('Origin', 'http://localhost:5173')
      .send({ compras: [] })
  const limited = await request(app)
    .post('/fastcheckout/compras/stripe')
    .set('Origin', 'http://localhost:5173')
    .send({ compras: [] })
  assert.equal(limited.status, 429)
  assert.ok(limited.headers['retry-after'])
})
test('concurrent signed deliveries create a single purchase and stock movement', async () => {
  await as('post', '/sena/stripe_compras/comprar').send({})
  const responses = await Promise.all([
    deliver(eventFor('cs_test_1', 'evt_race_a')),
    deliver(eventFor('cs_test_1', 'evt_race_b'))
  ])
  assert.deepEqual(
    responses.map((r) => r.status),
    [200, 200]
  )
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM sena.compras')).rows[0].n, 1)
  assert.equal(
    (await sql.query('SELECT stock FROM sena.productos WHERE id=$1', [product])).rows[0].stock,
    9
  )
})
test('expiration releases reservations without mutating stock', async () => {
  await sql.query('UPDATE sena.productos SET stock=1 WHERE id=$1', [product])
  await as('post', '/sena/stripe_compras/comprar').send({})
  const event = eventFor('cs_test_1', 'evt_expired')
  event.type = 'checkout.session.expired'
  assert.equal((await deliver(event)).status, 200)
  assert.equal(
    (await sql.query('SELECT estado FROM sena.reservas_stock')).rows[0].estado,
    'liberada'
  )
  assert.equal(
    (await as('post', '/sena/stripe_compras/comprar', 'user_other').send({})).status,
    200
  )
})
test('a paid stock conflict remains recorded for review instead of going negative', async () => {
  await as('post', '/sena/stripe_compras/comprar').send({})
  await sql.query('UPDATE sena.productos SET stock=0 WHERE id=$1', [product])
  const result = await deliver(eventFor('cs_test_1'))
  assert.equal(result.status, 200)
  assert.equal(result.body.review, true)
  const purchase = (await sql.query('SELECT requiere_revision,estado FROM sena.compras')).rows[0]
  assert.equal(purchase.requiere_revision, true)
  assert.equal(
    (await sql.query('SELECT stock FROM sena.productos WHERE id=$1', [product])).rows[0].stock,
    0
  )
})
test('signed events with inconsistent paid amounts cannot fulfill orders', async () => {
  await as('post', '/sena/stripe_compras/comprar').send({})
  const event = eventFor('cs_test_1')
  event.data.object.amount_total = 1
  assert.equal((await deliver(event)).status, 500)
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM sena.compras')).rows[0].n, 0)
})
test('sessions issued by the old API remain processable', async () => {
  await as('post', '/sena/stripe_compras/comprar').send({})
  sessions.get('cs_test_1').params.metadata = { userid: 'user_buyer' }
  await sql.query('DELETE FROM sena.reservas_stock;DELETE FROM sena.checkout_intentos;')
  assert.equal((await deliver(eventFor('cs_test_1'))).status, 200)
  assert.equal(
    (await sql.query('SELECT stock FROM sena.productos WHERE id=$1', [product])).rows[0].stock,
    9
  )
})
test('legacy partial purchases are flagged and are not charged against stock twice', async () => {
  await as('post', '/sena/stripe_compras/comprar').send({})
  await sql.query(
    "INSERT INTO sena.compras (usuario_id,sesion_id_compra,pago_id_compra,estado) VALUES ('user_buyer','cs_test_1','pi_cs_test_1','Compra exitosa')"
  )
  const response = await deliver(eventFor('cs_test_1'))
  assert.equal(response.status, 200)
  assert.equal(response.body.legacy, true)
  assert.equal(
    (await sql.query('SELECT requiere_revision FROM sena.compras')).rows[0].requiere_revision,
    true
  )
  assert.equal(
    (await sql.query('SELECT stock FROM sena.productos WHERE id=$1', [product])).rows[0].stock,
    10
  )
})
test('profile edits use the authenticated id and deletion preserves paid history', async () => {
  assert.equal(
    (await as('put', '/sena/u/perfil').send({ nombre: 'Nombre cambiado', id: 'user_other' }))
      .status,
    200
  )
  assert.equal(
    (await sql.query("SELECT nombre FROM sena.usuarios WHERE id='user_other'")).rows[0].nombre,
    'Otro comprador'
  )
  await as('post', '/sena/stripe_compras/comprar').send({})
  await deliver(eventFor('cs_test_1'))
  assert.equal((await as('delete', '/sena/u/perfil')).status, 200)
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM sena.compras')).rows[0].n, 1)
  assert.equal(
    (await sql.query("SELECT nombre FROM sena.usuarios WHERE id='user_buyer'")).rows[0].nombre,
    'Usuario eliminado'
  )
  assert.equal((await as('get', '/sena/u/perfil')).status, 403)
})
test('private tables have RLS and the anonymous database role cannot read the public purchase view', async () => {
  const tables = await sql.query(
    "SELECT bool_and(relrowsecurity) AS secured FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='sena' AND c.relkind='r'"
  )
  assert.equal(tables.rows[0].secured, true)
  const client = await sql.connect()
  try {
    await client.query('BEGIN')
    await client.query('SET LOCAL ROLE anon')
    await assert.rejects(
      client.query('SELECT * FROM public.compras_usuario LIMIT 0'),
      (error) => error.code === '42501'
    )
  } finally {
    await client.query('ROLLBACK')
    client.release()
  }
})
