import Stripe from 'stripe'
import { env } from './src/config/env.js'

// Preserve the previous SDK's API contract during this upgrade.
const PagosStripe = new Stripe(process.env.STRIPE_SECRET_KEY || 'sk_test_not_configured', {
  apiVersion: env.stripeApiVersion,
  timeout: 15000,
  maxNetworkRetries: 2
})
export default PagosStripe
