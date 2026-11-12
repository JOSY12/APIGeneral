import test from 'node:test'
import assert from 'node:assert/strict'
import { parseOrigins } from '../src/config/env.js'
import { parse, productSchema, cartSchema } from '../src/validation.js'
import { assertLocalDatabase } from '../scripts/guard-local.js'
import { allLineItems } from '../src/fulfillment.js'

test('CORS uses exact normalized origins', () => {
  const origins = parseOrigins('https://tienda.example,http://localhost:5173')
  assert.deepEqual(origins, ['https://tienda.example', 'http://localhost:5173'])
  assert.equal(origins.includes('https://tienda.exampl'), false)
  assert.equal(origins.includes('https://tienda.example.attacker.invalid'), false)
  assert.throws(() => parseOrigins('https://tienda.example/path'))
})
test('local tools refuse hosted databases and arbitrary database names', () => {
  assert.throws(() =>
    assertLocalDatabase('postgres://user:pass@db.example.org/prod', 'apigeneral_local')
  )
  assert.throws(() =>
    assertLocalDatabase('postgres://user:pass@localhost/prod', 'apigeneral_local')
  )
  assert.doesNotThrow(() =>
    assertLocalDatabase('postgres://user:pass@localhost:55432/apigeneral_test', 'apigeneral_test')
  )
})
test('missing arrays and malformed numeric fields are controlled validation errors', () => {
  assert.throws(
    () =>
      parse(productSchema, {
        nombre: 'Producto',
        precio: 20,
        stock: 1,
        estado: 'Disponible',
        descripcion: 'demo'
      }),
    (error) => error.status === 400
  )
  assert.throws(
    () => parse(cartSchema, { idproducto: '22222222-2222-4222-8222-222222222222', cantidad: -1 }),
    (error) => error.status === 400
  )
  assert.throws(
    () => parse(cartSchema, { idproducto: '22222222-2222-4222-8222-222222222222', cantidad: 1.5 }),
    (error) => error.status === 400
  )
})
test('Stripe fulfillment retrieves all pages', async () => {
  const seen = []
  const stripe = {
    checkout: {
      sessions: {
        listLineItems: async (id, params) => {
          seen.push(params.starting_after)
          return params.starting_after
            ? { data: [{ id: 'li_2' }], has_more: false }
            : { data: [{ id: 'li_1' }], has_more: true }
        }
      }
    }
  }
  assert.deepEqual(
    (await allLineItems(stripe, 'cs_test')).map((x) => x.id),
    ['li_1', 'li_2']
  )
  assert.deepEqual(seen, [undefined, 'li_1'])
})
