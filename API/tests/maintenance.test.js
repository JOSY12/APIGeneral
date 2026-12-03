import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import request from 'supertest'
import { createServiceMaintenance } from '../src/service-maintenance.js'

const secret = 'offline_cron_secret'
const settings = {
  CRON_SECRET: secret,
  STRIPE_SECRET_KEY: 'sk_test_offline',
  CLERK_SECRET_KEY: 'sk_test_clerk_offline',
  MISFIT_CLERK_SECRET_KEY: 'sk_test_misfit_offline',
  CLOUDINARY_HEALTHCHECK_URL: 'https://res.cloudinary.com/fixture/image/upload/v1/existing.webp'
}

function fixture({ config = settings, fail, databaseFails = false, timeoutMs } = {}) {
  const calls = []
  const logs = []
  let queries = 0
  const database = {
    async query(sql) {
      queries++
      assert.equal(sql.text, 'SELECT 1')
      if (databaseFails) throw new Error('postgres://private:secret@database')
      return { rows: [{ '?column?': 1 }] }
    }
  }
  const http = async (url, options) => {
    calls.push({ url, options })
    assert.equal(options.redirect, 'error')
    assert.equal(options.cache, 'no-store')
    assert.ok(options.signal instanceof AbortSignal)
    if (fail) {
      const response = await fail(url, options)
      if (response) return response
    }
    if (url.includes('api.stripe.com')) {
      return Response.json({ object: 'balance', available: [{ amount: 123456 }] })
    }
    if (url.includes('api.clerk.com')) return Response.json({ total_count: 123 })
    return new Response(null, {
      headers: {
        'content-type': url.includes('res.cloudinary.com') ? 'image/webp' : 'text/html'
      }
    })
  }
  const app = express()
  app.get(
    '/internal/services/check',
    createServiceMaintenance({
      database,
      request: http,
      settings: config,
      timeoutMs,
      log: (entry) => logs.push(entry)
    })
  )
  const run = () =>
    request(app)
      .get('/internal/services/check')
      .set('Authorization', 'Bearer ' + secret)
  return { app, calls, logs, run, queryCount: () => queries }
}

test('unauthorized and unconfigured cron requests cannot trigger provider calls', async () => {
  const { app, calls, queryCount } = fixture()
  await request(app).get('/internal/services/check').expect(401).expect('Cache-Control', 'no-store')
  await request(app)
    .get('/internal/services/check')
    .set('Authorization', 'Bearer invalid')
    .expect(401)
  assert.equal(calls.length, 0)
  assert.equal(queryCount(), 0)
  const missing = fixture({ config: {} })
  await request(missing.app).get('/internal/services/check').expect(503)
  assert.equal(missing.queryCount(), 0)
  assert.equal(missing.calls.length, 0)
})

test('weekly checks only read providers and public resources without returning private data', async () => {
  const { calls, logs, run, queryCount } = fixture()
  const { body } = await run().expect(200).expect('Cache-Control', 'no-store')
  assert.deepEqual(Object.keys(body.services).sort(), [
    'clerk',
    'cloudinary',
    'fastcheckout',
    'misfit_clerk',
    'misfitgames',
    'postgres',
    'stripe',
    'techsells'
  ])
  assert.ok(Object.values(body.services).every((service) => service.status === 'ok'))
  assert.equal(queryCount(), 1)
  assert.equal(calls.length, 7)
  for (const { url, options } of calls) {
    assert.ok(['GET', 'HEAD'].includes(options.method))
    if (url.includes('api.stripe.com')) {
      assert.equal(options.headers.Authorization, 'Bearer ' + settings.STRIPE_SECRET_KEY)
    } else if (url.includes('api.clerk.com')) {
      assert.ok(
        [settings.CLERK_SECRET_KEY, settings.MISFIT_CLERK_SECRET_KEY].some(
          (key) => options.headers.Authorization === 'Bearer ' + key
        )
      )
    } else {
      assert.equal(options.headers, undefined)
      assert.equal(options.method, 'HEAD')
    }
  }
  assert.doesNotMatch(
    JSON.stringify({ body, logs }),
    /123456|total_count|sk_test|offline_cron_secret/
  )
  assert.equal(logs[0].event, 'service_maintenance')
})

test('provider rejection and database outage do not prevent checks of other services', async () => {
  const { calls, logs, run } = fixture({
    databaseFails: true,
    fail: async (url) =>
      url.includes('api.stripe.com')
        ? new Response('sensitive provider details', { status: 401 })
        : undefined
  })
  const { body } = await run().expect(503)
  assert.equal(body.status, 'degraded')
  assert.deepEqual(body.services.postgres, { status: 'error', code: 'UNAVAILABLE' })
  assert.deepEqual(body.services.stripe, { status: 'error', code: 'HTTP_401' })
  assert.equal(body.services.clerk.status, 'ok')
  assert.equal(body.services.fastcheckout.status, 'ok')
  assert.equal(calls.length, 7)
  assert.doesNotMatch(JSON.stringify({ body, logs }), /private|sensitive|secret@/)
})

test('a provider timeout terminates that check and reports a failure', async () => {
  const { run } = fixture({
    timeoutMs: 15,
    fail: (url, { signal }) => {
      if (!url.includes('api.clerk.com')) return
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    }
  })
  const { body } = await run().expect(503)
  assert.deepEqual(body.services.clerk, { status: 'error', code: 'TIMEOUT' })
  assert.equal(body.services.stripe.status, 'ok')
})

test('missing or invalid provider configuration is visible and cannot redirect checks to arbitrary hosts', async () => {
  const invalid = fixture({
    config: {
      ...settings,
      STRIPE_SECRET_KEY: '',
      CLOUDINARY_HEALTHCHECK_URL: 'https://127.0.0.1/private'
    }
  })
  const { body } = await invalid.run().expect(503)
  assert.deepEqual(body.services.stripe, { status: 'error', code: 'NOT_CONFIGURED' })
  assert.deepEqual(body.services.cloudinary, { status: 'error', code: 'INVALID_CONFIGURATION' })
  assert.equal(invalid.calls.length, 5)
  const badBody = fixture({
    fail: async (url) =>
      url.includes('api.stripe.com') ? Response.json({ object: 'unrelated' }) : undefined
  })
  const response = await badBody.run().expect(503)
  assert.equal(response.body.services.stripe.code, 'INVALID_RESPONSE')
})

test('Misfit Clerk credentials are checked separately and never reused from SENA', async () => {
  const { calls, run } = fixture({
    fail: (url, options) =>
      options.headers?.Authorization === 'Bearer ' + settings.MISFIT_CLERK_SECRET_KEY
        ? new Response(null, { status: 401 })
        : undefined
  })
  const { body } = await run().expect(503)
  assert.deepEqual(body.services.misfit_clerk, { status: 'error', code: 'HTTP_401' })
  assert.equal(body.services.clerk.status, 'ok')
  assert.equal(body.services.misfitgames.status, 'ok')
  assert.equal(calls.filter(({ url }) => url.includes('api.clerk.com')).length, 2)
  const reused = fixture({
    config: { ...settings, MISFIT_CLERK_SECRET_KEY: settings.CLERK_SECRET_KEY }
  })
  assert.equal((await reused.run()).body.services.misfit_clerk.code, 'INVALID_CONFIGURATION')
})
