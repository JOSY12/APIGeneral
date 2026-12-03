export function readMisfitConfig(settings = process.env) {
  const production = settings.NODE_ENV === 'production' || settings.VERCEL_ENV === 'production'
  const origins = ['https://misfitgames.vercel.app']
  if (!production) origins.push('http://127.0.0.1:5173', 'http://localhost:5173')
  let validOrigins = true
  for (const value of (settings.MISFIT_ALLOWED_ORIGINS || '').split(',').filter(Boolean)) {
    try {
      const url = new URL(value.trim())
      if (
        url.origin !== value.trim() ||
        url.username ||
        url.password ||
        (url.protocol !== 'https:' &&
          !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))
      )
        throw new Error()
      origins.push(url.origin)
    } catch {
      validOrigins = false
    }
  }
  const publishableKey = settings.MISFIT_CLERK_PUBLISHABLE_KEY || ''
  const secretKey = settings.MISFIT_CLERK_SECRET_KEY || ''
  let issuer = null
  if (/^pk_(test|live)_[A-Za-z0-9+/=_-]+$/.test(publishableKey)) {
    const decoded = Buffer.from(publishableKey.replace(/^pk_(test|live)_/, ''), 'base64').toString()
    if (decoded.endsWith('$')) {
      try {
        const url = new URL('https://' + decoded.slice(0, -1))
        if (url.origin === 'https://' + decoded.slice(0, -1) && !url.username && !url.password)
          issuer = url.origin
      } catch {
        /* Invalid public keys keep capabilities disabled. */
      }
    }
  }
  const ready = Boolean(
    validOrigins &&
    issuer &&
    /^sk_(test|live)_/.test(secretKey) &&
    publishableKey.startsWith('pk_test_') === secretKey.startsWith('sk_test_') &&
    publishableKey !== settings.CLERK_PUBLISHABLE_KEY &&
    secretKey !== settings.CLERK_SECRET_KEY
  )
  return Object.freeze({
    issuer,
    secretKey,
    publishableKey,
    ready,
    origins: [...new Set(origins)],
    accountsEnabled: ready && settings.MISFIT_ACCOUNTS_ENABLED === 'true',
    notificationsEnabled:
      ready &&
      settings.MISFIT_ACCOUNTS_ENABLED === 'true' &&
      settings.MISFIT_NOTIFICATIONS_ENABLED === 'true',
    supportEnabled:
      ready &&
      settings.MISFIT_ACCOUNTS_ENABLED === 'true' &&
      settings.MISFIT_SUPPORT_ENABLED === 'true',
    // No delivery service is implemented, irrespective of a requested flag.
    emailNotificationsEnabled: false
  })
}

export const disabledCapabilities = Object.freeze({
  accountsEnabled: false,
  notificationsEnabled: false,
  supportEnabled: false,
  emailNotificationsEnabled: false
})
