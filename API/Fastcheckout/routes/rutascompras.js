import { Router } from 'express'
import { rateLimit } from '../../src/rate-limit.js'
import {
  // comprarmercadopago,
  comprarstripe
} from '../controllers/controllerscompras.js'
const rutascompras = Router()

// rutascompras.post('/mercadopago', comprarmercadopago)
rutascompras.post(
  '/stripe',
  rateLimit('guest-checkout', 60, 60, (req) => req.headers.origin || 'sin-origen'),
  comprarstripe
)

export default rutascompras
