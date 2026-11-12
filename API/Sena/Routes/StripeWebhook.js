import { Router } from 'express'
import { env } from '../../src/config/env.js'
import { fulfillEvent } from '../../src/fulfillment.js'
const router = Router()
router.post('/webhook', async (req, res) => {
  if (!env.stripeWebhookSecret)
    return res.status(503).json({ error: 'Firma de Stripe no configurada' })
  let event
  try {
    event = req.services.stripe.webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      env.stripeWebhookSecret
    )
  } catch {
    return res.status(400).json({ error: 'Firma de webhook inválida' })
  }
  try {
    const result = await fulfillEvent(event, req.services.stripe)
    if (result.review)
      console.error(
        JSON.stringify({
          event: 'paid_order_requires_review',
          sessionId: event.data.object.id,
          legacy: Boolean(result.legacy)
        })
      )
    return res.status(200).json({ recibido: true, ...result })
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'stripe_webhook_failed',
        requestId: req.requestId,
        code: error.code || (/^[A-Z_]+$/.test(error.message) ? error.message : 'FULFILLMENT_ERROR')
      })
    )
    return res.status(500).json({ error: 'No se pudo registrar el evento; se reintentará' })
  }
})
export default router
