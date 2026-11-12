import dotenv from 'dotenv'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
dotenv.config({ path: [root + '.env.local', root + '.env'], quiet: true })

export function parseOrigins(value = '') {
  const values = value.match(/https?:\/\/[^\s,;\[\]"']+/g) ?? []
  return [
    ...new Set(
      values.map((value) => {
        const url = new URL(value)
        if (url.username || url.password || (url.pathname !== '/' && url.pathname !== '')) {
          throw new Error('ALLOWED_ORIGINS/DEPLOY requiere orígenes completos sin rutas')
        }
        return url.origin
      })
    )
  ]
}
const mode = (process.env.POSTGRES_DOCKER || 'DOCKER').trim().toUpperCase()
if (!process.env.DATABASE_URL && !['DOCKER', 'POSTGRES'].includes(mode))
  throw new Error('POSTGRES_DOCKER debe ser DOCKER o POSTGRES')
const port = Number(process.env.PORT || 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT inválido')
export const env = Object.freeze({
  production: process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production',
  port,
  origins: parseOrigins(process.env.ALLOWED_ORIGINS || process.env.DEPLOY),
  databaseUrl:
    process.env.DATABASE_URL ||
    (mode === 'POSTGRES'
      ? process.env.URL_BASEDEDATOS_POSTGRES
      : process.env.URL_BASEDEDATOS_DOCKER),
  stripeRedirect:
    process.env.STRIPE_REDIRECCION ||
    (process.env.NODE_ENV !== 'production' && !process.env.VERCEL ? 'http://localhost:5173' : ''),
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  clerkWebhookSecret: process.env.CLERK_WEBHOOK_SIGNING_SECRET || process.env.CLERK_WEBHOOK_SECRET,
  stripeApiVersion: process.env.STRIPE_API_VERSION || '2024-04-10'
})
