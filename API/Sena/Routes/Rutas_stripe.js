import { Router } from 'express'
import { rateLimit } from '../../src/rate-limit.js'
import { comprar_producto } from '../Controllers/Stripe_control.js'

const rutasstripe = Router()

rutasstripe.post('/comprar', rateLimit('sena-checkout', 10, 60), comprar_producto)

export default rutasstripe
