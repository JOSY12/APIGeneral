import { createHash } from 'node:crypto'
import { MisfitError } from './errors.js'
import { defaultPreferences, notificationSchema, parse } from './validation.js'

const iso = (value) => (value === null ? null : new Date(value).toISOString())
export const profile = (row) => ({
  id: row.id,
  displayName: row.display_name,
  email: row.email,
  avatarUrl: row.avatar_url,
  createdAt: iso(row.created_at)
})
export const notification = (row) => ({
  id: row.id,
  type: row.type,
  gameId: row.game_id,
  title: row.title,
  body: row.body,
  href: row.href,
  createdAt: iso(row.created_at),
  readAt: iso(row.read_at)
})
export const ticket = (row) => ({
  id: row.id,
  gameId: row.game_id,
  subject: row.subject,
  message: row.message,
  status: row.status,
  createdAt: iso(row.created_at),
  updatedAt: iso(row.updated_at),
  replies: (row.replies || []).map((reply) => ({
    id: reply.id,
    message: reply.message,
    createdAt: iso(reply.created_at),
    fromSupport: reply.from_support
  }))
})
const disabled = () => new MisfitError(403, 'ACCOUNT_DISABLED', 'La membresía no está activa.')
const unsynced = () =>
  new MisfitError(409, 'ACCOUNT_SYNC_REQUIRED', 'Sincroniza primero tu cuenta.')

export async function transaction(pool, work) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

export async function limit(client, id, name, maximum, seconds) {
  const bucket = name + ':' + createHash('sha256').update(id).digest('hex')
  const { rows } = await client.query(
    "INSERT INTO misfitgames.request_limits(bucket,requests,resets_at) VALUES($1,1,now()+$2*interval '1 second') ON CONFLICT(bucket) DO UPDATE SET requests=CASE WHEN misfitgames.request_limits.resets_at<=now() THEN 1 ELSE misfitgames.request_limits.requests+1 END,resets_at=CASE WHEN misfitgames.request_limits.resets_at<=now() THEN EXCLUDED.resets_at ELSE misfitgames.request_limits.resets_at END RETURNING requests,GREATEST(1,CEIL(EXTRACT(epoch FROM resets_at-now())))::int AS wait",
    [bucket, seconds]
  )
  if (rows[0].requests > maximum) {
    const error = new MisfitError(429, 'RATE_LIMITED', 'Demasiadas solicitudes.')
    error.retryAfter = rows[0].wait
    throw error
  }
}

export function createMisfitStore(pool) {
  async function member(id, work) {
    return transaction(pool, async (client) => {
      const { rows } = await client.query(
        'SELECT * FROM misfitgames.accounts WHERE id=$1 FOR UPDATE',
        [id]
      )
      if (!rows.length) throw unsynced()
      if (rows[0].status !== 'active') throw disabled()
      return work(client, rows[0])
    })
  }
  async function sync(data) {
    return transaction(pool, async (client) => {
      await limit(client, data.id, 'sync', 20, 60)
      const { rows } = await client.query(
        "INSERT INTO misfitgames.accounts(id,display_name,email,avatar_url) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET display_name=CASE WHEN misfitgames.accounts.name_customized THEN misfitgames.accounts.display_name ELSE EXCLUDED.display_name END,email=EXCLUDED.email,avatar_url=EXCLUDED.avatar_url,updated_at=now() WHERE misfitgames.accounts.status='active' RETURNING *",
        [data.id, data.displayName, data.email, data.avatarUrl]
      )
      if (!rows.length) throw disabled()
      await client.query(
        'INSERT INTO misfitgames.preferences(account_id,data) VALUES($1,$2) ON CONFLICT(account_id) DO NOTHING',
        [data.id, JSON.stringify(defaultPreferences)]
      )
      const prefs = await client.query(
        'SELECT data FROM misfitgames.preferences WHERE account_id=$1',
        [data.id]
      )
      return { profile: profile(rows[0]), preferences: prefs.rows[0].data }
    })
  }
  async function supportRows(client, id, paging = null) {
    const args = [id]
    let cursorCondition = ''
    if (paging?.cursor) {
      args.push(...paging.cursor)
      cursorCondition = ' AND (created_at,id)<($2::timestamptz,$3::uuid)'
    }
    let limitClause = ''
    if (paging) {
      args.push(paging.limit + 1)
      limitClause = ' LIMIT $' + args.length
    }
    const result = await client.query(
      "SELECT *,to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') || 'T' || to_char(created_at AT TIME ZONE 'UTC','HH24:MI:SS.US') || 'Z' AS cursor_at FROM misfitgames.support_tickets WHERE account_id=$1" +
        cursorCondition +
        ' ORDER BY created_at DESC,id DESC' +
        limitClause,
      args
    )
    if (result.rows.length) {
      const replies = await client.query(
        'SELECT r.id,r.ticket_id,r.message,r.from_support,r.created_at FROM misfitgames.support_replies r JOIN misfitgames.support_tickets t ON t.id=r.ticket_id WHERE t.account_id=$1 AND r.ticket_id=ANY($2::uuid[]) ORDER BY r.created_at,r.id',
        [id, result.rows.map((row) => row.id)]
      )
      for (const row of result.rows)
        row.replies = replies.rows.filter((reply) => reply.ticket_id === row.id)
    }
    return result.rows
  }
  async function notificationRows(client, id, paging = null) {
    const args = [id]
    let cursorCondition = ''
    if (paging?.cursor) {
      args.push(...paging.cursor)
      cursorCondition = ' AND (created_at,id)<($2::timestamptz,$3::uuid)'
    }
    let limitClause = ''
    if (paging) {
      args.push(paging.limit + 1)
      limitClause = ' LIMIT $' + args.length
    }
    const { rows } = await client.query(
      "SELECT *,to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') || 'T' || to_char(created_at AT TIME ZONE 'UTC','HH24:MI:SS.US') || 'Z' AS cursor_at FROM misfitgames.notifications WHERE account_id=$1" +
        cursorCondition +
        ' ORDER BY created_at DESC,id DESC' +
        limitClause,
      args
    )
    return rows
  }
  async function startDeletion(id, authorize) {
    return transaction(pool, async (client) => {
      const { rows } = await client.query(
        'SELECT * FROM misfitgames.accounts WHERE id=$1 FOR UPDATE',
        [id]
      )
      if (!rows.length) throw unsynced()
      if (rows[0].status === 'deleted') return true
      if (rows[0].status === 'suspended') throw disabled()
      if (rows[0].status === 'active') {
        authorize()
        await limit(client, id, 'delete', 5, 3600)
        await client.query(
          "UPDATE misfitgames.accounts SET status='deleting',deletion_authorized_at=now(),updated_at=now() WHERE id=$1",
          [id]
        )
      }
      return false
    })
  }
  async function finishDeletion(id) {
    return transaction(pool, async (client) => {
      const { rows } = await client.query(
        'SELECT status FROM misfitgames.accounts WHERE id=$1 FOR UPDATE',
        [id]
      )
      if (!rows.length || !['deleting', 'deleted'].includes(rows[0].status)) throw disabled()
      if (rows[0].status === 'deleted') return
      await client.query('DELETE FROM misfitgames.notifications WHERE account_id=$1', [id])
      await client.query('DELETE FROM misfitgames.support_tickets WHERE account_id=$1', [id])
      await client.query('DELETE FROM misfitgames.preferences WHERE account_id=$1', [id])
      const digest = createHash('sha256').update(id).digest('hex')
      await client.query('DELETE FROM misfitgames.request_limits WHERE bucket=ANY($1::text[])', [
        ['general', 'sync', 'support', 'export', 'delete'].map((name) => name + ':' + digest)
      ])
      await client.query(
        "UPDATE misfitgames.accounts SET status='deleted',display_name='',email=NULL,avatar_url=NULL,name_customized=false,deleted_at=now(),updated_at=now() WHERE id=$1",
        [id]
      )
    })
  }
  return { member, sync, supportRows, notificationRows, startDeletion, finishDeletion }
}

// Internal event delivery only. There is deliberately no public notification-publishing endpoint.
export async function deliverNotification(pool, event, { enabled = false } = {}) {
  const data = parse(notificationSchema, event)
  if (!enabled) return null
  return transaction(pool, async (client) => {
    const { rows } = await client.query(
      'SELECT a.status,p.data FROM misfitgames.accounts a JOIN misfitgames.preferences p ON p.account_id=a.id WHERE a.id=$1 FOR UPDATE OF a',
      [data.recipientId]
    )
    const prefs = rows[0]?.data.notifications
    if (
      rows[0]?.status !== 'active' ||
      !prefs?.enabled ||
      !prefs.inApp ||
      !prefs[data.type] ||
      (data.gameId && !prefs.games.includes(data.gameId))
    )
      return null
    const result = await client.query(
      'INSERT INTO misfitgames.notifications(account_id,event_key,type,game_id,title,body,href) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(account_id,event_key) DO NOTHING RETURNING *',
      [
        data.recipientId,
        data.eventKey,
        data.type,
        data.gameId,
        JSON.stringify(data.title),
        JSON.stringify(data.body),
        data.href
      ]
    )
    if (result.rows.length) return notification(result.rows[0])
    const existing = await client.query(
      'SELECT * FROM misfitgames.notifications WHERE account_id=$1 AND event_key=$2',
      [data.recipientId, data.eventKey]
    )
    return notification(existing.rows[0])
  })
}
