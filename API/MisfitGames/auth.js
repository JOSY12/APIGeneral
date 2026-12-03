import { createClerkClient, verifyToken } from '@clerk/express'
import { MisfitError } from './errors.js'

const denied = (code = 'UNAUTHENTICATED') =>
  new MisfitError(401, code, 'Debes iniciar sesión en MisfitGames.')
export function providerUnavailable() {
  return new MisfitError(
    503,
    'SERVICE_UNAVAILABLE',
    'El proveedor de identidad no está disponible.'
  )
}

export function createMisfitAuth(config, { provider, verify = verifyToken } = {}) {
  let client = provider || null
  if (!client && config.ready) {
    try {
      client = createClerkClient({
        secretKey: config.secretKey,
        publishableKey: config.publishableKey
      })
    } catch {
      /* Invalid Misfit keys must not prevent the other apps from starting. */
    }
  }
  async function authenticate(req) {
    if (!client) throw providerUnavailable()
    const header = req.get('Authorization') || ''
    if (!/^Bearer [^\s]+$/.test(header)) throw denied()
    let claims
    try {
      const result = await verify(header.slice(7), {
        secretKey: config.secretKey,
        issuer: config.issuer,
        authorizedParties: config.origins,
        clockSkewInMs: 0
      })
      if (result.errors) throw result.errors[0]
      claims = typeof result.sub === 'string' ? result : result.data
      // Pinned Clerk SDK session category; JWT templates cannot authorize these routes.
      const jwtHeader = JSON.parse(
        Buffer.from(header.slice(7).split('.')[0], 'base64url').toString()
      )
      if (jwtHeader.cat !== 'cl_B7d4PD111AAA' || !claims) throw denied()
    } catch (error) {
      if (/jwk-failed-to-resolve|jwk-remote/i.test(error.reason || '')) throw providerUnavailable()
      throw denied(/expired/i.test(error.reason || '') ? 'SESSION_EXPIRED' : 'UNAUTHENTICATED')
    }
    const now = Math.floor(Date.now() / 1000)
    if (
      claims.iss !== config.issuer ||
      !config.origins.includes(claims.azp) ||
      typeof claims.exp !== 'number' ||
      claims.exp <= now ||
      typeof claims.iat !== 'number' ||
      claims.iat > now ||
      (claims.nbf !== undefined && claims.nbf > now) ||
      !/^user_[A-Za-z0-9_-]{1,128}$/.test(claims.sub || '') ||
      !/^sess_[A-Za-z0-9_-]{1,128}$/.test(claims.sid || '')
    )
      throw denied(claims.exp <= now ? 'SESSION_EXPIRED' : 'UNAUTHENTICATED')
    let session
    try {
      session = await client.sessions.getSession(claims.sid)
    } catch (error) {
      // A previously authorized deletion can finish after Clerk already removed the identity.
      if (error.status === 404 && req.method === 'DELETE' && req.path === '/me') {
        return { userId: claims.sub, claims, session: null }
      }
      if (error.status === 404 || error.status === 401) throw denied()
      throw providerUnavailable()
    }
    if (session.userId !== claims.sub || session.status !== 'active') throw denied()
    return { userId: claims.sub, claims, session }
  }
  async function getVerifiedProfile(id) {
    let user
    try {
      user = await client.users.getUser(id)
    } catch (error) {
      if (error.status === 404) throw denied()
      throw providerUnavailable()
    }
    if (user.id !== id) throw denied()
    if (user.banned || user.locked)
      throw new MisfitError(403, 'ACCOUNT_DISABLED', 'La cuenta no está activa.')
    const email = user.emailAddresses?.find((email) => email.id === user.primaryEmailAddressId)
    if (!email || email.verification?.status !== 'verified') {
      throw new MisfitError(403, 'EMAIL_NOT_VERIFIED', 'Verifica tu correo principal en Clerk.')
    }
    // All website deletions must clean both Clerk and the application's own data.
    if (user.deleteSelfEnabled) {
      try {
        await client.users.updateUser(id, { deleteSelfEnabled: false })
      } catch {
        throw providerUnavailable()
      }
    }
    const name = (user.username || [user.firstName, user.lastName].filter(Boolean).join(' '))
      .replace(/[<>\u0000-\u001f]/g, '')
      .trim()
      .slice(0, 40)
    return {
      id,
      displayName: name.length >= 2 ? name : 'Miembro',
      email: email.emailAddress,
      avatarUrl: /^https:\/\//.test(user.imageUrl || '') ? user.imageUrl : null
    }
  }
  async function deleteIdentity(id) {
    try {
      await client.users.deleteUser(id)
    } catch (error) {
      if (error.status !== 404) throw providerUnavailable()
    }
  }
  return { ready: Boolean(client), authenticate, getVerifiedProfile, deleteIdentity }
}

export function requireRecentAuthentication(identity) {
  const now = Date.now()
  const { claims, session } = identity
  if (!session || claims.act || session.actor) {
    throw new MisfitError(
      403,
      'RECENT_AUTH_REQUIRED',
      'Vuelve a autenticarte antes de eliminar tu cuenta.'
    )
  }
  const firstFactor = claims.fva?.[0]
  const verifiedRecently =
    Number.isInteger(firstFactor) &&
    firstFactor >= 0 &&
    firstFactor * 60 + now / 1000 - claims.iat <= 600
  const newlySignedIn =
    !claims.fva &&
    Number.isFinite(session.createdAt) &&
    session.createdAt <= now &&
    now - session.createdAt <= 600000
  if (!verifiedRecently && !newlySignedIn) {
    throw new MisfitError(
      403,
      'RECENT_AUTH_REQUIRED',
      'Vuelve a autenticarte antes de eliminar tu cuenta.'
    )
  }
}
