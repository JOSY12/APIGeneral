import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import dotenv from 'dotenv'
import { assertLocalDatabase } from './guard-local.js'

const action = process.argv[2] || 'setup'
mkdirSync('.local', { recursive: true })
if (!existsSync('.local/docker.env')) {
  if (existsSync('.env.local'))
    throw new Error(
      'Ya existe .env.local: configura .local/docker.env sin sobrescribir tus variables'
    )
  const password = randomBytes(24).toString('hex')
  writeFileSync(
    '.local/docker.env',
    'POSTGRES_USER=apigeneral_local\nPOSTGRES_PASSWORD=' +
      password +
      '\nPOSTGRES_DB=apigeneral_local\n',
    { mode: 0o600 }
  )
  writeFileSync(
    '.env.local',
    [
      'DATABASE_URL=postgresql://apigeneral_local:' +
        password +
        '@127.0.0.1:55432/apigeneral_local',
      'TEST_DATABASE_URL=postgresql://apigeneral_local:' +
        password +
        '@127.0.0.1:55432/apigeneral_test',
      'PORT=3000',
      'ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3000',
      'STRIPE_REDIRECCION=http://localhost:5173'
    ].join('\n') + '\n',
    { mode: 0o600 }
  )
}
dotenv.config({ path: '.env.local', quiet: true })
assertLocalDatabase(process.env.DATABASE_URL, 'apigeneral_local')
assertLocalDatabase(process.env.TEST_DATABASE_URL, 'apigeneral_test')
function docker(args, input) {
  const result = spawnSync('docker', args, {
    input,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe']
  })
  if (result.status !== 0) throw new Error((result.stderr || 'Docker falló').trim())
  return result.stdout
}
function sql(database, query) {
  return docker(
    [
      'exec',
      '-i',
      'apigeneral-postgres-local',
      'psql',
      '-X',
      '-A',
      '-t',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      'apigeneral_local',
      '-d',
      database
    ],
    query
  )
}
if (action === 'setup') {
  docker(['compose', '-f', 'compose.local.yml', 'up', '-d', '--wait'])
  const present = sql('apigeneral_local', "SELECT to_regclass('sena.usuarios') IS NOT NULL;")
  if (present.trim() !== 't')
    sql(
      'apigeneral_local',
      readFileSync('database/schema.original.sql', 'utf8').replace(
        'CREATE SCHEMA public;',
        'CREATE SCHEMA IF NOT EXISTS public;'
      )
    )
  const testPresent = sql(
    'apigeneral_local',
    "SELECT 1 FROM pg_database WHERE datname='apigeneral_test';"
  )
  if (testPresent.trim() !== '1') sql('apigeneral_local', 'CREATE DATABASE apigeneral_test;')
  console.log('Base local lista en 127.0.0.1:55432. Base de pruebas separada: apigeneral_test.')
} else if (action === 'seed') {
  sql('apigeneral_local', readFileSync('database/seed.local.sql', 'utf8'))
  console.log('Datos ficticios locales creados de forma idempotente.')
} else throw new Error('Acción desconocida')
