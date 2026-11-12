import '../src/config/env.js'
import pg from 'pg'
import { readdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { assertLocalDatabase } from './guard-local.js'

export async function migrate(connection) {
  const url = new URL(connection)
  const name = decodeURIComponent(url.pathname.slice(1))
  if (!['apigeneral_local', 'apigeneral_test'].includes(name))
    throw new Error('Migración automática limitada a bases locales dedicadas')
  assertLocalDatabase(connection, name)
  const client = new pg.Client({ connectionString: connection })
  await client.connect()
  try {
    await client.query(
      'CREATE TABLE IF NOT EXISTS public.apigeneral_migrations (name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())'
    )
    await client.query('SELECT pg_advisory_lock(582170114)')
    for (const name of (await readdir(new URL('../supabase/migrations/', import.meta.url)))
      .filter((x) => x.endsWith('.sql'))
      .sort()) {
      const sql = await readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8')
      const hash = createHash('sha256').update(sql).digest('hex')
      const existing = await client.query(
        'SELECT sha256 FROM public.apigeneral_migrations WHERE name=$1',
        [name]
      )
      if (existing.rowCount) {
        if (existing.rows[0].sha256 !== hash)
          throw new Error('Una migración aplicada cambió: ' + name)
        continue
      }
      await client.query('BEGIN')
      try {
        await client.query(sql)
        await client.query(
          'INSERT INTO public.apigeneral_migrations (name,sha256) VALUES ($1,$2)',
          [name, hash]
        )
        await client.query('COMMIT')
        console.log('Migración local aplicada: ' + name)
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(582170114)').catch(() => {})
    await client.end()
  }
}
if (process.argv[1]?.endsWith('migrate.js')) await migrate(process.env.DATABASE_URL)
