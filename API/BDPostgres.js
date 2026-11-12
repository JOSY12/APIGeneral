import pg from 'pg'
import { env } from './src/config/env.js'

export const DBPostgres = new pg.Pool({
  connectionString: env.databaseUrl,
  max: Number(process.env.DB_POOL_MAX || 5),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  statement_timeout: 15000,
  application_name: 'apigeneral'
})
DBPostgres.on('error', (error) =>
  console.error(JSON.stringify({ event: 'database_pool_error', code: error.code || 'DB_ERROR' }))
)

export async function transaction(work) {
  const client = await DBPostgres.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}
