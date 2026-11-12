import { getIdentity } from '../../src/auth.js'
import { createCheckout } from '../../src/checkout.js'
import { safeErrorResponse } from '../../src/http.js'
export async function comprar_producto(req, res) {
  try {
    return res.status(200).json(await createCheckout(req, getIdentity(req).userId))
  } catch (error) {
    return safeErrorResponse(req, res, error)
  }
}
