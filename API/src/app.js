import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { randomUUID } from 'node:crypto'
import { clerkMiddleware, getAuth, clerkClient } from '@clerk/express'
import { env } from './config/env.js'
import { errorHandler, HttpError } from './http.js'
import senaindex from '../Sena/Routes/Index_sena.js'
import fastcheckout from '../Fastcheckout/routes/fastcheckout.js'
import stripewebhook from '../Sena/Routes/StripeWebhook.js'
import clerkwebhook from '../Sena/Routes/ClerkWebhook.js'
import PagosStripe from '../Stripe.js'
import { DBPostgres } from '../BDPostgres.js'
import { dashboard } from './dashboard.js'
import { createServiceMaintenance } from './service-maintenance.js'
import { createMisfitRouter } from '../MisfitGames/router.js'
import { readMisfitConfig } from '../MisfitGames/config.js'
import { misfitErrorHandler } from '../MisfitGames/errors.js'

const isMisfitRequest = (req) => req.path === '/misfitgames' || req.path.startsWith('/misfitgames/')

// Injectable providers are server-side construction options, never request-controlled flags.
export function createApp({
  authenticate,
  readAuth = getAuth,
  stripe = PagosStripe,
  clerk = clerkClient,
  clerkVerifier,
  misfit = {}
} = {}) {
  const app = express()
  const misfitConfig = misfit.config || readMisfitConfig()
  app.disable('x-powered-by')
  app.use(helmet())
  app.use((req, res, next) => {
    req.requestId = randomUUID()
    req.services = { stripe, clerk, clerkVerifier }
    res.setHeader('X-Request-Id', req.requestId)
    res.on('finish', () => {
      if (process.env.NODE_ENV !== 'test')
        console.log(
          JSON.stringify({
            event: 'request',
            requestId: req.requestId,
            method: req.method,
            status: res.statusCode
          })
        )
    })
    next()
  })
  // Documentation and liveness never depend on Clerk or PostgreSQL availability.
  app.use(dashboard)
  app.get('/health', (req, res) => res.set('Cache-Control', 'no-store').json({ status: 'ok' }))
  app.get('/ready', async (req, res) => {
    res.set('Cache-Control', 'no-store')
    try {
      await DBPostgres.query('SELECT 1')
      res.json({ status: 'ok' })
    } catch {
      res.set('Retry-After', '30').status(503).json({ error: 'Base de datos no disponible' })
    }
  })
  app.get('/internal/services/check', createServiceMaintenance({ database: DBPostgres }))
  // Provider callbacks must see exactly the signed bytes, before all body parsers.
  app.use('/sena/stripe', express.raw({ type: 'application/json', limit: '256kb' }), stripewebhook)
  app.use('/sena/clerk', express.raw({ type: 'application/json', limit: '256kb' }), clerkwebhook)
  app.use(
    cors((req, callback) =>
      callback(null, {
        credentials: true,
        origin(origin, done) {
          const origins = isMisfitRequest(req) ? misfitConfig.origins : env.origins
          if (!origin || origins.includes(origin)) return done(null, true)
          done(new HttpError(403, 'Origen no permitido', 'CORS_ORIGIN_DENIED'))
        }
      })
    )
  )
  app.use(
    '/misfitgames',
    express.json({ limit: '32kb' }),
    createMisfitRouter({
      pool: DBPostgres,
      ...misfit,
      config: misfitConfig
    })
  )
  app.use(express.urlencoded({ extended: false, limit: '256kb' }))
  app.use(express.json({ limit: '256kb' }))
  app.use('/fastcheckout', fastcheckout)
  app.use(
    authenticate ||
      clerkMiddleware({ authorizedParties: env.origins.length ? env.origins : undefined })
  )
  app.use((req, res, next) => {
    req.identity = readAuth(req)
    next()
  })
  app.use('/sena', senaindex)
  app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }))
  app.use((error, req, res, next) =>
    isMisfitRequest(req)
      ? misfitErrorHandler(error, req, res, next)
      : errorHandler(error, req, res, next)
  )
  return app
}
