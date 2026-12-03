import { Router } from 'express'
import { createHash } from 'node:crypto'
import { readMisfitConfig, disabledCapabilities } from './config.js'
import { createMisfitAuth, requireRecentAuthentication } from './auth.js'
import { MisfitError, invalid, misfitErrorHandler } from './errors.js'
import { createMisfitStore, profile, notification, ticket, limit } from './store.js'
import {
  parse,
  emptyBody,
  profileInput,
  deletionInput,
  preferencesSchema,
  supportInput,
  readInput,
  idSchema,
  pagination,
  page
} from './validation.js'

const featureUnavailable = () =>
  new MisfitError(503, 'FEATURE_UNAVAILABLE', 'Esta función todavía no está disponible.')
export function createMisfitRouter({ pool, config = readMisfitConfig(), provider, verify } = {}) {
  const router = Router()
  const store = createMisfitStore(pool)
  const auth = createMisfitAuth(config, { provider, verify })
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  router.get('/public/config', async (req, res) => {
    if (!config.accountsEnabled || !auth.ready) return res.json(disabledCapabilities)
    try {
      const { rows } = await pool.query(
        "SELECT count(*)::int AS tables,bool_and(relrowsecurity AND has_schema_privilege(current_user,n.oid,'USAGE') AND has_table_privilege(current_user,c.oid,'SELECT') AND has_table_privilege(current_user,c.oid,'INSERT') AND has_table_privilege(current_user,c.oid,'UPDATE') AND has_table_privilege(current_user,c.oid,'DELETE')) AS ready FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='misfitgames' AND c.relkind='r' AND c.relname=ANY($1::text[])",
        [
          [
            'accounts',
            'preferences',
            'notifications',
            'support_tickets',
            'support_replies',
            'request_limits'
          ]
        ]
      )
      if (rows[0].tables !== 6 || !rows[0].ready) return res.json(disabledCapabilities)
      return res.json({
        accountsEnabled: true,
        notificationsEnabled: config.notificationsEnabled,
        supportEnabled: config.supportEnabled,
        emailNotificationsEnabled: false
      })
    } catch {
      return res.json(disabledCapabilities)
    }
  })
  router.use(async (req, res, next) => {
    if (!config.accountsEnabled || !auth.ready) throw featureUnavailable()
    req.misfit = await auth.authenticate(req)
    // Autocommit keeps failed or invalid authenticated requests in the durable quota too.
    await limit(pool, req.misfit.userId, 'general', 120, 60)
    next()
  })
  const capable = (name) => (req, res, next) => {
    if (!config[name]) throw featureUnavailable()
    next()
  }
  router.post('/account/sync', async (req, res) => {
    parse(emptyBody, req.body)
    const data = await auth.getVerifiedProfile(req.misfit.userId)
    return res.json(await store.sync(data))
  })
  router.get('/me', async (req, res) => {
    const result = await store.member(req.misfit.userId, async (client, account) =>
      profile(account)
    )
    res.json(result)
  })
  router.patch('/me', async (req, res) => {
    const data = parse(profileInput, req.body)
    const result = await store.member(req.misfit.userId, async (client) => {
      const { rows } = await client.query(
        'UPDATE misfitgames.accounts SET display_name=$2,name_customized=true,updated_at=now() WHERE id=$1 RETURNING *',
        [req.misfit.userId, data.displayName]
      )
      return profile(rows[0])
    })
    res.json(result)
  })
  router.get('/me/preferences', async (req, res) => {
    res.json(
      await store.member(req.misfit.userId, async (client) => {
        const { rows } = await client.query(
          'SELECT data FROM misfitgames.preferences WHERE account_id=$1',
          [req.misfit.userId]
        )
        return rows[0].data
      })
    )
  })
  router.put('/me/preferences', async (req, res) => {
    const data = parse(preferencesSchema, req.body)
    if (data.notifications.email)
      throw new MisfitError(
        409,
        'EMAIL_CHANNEL_UNAVAILABLE',
        'El canal de correo no está disponible.'
      )
    res.json(
      await store.member(req.misfit.userId, async (client) => {
        const { rows } = await client.query(
          'UPDATE misfitgames.preferences SET data=$2,updated_at=now() WHERE account_id=$1 RETURNING data',
          [req.misfit.userId, JSON.stringify(data)]
        )
        return rows[0].data
      })
    )
  })
  router.get('/me/notifications', capable('notificationsEnabled'), async (req, res) => {
    const paging = pagination(req.query)
    res.json(
      await store.member(req.misfit.userId, async (client) => {
        const rows = await store.notificationRows(client, req.misfit.userId, paging)
        const count = await client.query(
          'SELECT count(*)::int AS count FROM misfitgames.notifications WHERE account_id=$1 AND read_at IS NULL',
          [req.misfit.userId]
        )
        return { ...page(rows, paging.limit, notification), unreadCount: count.rows[0].count }
      })
    )
  })
  router.post('/me/notifications/read-all', capable('notificationsEnabled'), async (req, res) => {
    parse(emptyBody, req.body)
    res.json(
      await store.member(req.misfit.userId, async (client) => {
        const result = await client.query(
          'UPDATE misfitgames.notifications SET read_at=now() WHERE account_id=$1 AND read_at IS NULL',
          [req.misfit.userId]
        )
        return { updated: result.rowCount, unreadCount: 0 }
      })
    )
  })
  router.patch('/me/notifications/:id', capable('notificationsEnabled'), async (req, res) => {
    const id = parse(idSchema, req.params.id)
    parse(readInput, req.body)
    res.json(
      await store.member(req.misfit.userId, async (client) => {
        const { rows } = await client.query(
          'UPDATE misfitgames.notifications SET read_at=COALESCE(read_at,now()) WHERE account_id=$1 AND id=$2 RETURNING *',
          [req.misfit.userId, id]
        )
        if (!rows.length) throw new MisfitError(404, 'NOT_FOUND', 'El aviso no existe.')
        return notification(rows[0])
      })
    )
  })
  router.get('/me/support', capable('supportEnabled'), async (req, res) => {
    const paging = pagination(req.query)
    res.json(
      await store.member(req.misfit.userId, async (client) =>
        page(await store.supportRows(client, req.misfit.userId, paging), paging.limit, ticket)
      )
    )
  })
  router.post('/me/support', capable('supportEnabled'), async (req, res) => {
    const data = parse(supportInput, req.body)
    const hash = createHash('sha256').update(JSON.stringify(data)).digest('hex')
    const key = req.get('Idempotency-Key') || 'body:' + hash
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(key)) throw invalid()
    const result = await store.member(req.misfit.userId, async (client) => {
      const existing = await client.query(
        'SELECT * FROM misfitgames.support_tickets WHERE account_id=$1 AND request_key=$2',
        [req.misfit.userId, key]
      )
      if (existing.rows.length) {
        if (existing.rows[0].request_hash !== hash)
          throw new MisfitError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'La clave de reintento ya corresponde a otra solicitud.'
          )
        return ticket(existing.rows[0])
      }
      await limit(client, req.misfit.userId, 'support', 5, 3600)
      const { rows } = await client.query(
        'INSERT INTO misfitgames.support_tickets(account_id,game_id,subject,message,request_key,request_hash) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
        [req.misfit.userId, data.gameId, data.subject, data.message, key, hash]
      )
      return ticket(rows[0])
    })
    res.status(201).json(result)
  })
  router.get('/me/export', async (req, res) => {
    const result = await store.member(req.misfit.userId, async (client, account) => {
      await limit(client, req.misfit.userId, 'export', 5, 3600)
      const preferences = await client.query(
        'SELECT data FROM misfitgames.preferences WHERE account_id=$1',
        [req.misfit.userId]
      )
      return {
        formatVersion: 1,
        exportedAt: new Date().toISOString(),
        profile: profile(account),
        preferences: preferences.rows[0].data,
        notifications: (await store.notificationRows(client, req.misfit.userId)).map(notification),
        support: (await store.supportRows(client, req.misfit.userId)).map(ticket)
      }
    })
    res.set('Content-Disposition', 'attachment; filename="misfitgames-account.json"').json(result)
  })
  router.delete('/me', async (req, res) => {
    parse(deletionInput, req.body)
    const done = await store.startDeletion(req.misfit.userId, () =>
      requireRecentAuthentication(req.misfit)
    )
    if (!done) {
      await auth.deleteIdentity(req.misfit.userId)
      await store.finishDeletion(req.misfit.userId)
    }
    res.status(204).end()
  })
  router.use((req, res, next) => next(new MisfitError(404, 'NOT_FOUND', 'Ruta no encontrada.')))
  router.use(misfitErrorHandler)
  return router
}
