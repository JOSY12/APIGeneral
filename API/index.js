import { pathToFileURL } from 'node:url'
import { createApp } from './src/app.js'
import { env } from './src/config/env.js'
import { DBPostgres } from './BDPostgres.js'

const app = createApp()
export default app

// Importing the app in Vercel or tests never starts a listener or runs DDL.
if (
  !process.env.VERCEL &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (!env.databaseUrl) throw new Error('Falta la conexi?n de base de datos')
  const server = app.listen(env.port, () =>
    console.log('APIGeneral disponible en http://localhost:' + env.port)
  )
  const close = () => {
    server.close(() => DBPostgres.end().finally(() => process.exit(0)))
    setTimeout(() => process.exit(1), 10000).unref()
  }
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
}
