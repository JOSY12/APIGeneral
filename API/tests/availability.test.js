import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'

test('a database outage preserves documentation and liveness while data routes return retryable 503', async () => {
  process.env.NODE_ENV = 'test'
  process.env.STRIPE_SECRET_KEY = 'sk_test_offline'
  process.env.CRON_SECRET = 'offline_cron_fixture'
  const { createApp } = await import('../src/app.js')
  const { DBPostgres } = await import('../BDPostgres.js')
  const originalQuery = DBPostgres.query
  let queries = 0
  DBPostgres.query = async () => {
    queries++
    throw Object.assign(new Error('private database connection details'), { code: 'ENOTFOUND' })
  }
  const app = createApp({
    authenticate: (req, res, next) => next(),
    readAuth: () => ({ userId: 'offline_fixture' })
  })
  try {
    const home = await request(app).get('/').expect(200)
    assert.match(home.text, /Estado del sistema/i)
    await request(app)
      .get('/assets/api/dashboard.css')
      .expect(200)
      .expect('Content-Type', /text\/css/)
    await request(app)
      .get('/assets/api/dashboard.js')
      .expect(200)
      .expect('Content-Type', /javascript/)
    await request(app).get('/api/routes').expect(200)
    await request(app).get('/health').expect(200, { status: 'ok' })
    await request(app).get('/internal/services/check').expect(401)
    assert.equal(queries, 0)
    await request(app).get('/ready').expect(503).expect('Retry-After', '30')
    for (const path of ['/sena/pu/productos', '/sena/u/perfil']) {
      const response = await request(app).get(path).expect(503).expect('Retry-After', '30')
      assert.doesNotMatch(
        JSON.stringify(response.body),
        /private database connection details|ENOTFOUND/
      )
    }
    await request(app).get('/health').expect(200)
    await request(app).get('/').expect(200)
  } finally {
    DBPostgres.query = originalQuery
    await DBPostgres.end()
  }
})
