import { Router } from 'express'
import { verifyWebhook } from '@clerk/express/webhooks'
import { transaction } from '../../BDPostgres.js'
import { env } from '../../src/config/env.js'
import { anonymizeUser } from '../../src/users.js'
const router = Router()

router.post('/webhook', async (req, res) => {
  if (!env.clerkWebhookSecret)
    return res.status(503).json({ error: 'Firma de Clerk no configurada' })
  let event
  try {
    const verify = req.services.clerkVerifier || verifyWebhook
    event = await verify(req, { signingSecret: env.clerkWebhookSecret })
  } catch {
    return res.status(400).json({ error: 'Firma de webhook inválida' })
  }
  if (!['user.created', 'user.updated', 'user.deleted'].includes(event.type))
    return res.status(200).json({ recibido: true })
  const id = event.data?.id
  const delivery = req.headers['svix-id']
  const modified = Number(
    event.type === 'user.deleted'
      ? event.timestamp || Number(req.headers['svix-timestamp']) * 1000
      : event.data?.updated_at || event.timestamp || Number(req.headers['svix-timestamp']) * 1000
  )
  if (typeof id !== 'string' || !id || !delivery || !Number.isFinite(modified) || modified <= 0)
    return res.status(400).json({ error: 'Evento inválido' })
  try {
    await transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [id])
      const accepted = await client.query(
        'INSERT INTO sena.webhook_eventos (proveedor,evento_id,tipo) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING evento_id',
        ['clerk', delivery, event.type]
      )
      if (!accepted.rowCount) return
      const state = await client.query(
        'SELECT * FROM sena.clerk_sync_state WHERE usuario_id=$1 FOR UPDATE',
        [id]
      )
      if (
        state.rowCount &&
        (state.rows[0].eliminado || Number(state.rows[0].modificado_en) > modified)
      )
        return
      if (event.type === 'user.deleted') {
        await anonymizeUser(client, id)
      } else {
        const data = event.data
        const email =
          data.email_addresses?.find((e) => e.id === data.primary_email_address_id)
            ?.email_address ||
          data.email_addresses?.[0]?.email_address ||
          null
        const name = data.first_name?.trim() || data.username || email?.split('@')[0] || 'Usuario'
        const existing = await client.query('SELECT id FROM sena.usuarios WHERE id=$1', [id])
        await client.query(
          'INSERT INTO sena.usuarios (id,email,nombre,foto_perfil,apellido,apodo) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO UPDATE SET email=EXCLUDED.email,nombre=EXCLUDED.nombre,foto_perfil=EXCLUDED.foto_perfil,apellido=EXCLUDED.apellido,apodo=EXCLUDED.apodo',
          [id, email, name, data.image_url || null, data.last_name || null, data.username || name]
        )
        const metadata = data.public_metadata || {}
        const admin = metadata.administrador === true
        await client.query(
          'INSERT INTO sena.atributos_usuarios (id,administrador,baneado,rol) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO UPDATE SET administrador=EXCLUDED.administrador,baneado=EXCLUDED.baneado,rol=EXCLUDED.rol',
          [id, admin, metadata.baneado === true, admin ? 'administrador' : 'comprador']
        )
        await client.query('INSERT INTO sena.carritos (id) VALUES ($1) ON CONFLICT DO NOTHING', [
          id
        ])
        if (!existing.rowCount)
          await client.query(
            'INSERT INTO sena.notificaciones (usuario_id,titulo,descripcion) VALUES ($1,$2,$3)',
            [id, 'Registro Techsells', 'Bienvenido a Techsells, tu tienda de tecnología.']
          )
      }
      await client.query(
        'INSERT INTO sena.clerk_sync_state (usuario_id,modificado_en,eliminado) VALUES ($1,$2,$3) ON CONFLICT (usuario_id) DO UPDATE SET modificado_en=EXCLUDED.modificado_en,eliminado=EXCLUDED.eliminado',
        [id, modified, event.type === 'user.deleted']
      )
    })
    return res.status(200).json({ recibido: true })
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'clerk_webhook_failed',
        code: error.code || 'SYNC_ERROR',
        requestId: req.requestId
      })
    )
    return res.status(500).json({ error: 'No se pudo sincronizar el evento' })
  }
})
export default router
