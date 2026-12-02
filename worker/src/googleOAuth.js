const GOOGLE_AUTH_BASE = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo'

export const MEET_READONLY_SCOPE = 'https://www.googleapis.com/auth/meetings.space.readonly'
export const OAUTH_SCOPES = [MEET_READONLY_SCOPE, 'openid', 'email']
const STATE_TTL_SECONDS = 600
const TOKEN_REFRESH_SKEW_SECONDS = 60
const OAUTH_TIMEOUT_MS = 10_000

export class GoogleOAuthError extends Error {
  constructor(message, status = 400, code = 'GOOGLE_OAUTH_ERROR') {
    super(message)
    this.name = 'GoogleOAuthError'
    this.status = status
    this.code = code
  }
}

function toBase64Url(bytes) {
  let binary = ''
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  for (let i = 0; i < view.length; i += 1) {
    binary += String.fromCharCode(view[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(input) {
  if (typeof input !== 'string' || !input || !/^[A-Za-z0-9_-]+$/.test(input)) {
    throw new GoogleOAuthError('Invalid OAuth state encoding.', 400, 'INVALID_OAUTH_STATE')
  }
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

async function deriveKeyMaterial(secret, domain) {
  const data = new TextEncoder().encode(`${domain}:${secret}`)
  return crypto.subtle.digest('SHA-256', data)
}

async function getHmacKey(secret, usage) {
  const raw = await deriveKeyMaterial(secret, 'oauth-state')
  return crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usage
  )
}

async function getAesKey(secret, usage) {
  const raw = await deriveKeyMaterial(secret, 'oauth-token-enc')
  return crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'AES-GCM' },
    false,
    usage
  )
}

export async function encryptTokenPayload(payload, secret) {
  if (!secret) throw new GoogleOAuthError('Token encryption key is not configured.', 500, 'SERVER_CONFIG_ERROR')
  const key = await getAesKey(secret, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plaintext = new TextEncoder().encode(JSON.stringify(payload))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  return `${toBase64Url(iv)}.${toBase64Url(ciphertext)}`
}

export async function decryptTokenPayload(encrypted, secret) {
  if (!secret) throw new GoogleOAuthError('Token encryption key is not configured.', 500, 'SERVER_CONFIG_ERROR')
  const parts = String(encrypted || '').split('.')
  if (parts.length !== 2) {
    throw new GoogleOAuthError('Stored Google connection is corrupted. Please reconnect.', 401, 'GOOGLE_AUTH_INVALID')
  }
  try {
    const iv = fromBase64Url(parts[0])
    const ciphertext = fromBase64Url(parts[1])
    const key = await getAesKey(secret, ['decrypt'])
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext)
    return JSON.parse(new TextDecoder().decode(plaintext))
  } catch {
    throw new GoogleOAuthError('Stored Google connection could not be decrypted. Please reconnect.', 401, 'GOOGLE_AUTH_INVALID')
  }
}

export function createMemoryKv() {
  const store = new Map()
  return {
    async get(key) {
      const entry = store.get(key)
      if (!entry) return null
      if (entry.expiresAt && Date.now() > entry.expiresAt) {
        store.delete(key)
        return null
      }
      return entry.value
    },
    async put(key, value, options = {}) {
      const ttl = Number(options.expirationTtl)
      const expiresAt = Number.isFinite(ttl) && ttl > 0 ? Date.now() + ttl * 1000 : null
      store.set(key, { value: String(value), expiresAt })
    },
    async delete(key) {
      store.delete(key)
    },
  }
}

export function getOAuthKv(env = {}) {
  if (env.GOOGLE_OAUTH_KV && typeof env.GOOGLE_OAUTH_KV.get === 'function') {
    return env.GOOGLE_OAUTH_KV
  }
  return null
}

export function resolveRedirectUri(requestUrl, env = {}) {
  if (typeof env.GOOGLE_OAUTH_REDIRECT_URI === 'string' && env.GOOGLE_OAUTH_REDIRECT_URI.trim()) {
    return env.GOOGLE_OAUTH_REDIRECT_URI.trim()
  }
  return `${requestUrl.origin}/api/google-meet/oauth/callback`
}

export function validateReturnOrigin(candidateOrigin, allowedOrigins) {
  if (!candidateOrigin || typeof candidateOrigin !== 'string') {
    throw new GoogleOAuthError('Missing return origin.', 400, 'INVALID_RETURN_ORIGIN')
  }
  let parsed
  try {
    parsed = new URL(candidateOrigin)
  } catch {
    throw new GoogleOAuthError('Invalid return origin.', 400, 'INVALID_RETURN_ORIGIN')
  }
  if (!allowedOrigins.has(parsed.origin)) {
    throw new GoogleOAuthError('Return origin is not allowed.', 403, 'FORBIDDEN')
  }
  return parsed.origin
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs = OAUTH_TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal })
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new GoogleOAuthError('Google OAuth request timed out.', 504, 'UPSTREAM_TIMEOUT')
    }
    throw new GoogleOAuthError('Could not reach Google OAuth service.', 502, 'UPSTREAM_ERROR')
  } finally {
    clearTimeout(timer)
  }
}

export function hasMeetReadonlyScope(scopeString = '') {
  const granted = new Set(String(scopeString || '').split(/\s+/).filter(Boolean))
  return granted.has(MEET_READONLY_SCOPE)
}

export async function createSignedOAuthState({
  uid,
  returnOrigin,
  stateSecret,
  kv,
  nowSeconds = () => Math.floor(Date.now() / 1000),
}) {
  const nonceBytes = crypto.getRandomValues(new Uint8Array(18))
  const nonce = toBase64Url(nonceBytes)
  const iat = nowSeconds()
  const exp = iat + STATE_TTL_SECONDS
  const payload = { uid, nonce, returnOrigin, iat, exp }
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)))
  const key = await getHmacKey(stateSecret, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64))
  const state = `${payloadB64}.${toBase64Url(sig)}`

  await kv.put(`oauth_state:${nonce}`, JSON.stringify({ uid, returnOrigin, exp }), {
    expirationTtl: STATE_TTL_SECONDS,
  })

  return state
}

export async function verifyAndConsumeOAuthState({
  state,
  stateSecret,
  kv,
  nowSeconds = () => Math.floor(Date.now() / 1000),
}) {
  const parts = String(state || '').split('.')
  if (parts.length !== 2) {
    throw new GoogleOAuthError('Invalid OAuth state parameter.', 400, 'INVALID_OAUTH_STATE')
  }
  const [payloadB64, sigB64] = parts
  const key = await getHmacKey(stateSecret, ['verify'])
  const sigBytes = fromBase64Url(sigB64)
  const valid = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(payloadB64))
  if (!valid) {
    throw new GoogleOAuthError('OAuth state signature verification failed.', 400, 'INVALID_OAUTH_STATE')
  }

  let payload
  try {
    payload = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64)))
  } catch {
    throw new GoogleOAuthError('Malformed OAuth state payload.', 400, 'INVALID_OAUTH_STATE')
  }

  if (!payload?.uid || !payload?.nonce || !payload?.returnOrigin || typeof payload.exp !== 'number') {
    throw new GoogleOAuthError('Incomplete OAuth state payload.', 400, 'INVALID_OAUTH_STATE')
  }
  if (payload.exp <= nowSeconds()) {
    throw new GoogleOAuthError('OAuth state has expired. Please try connecting again.', 400, 'EXPIRED_OAUTH_STATE')
  }

  const kvKey = `oauth_state:${payload.nonce}`
  const storedRaw = await kv.get(kvKey)
  if (!storedRaw) {
    throw new GoogleOAuthError('OAuth state was already used or expired.', 400, 'INVALID_OAUTH_STATE')
  }
  await kv.delete(kvKey)

  let stored
  try {
    stored = JSON.parse(storedRaw)
  } catch {
    throw new GoogleOAuthError('Stored OAuth state is invalid.', 400, 'INVALID_OAUTH_STATE')
  }

  if (stored.uid !== payload.uid || stored.returnOrigin !== payload.returnOrigin) {
    throw new GoogleOAuthError('OAuth state mismatch.', 400, 'INVALID_OAUTH_STATE')
  }

  return payload
}

export function buildGoogleAuthUrl({ clientId, redirectUri, state }) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: OAUTH_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  })
  return `${GOOGLE_AUTH_BASE}?${params.toString()}`
}

export async function exchangeCodeForTokens({
  code,
  clientId,
  clientSecret,
  redirectUri,
  fetchImpl = fetch,
}) {
  if (!code || typeof code !== 'string') {
    throw new GoogleOAuthError('Missing authorization code.', 400, 'INVALID_OAUTH_CODE')
  }
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  })

  const response = await fetchWithTimeout(fetchImpl, GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: body.toString(),
  })

  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.access_token) {
    const errCode = data?.error === 'invalid_grant' ? 'INVALID_OAUTH_CODE' : 'OAUTH_EXCHANGE_FAILED'
    throw new GoogleOAuthError(
      data?.error_description || 'Google authorization code exchange failed.',
      400,
      errCode
    )
  }

  if (!hasMeetReadonlyScope(data.scope)) {
    throw new GoogleOAuthError(
      'Google Meet transcript permission was not granted. Please allow Meet access when connecting.',
      403,
      'MISSING_MEET_SCOPE'
    )
  }

  let googleEmail = null
  try {
    const userInfoRes = await fetchWithTimeout(fetchImpl, GOOGLE_USERINFO_URL, {
      method: 'GET',
      headers: { Authorization: `Bearer ${data.access_token}`, Accept: 'application/json' },
    })
    if (userInfoRes.ok) {
      const info = await userInfoRes.json().catch(() => null)
      if (typeof info?.email === 'string') googleEmail = info.email
    }
  } catch {
    // Non-fatal: email is display-only metadata
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || null,
    expiresIn: Number(data.expires_in) || 3600,
    scope: data.scope || '',
    googleEmail,
  }
}

export async function saveUserOAuthConnection({
  uid,
  tokens,
  kv,
  encryptionSecret,
  nowSeconds = () => Math.floor(Date.now() / 1000),
}) {
  const existing = await readUserOAuthConnection({ uid, kv, encryptionSecret }).catch(() => null)
  const refreshToken = tokens.refreshToken || existing?.refreshToken || null
  if (!refreshToken) {
    throw new GoogleOAuthError(
      'Google did not return a refresh token. Please disconnect and reconnect with consent.',
      400,
      'MISSING_REFRESH_TOKEN'
    )
  }

  const record = {
    refreshToken,
    accessToken: tokens.accessToken,
    expiresAt: nowSeconds() + (Number(tokens.expiresIn) || 3600),
    scope: tokens.scope || existing?.scope || '',
    googleEmail: tokens.googleEmail || existing?.googleEmail || null,
    connectedAt: existing?.connectedAt || new Date(nowSeconds() * 1000).toISOString(),
    updatedAt: new Date(nowSeconds() * 1000).toISOString(),
  }

  const encrypted = await encryptTokenPayload(record, encryptionSecret)
  await kv.put(`oauth_conn:${uid}`, encrypted)
  return record
}

export async function readUserOAuthConnection({ uid, kv, encryptionSecret }) {
  const encrypted = await kv.get(`oauth_conn:${uid}`)
  if (!encrypted) return null
  return decryptTokenPayload(encrypted, encryptionSecret)
}

export async function getValidGoogleAccessToken({
  uid,
  kv,
  encryptionSecret,
  clientId,
  clientSecret,
  fetchImpl = fetch,
  nowSeconds = () => Math.floor(Date.now() / 1000),
}) {
  const conn = await readUserOAuthConnection({ uid, kv, encryptionSecret })
  if (!conn) {
    throw new GoogleOAuthError('Google account is not connected.', 401, 'GOOGLE_NOT_CONNECTED')
  }
  if (!hasMeetReadonlyScope(conn.scope)) {
    throw new GoogleOAuthError(
      'Google Meet permission is missing. Please reconnect your Google account.',
      403,
      'MISSING_MEET_SCOPE'
    )
  }

  const current = nowSeconds()
  if (conn.accessToken && typeof conn.expiresAt === 'number' && conn.expiresAt - TOKEN_REFRESH_SKEW_SECONDS > current) {
    return { accessToken: conn.accessToken, googleEmail: conn.googleEmail }
  }

  if (!conn.refreshToken) {
    await kv.delete(`oauth_conn:${uid}`)
    throw new GoogleOAuthError('Google session expired. Please reconnect your Google account.', 401, 'GOOGLE_AUTH_REVOKED')
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: conn.refreshToken,
    grant_type: 'refresh_token',
  })

  const response = await fetchWithTimeout(fetchImpl, GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: body.toString(),
  })

  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.access_token) {
    if (response.status === 400 || response.status === 401 || data?.error === 'invalid_grant') {
      await kv.delete(`oauth_conn:${uid}`)
      throw new GoogleOAuthError(
        'Google Meet access was revoked or expired. Please reconnect your Google account.',
        401,
        'GOOGLE_AUTH_REVOKED'
      )
    }
    throw new GoogleOAuthError('Could not refresh Google access token.', 502, 'UPSTREAM_ERROR')
  }

  const updated = {
    ...conn,
    accessToken: data.access_token,
    refreshToken: data.refresh_token || conn.refreshToken,
    expiresAt: current + (Number(data.expires_in) || 3600),
    scope: data.scope || conn.scope,
    updatedAt: new Date(current * 1000).toISOString(),
  }
  const encrypted = await encryptTokenPayload(updated, encryptionSecret)
  await kv.put(`oauth_conn:${uid}`, encrypted)

  return { accessToken: updated.accessToken, googleEmail: updated.googleEmail }
}

export async function disconnectUserOAuth({ uid, kv, encryptionSecret, fetchImpl = fetch }) {
  const conn = await readUserOAuthConnection({ uid, kv, encryptionSecret }).catch(() => null)
  await kv.delete(`oauth_conn:${uid}`)

  const tokenToRevoke = conn?.refreshToken || conn?.accessToken
  if (tokenToRevoke) {
    try {
      await fetchWithTimeout(fetchImpl, GOOGLE_REVOKE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: tokenToRevoke }).toString(),
      })
    } catch {
      // Best-effort revocation; local connection is already deleted.
    }
  }
  return { disconnected: true }
}
