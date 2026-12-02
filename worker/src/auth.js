const FIREBASE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
const MIN_CACHE_TTL_MS = 60_000
const MAX_CACHE_TTL_MS = 6 * 60 * 60 * 1000
const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000
const UNKNOWN_KID_REFRESH_COOLDOWN_MS = 30_000
const MAX_TOKEN_LENGTH = 8192
const JWKS_TIMEOUT_MS = 10_000

export class AuthError extends Error {
  constructor(message, status = 401, code = 'UNAUTHORIZED') {
    super(message)
    this.name = 'AuthError'
    this.status = status
    this.code = code
  }
}

function decodeBase64UrlToBytes(input) {
  if (typeof input !== 'string' || !input || !/^[A-Za-z0-9_-]+$/.test(input)) {
    throw new AuthError('Invalid token encoding.')
  }
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function decodeJwtPart(segment) {
  try {
    const bytes = decodeBase64UrlToBytes(segment)
    const json = new TextDecoder().decode(bytes)
    const parsed = JSON.parse(json)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Not an object')
    }
    return parsed
  } catch {
    throw new AuthError('Malformed authentication token.')
  }
}

function parseMaxAgeMs(cacheControl) {
  if (!cacheControl) return DEFAULT_CACHE_TTL_MS
  const match = String(cacheControl).match(/max-age=(\d+)/i)
  if (!match) return DEFAULT_CACHE_TTL_MS
  const seconds = Number(match[1])
  if (!Number.isFinite(seconds) || seconds <= 0) return DEFAULT_CACHE_TTL_MS
  return Math.min(MAX_CACHE_TTL_MS, Math.max(MIN_CACHE_TTL_MS, seconds * 1000))
}

export function createJwksKeyProvider({
  fetchImpl = fetch,
  jwksUrl = FIREBASE_JWK_URL,
  now = Date.now,
  timeoutMs = JWKS_TIMEOUT_MS,
} = {}) {
  let cachedKeys = new Map()
  let expiresAt = 0
  let lastForcedRefreshAt = 0

  async function refreshKeys() {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let response
    try {
      response = await fetchImpl(jwksUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      })
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new AuthError('Authentication key fetch timed out.', 504, 'UPSTREAM_TIMEOUT')
      }
      throw new AuthError('Could not verify authentication keys.', 502, 'UPSTREAM_ERROR')
    } finally {
      clearTimeout(timer)
    }
    if (!response.ok) {
      throw new AuthError('Could not verify authentication keys.')
    }
    const body = await response.json().catch(() => null)
    const keys = Array.isArray(body?.keys) ? body.keys : null
    if (!keys || keys.length === 0) {
      throw new AuthError('Authentication key set unavailable.')
    }

    const imported = new Map()
    for (const jwk of keys) {
      if (!jwk || typeof jwk.kid !== 'string' || jwk.kty !== 'RSA') continue
      const cryptoKey = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      )
      imported.set(jwk.kid, cryptoKey)
    }

    if (imported.size === 0) {
      throw new AuthError('No valid signing keys found.')
    }

    cachedKeys = imported
    expiresAt = now() + parseMaxAgeMs(response.headers.get('cache-control'))
  }

  return async function getKey(kid) {
    const current = now()
    if (current < expiresAt && cachedKeys.has(kid)) {
      return cachedKeys.get(kid)
    }
    if (current >= expiresAt || current - lastForcedRefreshAt >= UNKNOWN_KID_REFRESH_COOLDOWN_MS) {
      lastForcedRefreshAt = current
      await refreshKeys()
    }
    return cachedKeys.get(kid) || null
  }
}

export function extractBearerToken(authorizationHeader) {
  if (typeof authorizationHeader !== 'string') {
    throw new AuthError('Missing Authorization header.')
  }
  const match = authorizationHeader.match(/^Bearer\s+(\S+)$/i)
  if (!match) {
    throw new AuthError('Authorization header must use Bearer token.')
  }
  const token = match[1]
  if (!token || token.length > MAX_TOKEN_LENGTH) {
    throw new AuthError('Invalid Bearer token.')
  }
  return token
}

export async function verifyFirebaseIdToken(
  token,
  {
    firebaseProjectId,
    getSigningKey,
    nowSeconds = () => Math.floor(Date.now() / 1000),
    allowEmulatorTokens = false,
  }
) {
  if (!firebaseProjectId) {
    throw new Error('FIREBASE_PROJECT_ID is required.')
  }
  const parts = String(token || '').split('.')
  if (parts.length !== 3) {
    throw new AuthError('Invalid Firebase ID token format.')
  }

  const [headerSeg, payloadSeg, sigSeg] = parts
  const header = decodeJwtPart(headerSeg)
  const payload = decodeJwtPart(payloadSeg)
  const currentSeconds = nowSeconds()

  if (header.alg === 'none' && allowEmulatorTokens && sigSeg === '') {
    // Only permitted when explicitly enabled for local Firebase Auth emulator testing.
  } else {
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      throw new AuthError('Unsupported Firebase token signature.')
    }
    const key = await getSigningKey(header.kid)
    if (!key) {
      throw new AuthError('Unrecognized token signing key.')
    }
    const signingInput = new TextEncoder().encode(`${headerSeg}.${payloadSeg}`)
    const signature = decodeBase64UrlToBytes(sigSeg)
    const validSignature = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      signature,
      signingInput
    )
    if (!validSignature) {
      throw new AuthError('Invalid Firebase ID token signature.')
    }
  }

  const expectedIssuer = `https://securetoken.google.com/${firebaseProjectId}`
  if (payload.aud !== firebaseProjectId) {
    throw new AuthError('Token audience mismatch.')
  }
  if (payload.iss !== expectedIssuer) {
    throw new AuthError('Token issuer mismatch.')
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= currentSeconds) {
    throw new AuthError('Firebase ID token has expired.')
  }
  if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat) || payload.iat > currentSeconds + 60) {
    throw new AuthError('Token issued-at claim is invalid.')
  }
  if (
    payload.auth_time !== undefined &&
    (typeof payload.auth_time !== 'number' || !Number.isFinite(payload.auth_time) || payload.auth_time > currentSeconds + 60)
  ) {
    throw new AuthError('Token auth_time claim is invalid.')
  }
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
    throw new AuthError('Token subject claim is invalid.')
  }
  if (payload.user_id !== undefined && payload.user_id !== payload.sub) {
    throw new AuthError('Token user_id claim mismatch.')
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
  }
}
