import { z } from 'zod'
import { invalid } from './errors.js'

export const gameId = z.enum(['stellar-assault', 'tap-tap-mine'])
const text = (min, max) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((value) => !/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))
export const emptyBody = z.strictObject({})
export const profileInput = z.strictObject({ displayName: text(2, 40) })
export const deletionInput = z.strictObject({ confirmation: z.literal('DELETE') })
export const preferencesSchema = z.strictObject({
  locale: z.enum(['es', 'en']),
  theme: z.enum(['light', 'dark', 'system']),
  palette: z.enum([
    'amber',
    'cyan',
    'graphite',
    'arcade',
    'industrial',
    'contrast',
    'magenta',
    'violet'
  ]),
  notifications: z.strictObject({
    enabled: z.boolean(),
    inApp: z.boolean(),
    email: z.boolean(),
    releases: z.boolean(),
    gameUpdates: z.boolean(),
    studioNews: z.boolean(),
    events: z.boolean(),
    supportReplies: z.boolean(),
    games: z
      .array(gameId)
      .max(20)
      .transform((ids) => [...new Set(ids)])
  })
})
export const defaultPreferences = {
  locale: 'es',
  theme: 'system',
  palette: 'amber',
  notifications: {
    enabled: true,
    inApp: true,
    email: false,
    releases: false,
    gameUpdates: false,
    studioNews: false,
    events: false,
    supportReplies: true,
    games: ['stellar-assault', 'tap-tap-mine']
  }
}
export const supportInput = z.strictObject({
  gameId: gameId.nullable(),
  subject: text(5, 120),
  message: text(20, 5000)
})
export const readInput = z.strictObject({ read: z.literal(true) })
export const idSchema = z.uuid()
export const notificationSchema = z.strictObject({
  recipientId: z.string().regex(/^user_[A-Za-z0-9_-]{1,128}$/),
  eventKey: z.string().min(1).max(200),
  type: z.enum(['releases', 'gameUpdates', 'studioNews', 'events', 'supportReplies']),
  gameId: gameId.nullable(),
  title: z.strictObject({ es: text(1, 160), en: text(1, 160) }),
  body: z.strictObject({ es: text(1, 2000), en: text(1, 2000) }),
  href: z
    .string()
    .nullable()
    .refine((value) => value === null || safeHref(value))
})

export function safeHref(value) {
  return /^\/(?:es|en)(?:\/(?:juegos|games)(?:\/(?:stellar-assault|tap-tap-mine))?|\/(?:estudio|studio|novedades|news|tienda|store|soporte|support|privacidad|privacy)|\/(?:cuenta|account)(?:\/(?:perfil|profile|preferencias|preferences|notificaciones|notifications))?)?$/.test(
    value
  )
}
export function parse(schema, value) {
  const result = schema.safeParse(value)
  if (!result.success) throw invalid()
  return result.data
}
export function pagination(query) {
  if (Object.keys(query).some((key) => !['cursor', 'limit'].includes(key))) throw invalid()
  const limit = query.limit === undefined ? 25 : Number(query.limit)
  if (
    query.limit !== undefined &&
    (typeof query.limit !== 'string' || !/^[1-9][0-9]{0,2}$/.test(query.limit))
  )
    throw invalid()
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw invalid()
  if (query.cursor === undefined) return { limit, cursor: null }
  try {
    if (
      typeof query.cursor !== 'string' ||
      query.cursor.length > 256 ||
      !/^[A-Za-z0-9_-]+$/.test(query.cursor)
    )
      throw new Error()
    const cursor = JSON.parse(Buffer.from(query.cursor, 'base64url').toString())
    if (
      !Array.isArray(cursor) ||
      cursor.length !== 2 ||
      typeof cursor[0] !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(cursor[0]) ||
      !Number.isFinite(Date.parse(cursor[0])) ||
      !z.uuid().safeParse(cursor[1]).success
    )
      throw new Error()
    return { limit, cursor }
  } catch {
    throw invalid('INVALID_CURSOR')
  }
}
export function page(rows, limit, serialize) {
  const items = rows.slice(0, limit)
  const last = items.at(-1)
  return {
    items: items.map(serialize),
    nextCursor:
      rows.length > limit
        ? Buffer.from(JSON.stringify([last.cursor_at, last.id])).toString('base64url')
        : null
  }
}
