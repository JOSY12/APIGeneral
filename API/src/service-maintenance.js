import { createHash, timingSafeEqual } from 'node:crypto'

const frontendTargets = {
  techsells: 'https://proyecto-techsells.vercel.app/',
  fastcheckout: 'https://fast-checkout.vercel.app/',
  misfitgames: 'https://misfitgames.vercel.app/'
}
const fingerprint = (value) => createHash('sha256').update(value).digest()

function failure(code) {
  return Object.assign(new Error('Service check failed'), { checkCode: code })
}

export function createServiceMaintenance({
  database,
  request = fetch,
  settings = process.env,
  timeoutMs = 8000,
  log = (entry) => console[entry.status === 'ok' ? 'log' : 'error'](JSON.stringify(entry))
}) {
  async function inspect(url, { headers, type, method = 'GET' } = {}) {
    const response = await request(url, {
      method,
      headers,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs)
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw failure('HTTP_' + response.status)
    }
    if (type === 'stripe' || type === 'clerk') {
      const data = await response.json()
      if (
        (type === 'stripe' && data.object !== 'balance') ||
        (type === 'clerk' && !Number.isInteger(data.total_count))
      ) {
        throw failure('INVALID_RESPONSE')
      }
    } else {
      await response.body?.cancel()
      const contentType = response.headers.get('content-type') || ''
      if (
        (type === 'image' && !contentType.startsWith('image/')) ||
        (type === 'html' && !contentType.includes('text/html'))
      ) {
        throw failure('INVALID_RESPONSE')
      }
    }
  }

  async function check(service, work) {
    try {
      await work()
      return [service, { status: 'ok' }]
    } catch (error) {
      const code =
        error.name === 'TimeoutError' || error.name === 'AbortError'
          ? 'TIMEOUT'
          : error.checkCode || 'UNAVAILABLE'
      return [service, { status: 'error', code }]
    }
  }

  return async (req, res) => {
    res.set('Cache-Control', 'no-store')
    const secret = settings.CRON_SECRET
    if (!secret) return res.status(503).json({ error: 'Mantenimiento no configurado' })
    const authorization = req.get('Authorization') || ''
    if (!timingSafeEqual(fingerprint(authorization), fingerprint('Bearer ' + secret))) {
      return res.status(401).json({ error: 'No autorizado' })
    }

    const checks = [
      check('postgres', () => database.query({ text: 'SELECT 1', query_timeout: timeoutMs })),
      check('stripe', async () => {
        if (!settings.STRIPE_SECRET_KEY) throw failure('NOT_CONFIGURED')
        await inspect('https://api.stripe.com/v1/balance', {
          headers: {
            Authorization: 'Bearer ' + settings.STRIPE_SECRET_KEY,
            'Stripe-Version': settings.STRIPE_API_VERSION || '2024-04-10'
          },
          type: 'stripe'
        })
      }),
      check('clerk', async () => {
        if (!settings.CLERK_SECRET_KEY) throw failure('NOT_CONFIGURED')
        await inspect('https://api.clerk.com/v1/users/count', {
          headers: { Authorization: 'Bearer ' + settings.CLERK_SECRET_KEY },
          type: 'clerk'
        })
      }),
      check('misfit_clerk', async () => {
        if (!settings.MISFIT_CLERK_SECRET_KEY) throw failure('NOT_CONFIGURED')
        if (settings.MISFIT_CLERK_SECRET_KEY === settings.CLERK_SECRET_KEY)
          throw failure('INVALID_CONFIGURATION')
        await inspect('https://api.clerk.com/v1/users/count', {
          headers: { Authorization: 'Bearer ' + settings.MISFIT_CLERK_SECRET_KEY },
          type: 'clerk'
        })
      }),
      check('cloudinary', async () => {
        if (!settings.CLOUDINARY_HEALTHCHECK_URL) throw failure('NOT_CONFIGURED')
        let url
        try {
          url = new URL(settings.CLOUDINARY_HEALTHCHECK_URL)
        } catch {
          throw failure('INVALID_CONFIGURATION')
        }
        if (
          url.protocol !== 'https:' ||
          url.hostname !== 'res.cloudinary.com' ||
          (url.port && url.port !== '443') ||
          url.username ||
          url.password ||
          url.search ||
          url.hash ||
          !/^\/[^/]+\/image\/upload\//.test(url.pathname)
        ) {
          throw failure('INVALID_CONFIGURATION')
        }
        await inspect(url.href, { method: 'HEAD', type: 'image' })
      }),
      ...Object.entries(frontendTargets).map(([service, url]) =>
        check(service, () => inspect(url, { method: 'HEAD', type: 'html' }))
      )
    ]
    const services = Object.fromEntries(await Promise.all(checks))
    const status = Object.values(services).every((service) => service.status === 'ok')
      ? 'ok'
      : 'degraded'
    const report = { status, checkedAt: new Date().toISOString(), services }
    log({ event: 'service_maintenance', requestId: req.requestId, ...report })
    return res.status(status === 'ok' ? 200 : 503).json(report)
  }
}
