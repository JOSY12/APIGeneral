import test, { before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { generateKeyPairSync, sign, randomUUID, createHash } from 'node:crypto'
import dotenv from 'dotenv'
import pg from 'pg'
import request from 'supertest'
import { verifyToken } from '@clerk/express'
import { assertLocalDatabase } from '../../scripts/guard-local.js'
import { readMisfitConfig } from '../../MisfitGames/config.js'
import { deliverNotification } from '../../MisfitGames/store.js'
import { defaultPreferences } from '../../MisfitGames/validation.js'

const local = dotenv.parse(await readFile(new URL('../../.env.local', import.meta.url)))
const connection = process.env.TEST_DATABASE_URL || local.TEST_DATABASE_URL
assertLocalDatabase(connection, 'apigeneral_test')
process.env.DATABASE_URL = connection
process.env.NODE_ENV = 'test'
process.env.STRIPE_SECRET_KEY = 'sk_test_offline'
const { createApp } = await import('../../src/app.js')
const { DBPostgres } = await import('../../BDPostgres.js')
const { migrate } = await import('../../scripts/migrate.js')
const pool = new pg.Pool({ connectionString: connection })
const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
})
const issuer = 'https://misfit-fixture.clerk.accounts.dev'
const settings = {
  NODE_ENV: 'test',
  MISFIT_CLERK_PUBLISHABLE_KEY:
    'pk_test_' + Buffer.from('misfit-fixture.clerk.accounts.dev$').toString('base64'),
  MISFIT_CLERK_SECRET_KEY: 'sk_test_misfit_offline',
  MISFIT_ACCOUNTS_ENABLED: 'true',
  MISFIT_NOTIFICATIONS_ENABLED: 'true',
  MISFIT_SUPPORT_ENABLED: 'true',
  MISFIT_EMAIL_NOTIFICATIONS_ENABLED: 'true',
  CLERK_PUBLISHABLE_KEY: 'pk_test_legacy_fixture',
  CLERK_SECRET_KEY: 'sk_test_legacy_fixture'
}
const config = readMisfitConfig(settings)
let app, users, removed, deleteFails, sessionMissing, legacyCalls
const id = (name) => 'user_misfit_' + name
function token(name = 'A', overrides = {}, header = {}) {
  const now = Math.floor(Date.now() / 1000)
  const payload = {
    iss: issuer,
    sub: id(name),
    sid: 'sess_' + name,
    azp: 'http://127.0.0.1:5173',
    iat: now,
    nbf: now - 1,
    exp: now + 300,
    fva: [0, -1],
    ...overrides
  }
  const unsigned =
    Buffer.from(
      JSON.stringify({
        alg: 'RS256',
        typ: 'JWT',
        cat: 'cl_B7d4PD111AAA',
        kid: 'misfit_fixture_rsa',
        ...header
      })
    ).toString('base64url') +
    '.' +
    Buffer.from(JSON.stringify(payload)).toString('base64url')
  return (
    unsigned + '.' + sign('RSA-SHA256', Buffer.from(unsigned), privateKey).toString('base64url')
  )
}
const provider = {
  sessions: {
    getSession: async (sid) => {
      const name = sid.slice(5)
      if (sessionMissing || removed.has(id(name)))
        throw Object.assign(new Error('private provider detail'), { status: 404 })
      return {
        id: sid,
        userId: id(name),
        status: 'active',
        createdAt: Date.now() - 86400000,
        actor: null
      }
    }
  },
  users: {
    getUser: async (userId) => {
      if (!users.has(userId) || removed.has(userId))
        throw Object.assign(new Error('missing identity'), { status: 404 })
      return users.get(userId)
    },
    updateUser: async (userId, changes) => {
      assert.deepEqual(changes, { deleteSelfEnabled: false })
      const user = users.get(userId)
      user.deleteSelfEnabled = false
      return user
    },
    deleteUser: async (userId) => {
      if (deleteFails) throw Object.assign(new Error('sensitive deletion failure'), { status: 503 })
      if (removed.has(userId)) throw Object.assign(new Error('already removed'), { status: 404 })
      removed.add(userId)
      return { id: userId }
    }
  }
}
function makeApp(options = {}) {
  return createApp({
    authenticate: (req, res, next) => {
      legacyCalls++
      next()
    },
    readAuth: () => ({ userId: null }),
    misfit: {
      pool,
      config,
      provider,
      verify: (jwt, opts) => verifyToken(jwt, { ...opts, jwtKey: publicKey }),
      ...options
    }
  })
}
function as(method, path, name = 'A', jwt = token(name), target = app) {
  return request(target)
    [method]('/misfitgames' + path)
    .set('Origin', 'http://127.0.0.1:5173')
    .set('Authorization', 'Bearer ' + jwt)
}
async function sync(name = 'A') {
  return as('post', '/account/sync', name).send({}).expect(200)
}
async function prefs(value, name = 'A') {
  return as('put', '/me/preferences', name).send(value).expect(200)
}
function event(overrides = {}) {
  return {
    recipientId: id('A'),
    eventKey: randomUUID(),
    type: 'supportReplies',
    gameId: null,
    title: { es: 'Respuesta real', en: 'Support reply' },
    body: {
      es: 'Respuesta de soporte del caso de prueba.',
      en: 'Support reply for the test ticket.'
    },
    href: '/es/cuenta/notificaciones',
    ...overrides
  }
}
const emit = (value) => deliverNotification(pool, value, { enabled: true })
const support = (message = 'Mi partida tiene un problema al iniciar el juego.') => ({
  gameId: 'stellar-assault',
  subject: 'Problema al iniciar',
  message
})
async function counts() {
  return (
    await pool.query(
      'SELECT (SELECT count(*) FROM sena.usuarios)::int AS users,(SELECT count(*) FROM sena.compras)::int AS purchases'
    )
  ).rows[0]
}
before(async () => {
  await pool.query(
    "DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF; IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF; END $$;"
  )
  const exists = await pool.query("SELECT to_regclass('sena.usuarios') AS present")
  if (!exists.rows[0].present) {
    const dump = (
      await readFile(new URL('../../database/schema.original.sql', import.meta.url), 'utf8')
    )
      .replace(/^\\(?:un)?restrict .*$/gm, '')
      .replace('CREATE SCHEMA public;', 'CREATE SCHEMA IF NOT EXISTS public;')
    await pool.query(dump)
  }
  await migrate(connection)
})
beforeEach(async () => {
  await pool.query('TRUNCATE misfitgames.accounts,misfitgames.request_limits CASCADE')
  users = new Map(
    ['A', 'B'].map((name) => [
      id(name),
      {
        id: id(name),
        username: 'Miembro ' + name,
        primaryEmailAddressId: 'email_' + name,
        emailAddresses: [
          {
            id: 'email_' + name,
            emailAddress: name.toLowerCase() + '@example.invalid',
            verification: { status: 'verified' }
          }
        ],
        imageUrl: 'https://images.example.invalid/avatar.png',
        banned: false,
        deleteSelfEnabled: true,
        locked: false
      }
    ])
  )
  removed = new Set()
  deleteFails = false
  sessionMissing = false
  legacyCalls = 0
  app = makeApp()
})
after(async () => {
  await pool.query('TRUNCATE misfitgames.accounts,misfitgames.request_limits CASCADE')
  await pool.end()
  await DBPostgres.end()
})

test('capabilities are exact booleans and shared or missing Clerk credentials keep accounts disabled', async () => {
  const response = await request(app)
    .get('/misfitgames/public/config')
    .set('Origin', 'https://misfitgames.vercel.app')
    .expect(200)
  assert.deepEqual(response.body, {
    accountsEnabled: true,
    notificationsEnabled: true,
    supportEnabled: true,
    emailNotificationsEnabled: false
  })
  assert.equal(legacyCalls, 0)
  const disabled = makeApp({ config: readMisfitConfig({ NODE_ENV: 'test' }) })
  assert.deepEqual(
    Object.values((await request(disabled).get('/misfitgames/public/config').expect(200)).body),
    [false, false, false, false]
  )
  await as('get', '/me', 'A', token(), disabled).expect(503).expect('Cache-Control', 'no-store')
  assert.equal(
    readMisfitConfig({ ...settings, CLERK_SECRET_KEY: settings.MISFIT_CLERK_SECRET_KEY })
      .accountsEnabled,
    false
  )
  assert.equal(
    readMisfitConfig({ ...settings, MISFIT_ALLOWED_ORIGINS: 'https://*.vercel.app/' })
      .accountsEnabled,
    false
  )
  assert.equal(
    readMisfitConfig({ ...settings, NODE_ENV: 'production' }).origins.includes(
      'http://127.0.0.1:5173'
    ),
    false
  )
})

test('invalid origins or mixed Clerk environments disable only the Misfit module', async () => {
  for (const overrides of [
    { MISFIT_ALLOWED_ORIGINS: 'https://*.vercel.app/' },
    { MISFIT_ALLOWED_ORIGINS: 'not-an-origin' },
    { MISFIT_CLERK_SECRET_KEY: 'sk_live_wrong_environment' }
  ]) {
    const invalidConfig = readMisfitConfig({ ...settings, ...overrides })
    assert.equal(invalidConfig.accountsEnabled, false)
    const safe = makeApp({ config: invalidConfig })
    assert.equal(
      (await request(safe).get('/misfitgames/public/config').expect(200)).body.accountsEnabled,
      false
    )
    await request(safe).get('/health').expect(200)
    await request(safe).get('/sena/u/perfil').expect(401)
  }
})

test('RSA verification rejects missing, expired, wrong issuer, wrong party and forged tokens', async () => {
  await request(app).get('/misfitgames/me').expect(401)
  for (const claims of [
    { exp: Math.floor(Date.now() / 1000) - 1 },
    { iss: 'https://legacy.clerk.accounts.dev' },
    { azp: 'https://attacker.invalid' },
    { azp: undefined }
  ]) {
    const response = await as('get', '/me', 'A', token('A', claims)).expect(401)
    assert.equal(typeof response.body.error.requestId, 'string')
  }
  await as('get', '/me', 'A', token('A', {}, { cat: 'cl_B7d4PD222AAA' })).expect(401)
  const parts = token().split('.')
  parts[2] = (parts[2][0] === 'A' ? 'B' : 'A') + parts[2].slice(1)
  await as('get', '/me', 'A', parts.join('.')).expect(401)
  await request(app).get('/misfitgames/me').set('X-Test-User', id('A')).expect(401)
})

test('sync is concurrent, idempotent, server-authoritative and isolated from SENA', async () => {
  const before = await counts()
  await Promise.all([sync(), sync(), sync()])
  const nested = await as(
    'post',
    '/account/sync',
    'A',
    token('A', { data: { sub: id('B'), sid: 'sess_B' } })
  )
    .send({})
    .expect(200)
  assert.equal(nested.body.profile.id, id('A'))
  const result = await sync()
  assert.equal(result.body.profile.id, id('A'))
  assert.equal(result.body.profile.email, 'a@example.invalid')
  assert.deepEqual(result.body.preferences, defaultPreferences)
  assert.equal(
    (await pool.query('SELECT count(*)::int AS n FROM misfitgames.accounts')).rows[0].n,
    1
  )
  assert.equal(
    (await pool.query('SELECT count(*)::int AS n FROM misfitgames.notifications')).rows[0].n,
    0
  )
  assert.deepEqual(await counts(), before)
  assert.equal(legacyCalls, 0)
  await as('post', '/account/sync')
    .send({ userId: id('B') })
    .expect(400)
  await request(app).get('/sena/u/perfil').expect(401)
  assert.equal(legacyCalls, 1)
})

test('unverified email, bans, unsynced and suspended memberships have distinct errors', async () => {
  await as('get', '/me').expect(409)
  users.get(id('A')).emailAddresses[0].verification.status = 'unverified'
  assert.equal(
    (await as('post', '/account/sync').send({}).expect(403)).body.error.code,
    'EMAIL_NOT_VERIFIED'
  )
  users.get(id('A')).emailAddresses[0].verification.status = 'verified'
  users.get(id('A')).banned = true
  assert.equal(
    (await as('post', '/account/sync').send({}).expect(403)).body.error.code,
    'ACCOUNT_DISABLED'
  )
  users.get(id('A')).banned = false
  await sync()
  await pool.query("UPDATE misfitgames.accounts SET status='suspended' WHERE id=$1", [id('A')])
  await as('get', '/me').expect(403)
  await as('post', '/account/sync').send({}).expect(403)
})

test('profile accepts only a trimmed plain-text display name and preserves it on sync', async () => {
  await sync()
  assert.equal(
    (await as('patch', '/me').send({ displayName: "  O'Neil  " }).expect(200)).body.displayName,
    "O'Neil"
  )
  assert.equal((await sync()).body.profile.displayName, "O'Neil")
  for (const body of [
    { displayName: 'x' },
    { displayName: '<script>text</script>' },
    { displayName: 'Valid', id: id('B') },
    { displayName: 'Valid', email: 'other@example.invalid' }
  ])
    await as('patch', '/me').send(body).expect(400)
})

test('preferences round-trip, deduplicate games and reject unavailable email without partial changes', async () => {
  await sync()
  const value = structuredClone(defaultPreferences)
  value.locale = 'en'
  value.theme = 'dark'
  value.palette = 'magenta'
  value.notifications.games = ['stellar-assault', 'stellar-assault']
  value.notifications.gameUpdates = true
  const saved = await prefs(value)
  assert.deepEqual(saved.body.notifications.games, ['stellar-assault'])
  await as('put', '/me/preferences')
    .send({ ...value, administrator: true })
    .expect(400)
  await as('put', '/me/preferences')
    .send({ ...value, notifications: { ...value.notifications, games: ['unknown'] } })
    .expect(400)
  assert.equal(
    (
      await as('put', '/me/preferences')
        .send({ ...value, notifications: { ...value.notifications, email: true } })
        .expect(409)
    ).body.error.code,
    'EMAIL_CHANNEL_UNAVAILABLE'
  )
  assert.deepEqual((await as('get', '/me/preferences').expect(200)).body, saved.body)
})

test('notification delivery honors categories, games, consent, channels and event deduplication', async () => {
  await sync()
  const notice = event(),
    delivered = await Promise.all([emit(notice), emit(notice), emit(notice)])
  assert.ok(delivered.every((item) => item.id === delivered[0].id))
  assert.equal(await emit(event({ type: 'releases', gameId: 'stellar-assault' })), null)
  const value = structuredClone(defaultPreferences)
  value.notifications.releases = true
  value.notifications.games = ['stellar-assault']
  await prefs(value)
  assert.equal(await emit(event({ type: 'releases', gameId: 'tap-tap-mine' })), null)
  assert.ok(await emit(event({ type: 'releases', gameId: 'stellar-assault' })))
  value.notifications.inApp = false
  await prefs(value)
  assert.equal(await emit(event()), null)
  value.notifications.inApp = true
  value.notifications.enabled = false
  await prefs(value)
  assert.equal(await emit(event()), null)
  for (const href of ['javascript:alert(1)', '//attacker.invalid', '/es/unknown'])
    await assert.rejects(emit(event({ href })), (error) => error.status === 400)
})

test('notification cursors preserve microseconds, ownership and idempotent read state', async () => {
  await sync()
  await sync('B')
  const a = await Promise.all(Array.from({ length: 5 }, () => emit(event())))
  const b = await emit(event({ recipientId: id('B') }))
  await pool.query("UPDATE misfitgames.notifications SET created_at='2026-12-01T12:00:00.123456Z'")
  const seen = []
  let cursor
  do {
    const result = await as('get', '/me/notifications')
      .query({ limit: 2, ...(cursor ? { cursor } : {}) })
      .expect(200)
    seen.push(...result.body.items.map((item) => item.id))
    cursor = result.body.nextCursor
    assert.equal(result.body.unreadCount, 5)
  } while (cursor)
  assert.equal(new Set(seen).size, 5)
  assert.deepEqual(new Set(seen), new Set(a.map((row) => row.id)))
  await as('patch', '/me/notifications/' + b.id)
    .send({ read: true })
    .expect(404)
  const first = await as('patch', '/me/notifications/' + a[0].id)
    .send({ read: true })
    .expect(200)
  assert.equal(
    (
      await as('patch', '/me/notifications/' + a[0].id)
        .send({ read: true })
        .expect(200)
    ).body.readAt,
    first.body.readAt
  )
  assert.deepEqual((await as('post', '/me/notifications/read-all').send({}).expect(200)).body, {
    updated: 4,
    unreadCount: 0
  })
  assert.deepEqual((await as('post', '/me/notifications/read-all').send({}).expect(200)).body, {
    updated: 0,
    unreadCount: 0
  })
  assert.equal((await as('get', '/me/notifications', 'B').expect(200)).body.unreadCount, 1)
  await as('get', '/me/notifications').query({ cursor: 'not-a-cursor' }).expect(400)
  await as('get', '/me/notifications').query({ limit: 101 }).expect(400)
  await as('patch', '/me/notifications/invalid').send({ read: true }).expect(400)
})

test('support persists, deduplicates and enforces durable limits across server instances', async () => {
  await sync()
  const created = await as('post', '/me/support').send(support()).expect(201)
  assert.equal(
    (await as('post', '/me/support').send(support()).expect(201)).body.id,
    created.body.id
  )
  assert.equal(created.body.status, 'open')
  await as('post', '/me/support')
    .send({ ...support(), fromSupport: true })
    .expect(400)
  await as('post', '/me/support')
    .send({ ...support(), status: 'answered' })
    .expect(400)
  const keyed = await as('post', '/me/support')
    .set('Idempotency-Key', 'fixture_ticket')
    .send(support('Un segundo problema persistente de prueba.'))
    .expect(201)
  assert.equal(
    (
      await as('post', '/me/support')
        .set('Idempotency-Key', 'fixture_ticket')
        .send(support('Un segundo problema persistente de prueba.'))
        .expect(201)
    ).body.id,
    keyed.body.id
  )
  await as('post', '/me/support')
    .set('Idempotency-Key', 'fixture_ticket')
    .send(support('Un texto diferente para la misma clave previa.'))
    .expect(409)
  for (let i = 0; i < 3; i++)
    await as('post', '/me/support')
      .send(support('Mensaje diferente y suficientemente largo ' + i))
      .expect(201)
  const limited = await as('post', '/me/support')
    .send(support('Sexto mensaje demasiado frecuente para la cuenta.'))
    .expect(429)
  assert.ok(Number(limited.headers['retry-after']) > 0)
  await as('post', '/me/support', 'A', token(), makeApp())
    .send(support('Otro intento desde una instancia independiente.'))
    .expect(429)
  assert.equal(
    (await pool.query('SELECT count(*)::int AS n FROM misfitgames.support_tickets')).rows[0].n,
    5
  )
})

test('support replies and exports contain only own data and omit internal metadata', async () => {
  await sync()
  await sync('B')
  const a = await as('post', '/me/support').send(support()).expect(201)
  const b = await as('post', '/me/support', 'B')
    .send(support('Mensaje privado del segundo miembro de prueba.'))
    .expect(201)
  await pool.query(
    "INSERT INTO misfitgames.support_replies(ticket_id,message,from_support,author_id) VALUES($1,'Respuesta para A',true,'internal_staff_A'),($2,'Respuesta privada B',true,'internal_staff_B')",
    [a.body.id, b.body.id]
  )
  await emit(event())
  await emit(event({ recipientId: id('B') }))
  assert.equal(
    (await as('get', '/me/support').query({ limit: 1 }).expect(200)).body.items[0].replies[0]
      .message,
    'Respuesta para A'
  )
  const exported = await as('get', '/me/export').expect(200).expect('Cache-Control', 'no-store')
  assert.match(exported.headers['content-disposition'], /misfitgames-account.json/)
  assert.equal(exported.body.formatVersion, 1)
  assert.equal(exported.body.profile.id, id('A'))
  assert.equal(exported.body.support.length, 1)
  assert.equal(exported.body.notifications.length, 1)
  assert.doesNotMatch(
    JSON.stringify(exported.body),
    /internal_staff|request_hash|request_key|user_misfit_B|Respuesta privada/
  )
})

test('deletion requires fresh factors, is retryable and never deletes B or touches SENA', async () => {
  await sync()
  await sync('B')
  await emit(event())
  await as('post', '/me/support').send(support()).expect(201)
  const before = await counts()
  assert.equal(
    (
      await as('delete', '/me', 'A', token('A', { fva: [60, -1] }))
        .send({ confirmation: 'DELETE' })
        .expect(403)
    ).body.error.code,
    'RECENT_AUTH_REQUIRED'
  )
  await as('delete', '/me').send({ confirmation: 'delete' }).expect(400)
  await as('delete', '/me')
    .send({ confirmation: 'DELETE', userId: id('B') })
    .expect(400)
  await as('delete', '/me').send({ confirmation: 'DELETE' }).expect(204)
  await as('delete', '/me').send({ confirmation: 'DELETE' }).expect(204)
  assert.deepEqual([...removed], [id('A')])
  const row = (await pool.query('SELECT * FROM misfitgames.accounts WHERE id=$1', [id('A')]))
    .rows[0]
  assert.equal(row.status, 'deleted')
  assert.equal(row.email, null)
  assert.equal(row.display_name, '')
  assert.equal(
    (
      await pool.query(
        'SELECT count(*)::int AS n FROM misfitgames.preferences WHERE account_id=$1',
        [id('A')]
      )
    ).rows[0].n,
    0
  )
  assert.equal((await as('get', '/me', 'B').expect(200)).body.id, id('B'))
  assert.deepEqual(await counts(), before)
  removed.delete(id('A'))
  assert.equal(
    (await as('post', '/account/sync').send({}).expect(403)).body.error.code,
    'ACCOUNT_DISABLED'
  )
})

test('a failed provider deletion blocks membership and completes on retry', async () => {
  await sync()
  deleteFails = true
  await as('delete', '/me').send({ confirmation: 'DELETE' }).expect(503)
  assert.equal(
    (await pool.query('SELECT status FROM misfitgames.accounts WHERE id=$1', [id('A')])).rows[0]
      .status,
    'deleting'
  )
  await as('get', '/me').expect(403)
  await as('post', '/account/sync').send({}).expect(403)
  deleteFails = false
  await as('delete', '/me').send({ confirmation: 'DELETE' }).expect(204)
})

test('sync transaction errors roll back membership and allow a later retry', async () => {
  await pool.query(
    "CREATE FUNCTION misfitgames.fail_preferences_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'private fixture failure'; END $$; CREATE TRIGGER fail_preferences_fixture BEFORE INSERT ON misfitgames.preferences FOR EACH ROW EXECUTE FUNCTION misfitgames.fail_preferences_fixture();"
  )
  try {
    await as('post', '/account/sync').send({}).expect(500)
    assert.equal(
      (await pool.query('SELECT count(*)::int AS n FROM misfitgames.accounts')).rows[0].n,
      0
    )
  } finally {
    await pool.query(
      'DROP TRIGGER fail_preferences_fixture ON misfitgames.preferences; DROP FUNCTION misfitgames.fail_preferences_fixture()'
    )
  }
  await sync()
})

test('a database failure after Clerk deletion can finish with the already removed identity', async () => {
  await sync()
  await pool.query(
    "CREATE FUNCTION misfitgames.fail_delete_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'private fixture failure'; END $$; CREATE TRIGGER fail_delete_fixture BEFORE DELETE ON misfitgames.preferences FOR EACH ROW EXECUTE FUNCTION misfitgames.fail_delete_fixture();"
  )
  try {
    await as('delete', '/me').send({ confirmation: 'DELETE' }).expect(500)
    assert.ok(removed.has(id('A')))
    assert.equal(
      (await pool.query('SELECT status FROM misfitgames.accounts WHERE id=$1', [id('A')])).rows[0]
        .status,
      'deleting'
    )
  } finally {
    await pool.query(
      'DROP TRIGGER fail_delete_fixture ON misfitgames.preferences; DROP FUNCTION misfitgames.fail_delete_fixture()'
    )
  }
  await as('delete', '/me').send({ confirmation: 'DELETE' }).expect(204)
})

test('feature gates, body parsing, CORS and unavailable storage use the Misfit error format', async () => {
  await sync()
  const limited = makeApp({
    config: { ...config, notificationsEnabled: false, supportEnabled: false }
  })
  await as('get', '/me/notifications', 'A', token(), limited).expect(503)
  await as('post', '/me/support', 'A', token(), limited).send(support()).expect(503)
  assert.equal(
    (await as('patch', '/me').set('Content-Type', 'application/json').send('{').expect(400)).body
      .error.code,
    'VALIDATION_ERROR'
  )
  await as('patch', '/me')
    .send({ displayName: 'x'.repeat(40000) })
    .expect(413)
  assert.equal(
    (
      await request(app)
        .get('/misfitgames/public/config')
        .set('Origin', 'https://misfitgames.vercel.app.attacker.invalid')
        .expect(403)
    ).body.error.code,
    'ORIGIN_NOT_ALLOWED'
  )
  await request(app)
    .get('/misfitgames/public/config')
    .set('Origin', 'http://localhost:5173')
    .expect(200)
  await request(app)
    .get('/sena/pu/productos')
    .set('Origin', 'https://misfitgames.vercel.app')
    .expect(403)
  const failingPool = {
    query: async () => {
      throw Object.assign(new Error('postgres://secret@private'), { code: 'ECONNREFUSED' })
    },
    connect: async () => {
      throw Object.assign(new Error('postgres://secret@private'), { code: 'ECONNREFUSED' })
    }
  }
  const outage = makeApp({ pool: failingPool })
  assert.equal(
    (await request(outage).get('/misfitgames/public/config').expect(200)).body.accountsEnabled,
    false
  )
  const failure = await as('get', '/me', 'A', token(), outage).expect(503)
  assert.equal(failure.body.error.code, 'SERVICE_UNAVAILABLE')
  assert.doesNotMatch(JSON.stringify(failure.body), /secret|postgres|private/)
})

test('all Misfit tables have RLS and browser roles cannot access the schema', async () => {
  const { rows } = await pool.query(
    "SELECT c.relname,c.relrowsecurity,has_schema_privilege('anon',n.oid,'USAGE') AS anon_usage,has_schema_privilege('authenticated',n.oid,'USAGE') AS auth_usage FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='misfitgames' AND c.relkind='r'"
  )
  assert.equal(rows.length, 6)
  assert.ok(rows.every((row) => row.relrowsecurity && !row.anon_usage && !row.auth_usage))
  const client = await pool.connect()
  try {
    await client.query('SET ROLE anon')
    await assert.rejects(
      client.query('SELECT * FROM misfitgames.accounts'),
      (error) => error.code === '42501'
    )
  } finally {
    await client.query('RESET ROLE')
    client.release()
  }
})

test('general limits are hashed and shared, with Retry-After on excess', async () => {
  await sync()
  const bucket = 'general:' + createHash('sha256').update(id('A')).digest('hex')
  await pool.query(
    "INSERT INTO misfitgames.request_limits(bucket,requests,resets_at) VALUES($1,120,now()+interval '1 minute') ON CONFLICT(bucket) DO UPDATE SET requests=120,resets_at=EXCLUDED.resets_at",
    [bucket]
  )
  const result = await as('get', '/me').expect(429)
  assert.equal(result.body.error.code, 'RATE_LIMITED')
  assert.ok(Number(result.headers['retry-after']) > 0)
  assert.ok(
    !(await pool.query('SELECT bucket FROM misfitgames.request_limits')).rows.some((row) =>
      row.bucket.includes(id('A'))
    )
  )
})

test('sync disables identity-only deletion before storing an account', async () => {
  assert.equal(users.get(id('A')).deleteSelfEnabled, true)
  await sync()
  assert.equal(users.get(id('A')).deleteSelfEnabled, false)
  const failingProvider = {
    ...provider,
    users: {
      ...provider.users,
      updateUser: async () => {
        throw new Error('provider unavailable')
      }
    }
  }
  const protectedApp = makeApp({ provider: failingProvider })
  await as('post', '/account/sync', 'B', token('B'), protectedApp).send({}).expect(503)
  assert.equal(
    (
      await pool.query('SELECT count(*)::int AS count FROM misfitgames.accounts WHERE id=$1', [
        id('B')
      ])
    ).rows[0].count,
    0
  )
})
