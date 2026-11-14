import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdtemp, writeFile, readFile, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, resolve, basename } from 'node:path'
import { createHash } from 'node:crypto'
import '../src/config/env.js'

const connection = process.env.DATABASE_EXPORT_URL || process.env.URL_BASEDEDATOS_POSTGRES
if (!connection) throw new Error('Falta URL_BASEDEDATOS_POSTGRES o DATABASE_EXPORT_URL')
const url = new URL(connection)
if (!['postgres:', 'postgresql:'].includes(url.protocol))
  throw new Error('Conexión PostgreSQL inválida')
const temp = await mkdtemp(join(tmpdir(), 'apigeneral-export-'))
const target = new URL('../database/schema.original.sql', import.meta.url)
await mkdir(new URL('../database/', import.meta.url), { recursive: true })
try {
  const envFile = join(temp, 'pg.env')
  const values = {
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGSSLMODE: 'require',
    PGCONNECT_TIMEOUT: '15',
    PGOPTIONS: '-c default_transaction_read_only=on'
  }
  if (Object.values(values).some((value) => /[\r\n]/.test(value)))
    throw new Error('Variable de conexión inválida')
  await writeFile(
    envFile,
    Object.entries(values)
      .map(([key, value]) => key + '=' + value)
      .join('\n'),
    { mode: 0o600 }
  )
  const output = createWriteStream(target)
  const child = spawn(
    'docker',
    [
      'run',
      '--rm',
      '--env-file',
      envFile,
      'postgres:15.19-alpine@sha256:eab009ce9447a891d9482702d370bbf132c18563bb87cfdcc2b815c6d3b0372f',
      'pg_dump',
      '--schema-only',
      '--schema=sena',
      '--schema=public',
      '--no-owner',
      '--no-privileges',
      '--lock-wait-timeout=5s'
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  )
  child.stdout.pipe(output)
  let failure = ''
  child.stderr.on('data', (bytes) => {
    failure += bytes.toString()
  })
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', resolve)
  })
  await new Promise((resolve, reject) => {
    if (output.closed) return resolve()
    output.on('close', resolve)
    output.on('error', reject)
  })
  if (code !== 0) {
    await rm(target, { force: true })
    // Never expose the connection string/password in subprocess diagnostics.
    const message = failure
      .replaceAll(decodeURIComponent(url.password), '[REDACTED]')
      .replaceAll(connection, '[REDACTED]')
    throw new Error('No se pudo exportar el esquema: ' + message)
  }
  const sql = await readFile(target)
  const portable = sql
    .toString('utf8')
    .replace(/^\\(?:un)?restrict .*$/gm, '')
    .replace('CREATE SCHEMA public;', 'CREATE SCHEMA IF NOT EXISTS public;')
  await writeFile(new URL('../database/schema.sql', import.meta.url), portable)
  const manifest = {
    exportedAt: new Date().toISOString(),
    schemas: ['sena', 'public'],
    dataIncluded: false,
    ownerAndGrantsIncluded: false,
    sha256: createHash('sha256').update(sql).digest('hex'),
    bytes: sql.length
  }
  await writeFile(
    new URL('../database/export-manifest.json', import.meta.url),
    JSON.stringify(manifest, null, 2) + '\n'
  )
  console.log('Esquema exportado sin filas ni credenciales: database/schema.original.sql')
} finally {
  if (
    resolve(dirname(temp)) !== resolve(tmpdir()) ||
    !basename(temp).startsWith('apigeneral-export-')
  )
    throw new Error('Ruta temporal inesperada')
  await rm(temp, { recursive: true, force: true })
}
