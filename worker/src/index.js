import { AuthError, createJwksKeyProvider, extractBearerToken, verifyFirebaseIdToken } from './auth.js'
import { AuthorizationError, authorizeMeetingAccess } from './firestore.js'
import { callGeminiExtraction, DEFAULT_GEMINI_MODEL, GeminiUpstreamError } from './gemini.js'
import { fetchFullTranscript, GoogleMeetError, listCompletedConferences } from './googleMeet.js'
import {
  buildGoogleAuthUrl,
  createSignedOAuthState,
  disconnectUserOAuth,
  exchangeCodeForTokens,
  getOAuthKv,
  getValidGoogleAccessToken,
  GoogleOAuthError,
  hasMeetReadonlyScope,
  readUserOAuthConnection,
  resolveRedirectUri,
  saveUserOAuthConnection,
  validateReturnOrigin,
  verifyAndConsumeOAuthState,
} from './googleOAuth.js'
import { createSlidingWindowRateLimiter } from './rateLimit.js'
import {
  ExtractionResponseError,
  MAX_REQUEST_BYTES,
  RequestValidationError,
  validateAndGroundExtraction,
  validateExtractionRequest,
} from './validation.js'

const EXTRACTION_PATH = '/api/extract-meeting-outcomes'
const MEET_CONNECTION_PATH = '/api/google-meet/connection'
const MEET_OAUTH_START_PATH = '/api/google-meet/oauth/start'
const MEET_OAUTH_CALLBACK_PATH = '/api/google-meet/oauth/callback'
const MEET_DISCONNECT_PATH = '/api/google-meet/disconnect'
const MEET_CONFERENCES_PATH = '/api/google-meet/conferences'
const MEET_TRANSCRIPT_PATH = '/api/google-meet/transcript'

const PROD_ORIGINS = [
  'https://evolvm.tech',
  'https://www.evolvm.tech',
  'https://taskmanager-1f579.web.app',
  'https://taskmanager-1f579.firebaseapp.com',
  'https://localhost',
  'capacitor://localhost',
]

const DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]

export function buildAllowedOrigins(env = {}) {
  const allowed = new Set(PROD_ORIGINS)
  if (env.ALLOW_DEV_ORIGINS === 'true') {
    for (const origin of DEV_ORIGINS) allowed.add(origin)
  }
  if (typeof env.ALLOWED_ORIGINS === 'string' && env.ALLOWED_ORIGINS.trim()) {
    for (const raw of env.ALLOWED_ORIGINS.split(',')) {
      const origin = raw.trim()
      if (origin && origin !== '*') allowed.add(origin)
    }
  }
  return allowed
}

function corsHeadersForOrigin(origin, allowedOrigins, allowedMethods = 'POST, OPTIONS') {
  const headers = {
    Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  }
  if (origin && allowedOrigins.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Methods'] = allowedMethods
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type'
    headers['Access-Control-Max-Age'] = '86400'
  }
  return headers
}

function jsonResponse(body, status, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  })
}

function errorResponse(code, message, status, extraHeaders = {}) {
  return jsonResponse({ error: { code, message } }, status, extraHeaders)
}

async function readBoundedJsonBody(request) {
  const contentLength = request.headers.get('content-length')
  if (contentLength !== null) {
    const declared = Number(contentLength)
    if (Number.isFinite(declared) && declared > MAX_REQUEST_BYTES) {
      throw new RequestValidationError('Request payload exceeds maximum allowed size.', 413, 'PAYLOAD_TOO_LARGE')
    }
  }

  let rawText
  try {
    rawText = await request.text()
  } catch {
    throw new RequestValidationError('Could not read request body.')
  }

  const byteSize = new TextEncoder().encode(rawText).byteLength
  if (byteSize > MAX_REQUEST_BYTES) {
    throw new RequestValidationError('Request payload exceeds maximum allowed size.', 413, 'PAYLOAD_TOO_LARGE')
  }

  try {
    return JSON.parse(rawText)
  } catch {
    throw new RequestValidationError('Request body must be valid JSON.')
  }
}

export function createWorkerHandler({
  fetchImpl = fetch,
  getSigningKey = null,
  rateLimiter = createSlidingWindowRateLimiter(),
  nowSeconds = () => Math.floor(Date.now() / 1000),
  kv = null,
} = {}) {
  const defaultSigningKeyProvider = createJwksKeyProvider({ fetchImpl })

  function requireGoogleMeetConfig(env) {
    const resolvedKv = kv || getOAuthKv(env)
    const encryptionSecret = env.OAUTH_TOKEN_ENCRYPTION_KEY || ''
    const stateSecret = env.OAUTH_STATE_SECRET || encryptionSecret
    const missing = []
    if (!env.FIREBASE_PROJECT_ID) missing.push('FIREBASE_PROJECT_ID')
    if (!env.GOOGLE_OAUTH_CLIENT_ID) missing.push('GOOGLE_OAUTH_CLIENT_ID')
    if (!env.GOOGLE_OAUTH_CLIENT_SECRET) missing.push('GOOGLE_OAUTH_CLIENT_SECRET')
    if (!encryptionSecret) missing.push('OAUTH_TOKEN_ENCRYPTION_KEY')
    if (!resolvedKv) missing.push('GOOGLE_OAUTH_KV')
    if (missing.length > 0) {
      throw new GoogleOAuthError(
        `Google Meet integration is not configured on the server. Missing: ${missing.join(', ')}.`,
        500,
        'SERVER_CONFIG_ERROR'
      )
    }
    return {
      kv: resolvedKv,
      encryptionSecret,
      stateSecret,
      clientId: env.GOOGLE_OAUTH_CLIENT_ID,
      clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET,
    }
  }

  async function authenticateFirebaseUser(request, env) {
    const idToken = extractBearerToken(request.headers.get('authorization'))
    const verifiedUser = await verifyFirebaseIdToken(idToken, {
      firebaseProjectId: env.FIREBASE_PROJECT_ID,
      getSigningKey: getSigningKey || defaultSigningKeyProvider,
      nowSeconds,
      allowEmulatorTokens: env.ALLOW_FIREBASE_EMULATOR === 'true' && env.ENVIRONMENT !== 'production',
    })
    return { idToken, verifiedUser }
  }

  return async function handleRequest(request, env = {}) {
    const url = new URL(request.url)
    const allowedOrigins = buildAllowedOrigins(env)
    const origin = request.headers.get('origin')
    const allowedMethods = url.pathname === EXTRACTION_PATH ? 'POST, OPTIONS' : 'GET, POST, OPTIONS'
    const baseHeaders = corsHeadersForOrigin(origin, allowedOrigins, allowedMethods)
    const isOriginAllowed = !origin || allowedOrigins.has(origin)

    const knownPaths = new Set([
      EXTRACTION_PATH,
      MEET_CONNECTION_PATH,
      MEET_OAUTH_START_PATH,
      MEET_OAUTH_CALLBACK_PATH,
      MEET_DISCONNECT_PATH,
      MEET_CONFERENCES_PATH,
      MEET_TRANSCRIPT_PATH,
    ])

    if (!knownPaths.has(url.pathname)) {
      return errorResponse('NOT_FOUND', 'Endpoint not found.', 404, baseHeaders)
    }

    if (request.method === 'OPTIONS') {
      if (!isOriginAllowed) {
        return errorResponse('FORBIDDEN', 'Origin not allowed.', 403, baseHeaders)
      }
      return new Response(null, { status: 204, headers: baseHeaders })
    }

    if (!isOriginAllowed) {
      return errorResponse('FORBIDDEN', 'Origin not allowed.', 403, baseHeaders)
    }

    const clientIp = request.headers.get('cf-connecting-ip') || 'unknown'
    const ipLimitCheck = rateLimiter.check({ ip: clientIp })
    if (!ipLimitCheck.allowed) {
      return errorResponse('RATE_LIMITED', 'Too many requests. Please try again shortly.', 429, {
        ...baseHeaders,
        'Retry-After': String(ipLimitCheck.retryAfterSeconds),
      })
    }

    // Handle Google Meet OAuth callback (browser GET redirect from Google)
    if (url.pathname === MEET_OAUTH_CALLBACK_PATH) {
      if (request.method !== 'GET') {
        return errorResponse('METHOD_NOT_ALLOWED', 'Only GET requests are supported.', 405, {
          ...baseHeaders,
          Allow: 'GET, OPTIONS',
        })
      }
      let verifiedState = null
      try {
        const cfg = requireGoogleMeetConfig(env)
        const stateParam = url.searchParams.get('state') || ''
        verifiedState = await verifyAndConsumeOAuthState({
          state: stateParam,
          stateSecret: cfg.stateSecret,
          kv: cfg.kv,
          nowSeconds,
        })
        if (!allowedOrigins.has(verifiedState.returnOrigin)) {
          return errorResponse('FORBIDDEN', 'Return origin is not allowed.', 403, baseHeaders)
        }
        const oauthError = url.searchParams.get('error')
        if (oauthError) {
          const reason = oauthError === 'access_denied' ? 'access_denied' : 'oauth_error'
          return Response.redirect(
            `${verifiedState.returnOrigin}/meetings/import?meet_import=error&reason=${encodeURIComponent(reason)}`,
            302
          )
        }
        const code = url.searchParams.get('code') || ''
        const redirectUri = resolveRedirectUri(url, env)
        const tokens = await exchangeCodeForTokens({
          code,
          clientId: cfg.clientId,
          clientSecret: cfg.clientSecret,
          redirectUri,
          fetchImpl,
        })
        await saveUserOAuthConnection({
          uid: verifiedState.uid,
          tokens,
          kv: cfg.kv,
          encryptionSecret: cfg.encryptionSecret,
          nowSeconds,
        })
        return Response.redirect(`${verifiedState.returnOrigin}/meetings/import?meet_import=connected`, 302)
      } catch (err) {
        if (verifiedState?.returnOrigin && allowedOrigins.has(verifiedState.returnOrigin)) {
          const reason = err instanceof GoogleOAuthError ? err.code : 'oauth_failed'
          return Response.redirect(
            `${verifiedState.returnOrigin}/meetings/import?meet_import=error&reason=${encodeURIComponent(reason)}`,
            302
          )
        }
        if (err instanceof GoogleOAuthError) {
          return errorResponse(err.code, err.message, err.status, baseHeaders)
        }
        return errorResponse('INTERNAL_ERROR', 'OAuth callback failed.', 500, baseHeaders)
      }
    }

    // Handle Google Meet authenticated API endpoints
    if (url.pathname !== EXTRACTION_PATH) {
      try {
        const cfg = requireGoogleMeetConfig(env)
        const { verifiedUser } = await authenticateFirebaseUser(request, env)
        const userLimitCheck = rateLimiter.check({ uid: verifiedUser.uid })
        if (!userLimitCheck.allowed) {
          return errorResponse('RATE_LIMITED', 'Too many requests. Please try again shortly.', 429, {
            ...baseHeaders,
            'Retry-After': String(userLimitCheck.retryAfterSeconds),
          })
        }

        if (url.pathname === MEET_CONNECTION_PATH) {
          if (request.method !== 'GET') {
            return errorResponse('METHOD_NOT_ALLOWED', 'Only GET requests are supported.', 405, {
              ...baseHeaders,
              Allow: 'GET, OPTIONS',
            })
          }
          const conn = await readUserOAuthConnection({
            uid: verifiedUser.uid,
            kv: cfg.kv,
            encryptionSecret: cfg.encryptionSecret,
          }).catch(() => null)
          if (!conn) {
            return jsonResponse({ connected: false, status: 'disconnected' }, 200, baseHeaders)
          }
          const hasScope = hasMeetReadonlyScope(conn.scope)
          return jsonResponse(
            {
              connected: hasScope,
              status: hasScope ? 'connected' : 'missing_scope',
              googleEmail: conn.googleEmail || null,
              connectedAt: conn.connectedAt || null,
            },
            200,
            baseHeaders
          )
        }

        if (url.pathname === MEET_OAUTH_START_PATH) {
          if (request.method !== 'POST') {
            return errorResponse('METHOD_NOT_ALLOWED', 'Only POST requests are supported.', 405, {
              ...baseHeaders,
              Allow: 'POST, OPTIONS',
            })
          }
          const body = await readBoundedJsonBody(request)
          const returnOrigin = validateReturnOrigin(body?.returnOrigin || origin, allowedOrigins)
          const state = await createSignedOAuthState({
            uid: verifiedUser.uid,
            returnOrigin,
            stateSecret: cfg.stateSecret,
            kv: cfg.kv,
            nowSeconds,
          })
          const redirectUri = resolveRedirectUri(url, env)
          const authUrl = buildGoogleAuthUrl({
            clientId: cfg.clientId,
            redirectUri,
            state,
          })
          return jsonResponse({ authUrl, redirectUri }, 200, baseHeaders)
        }

        if (url.pathname === MEET_DISCONNECT_PATH) {
          if (request.method !== 'POST') {
            return errorResponse('METHOD_NOT_ALLOWED', 'Only POST requests are supported.', 405, {
              ...baseHeaders,
              Allow: 'POST, OPTIONS',
            })
          }
          const result = await disconnectUserOAuth({
            uid: verifiedUser.uid,
            kv: cfg.kv,
            encryptionSecret: cfg.encryptionSecret,
            fetchImpl,
          })
          return jsonResponse(result, 200, baseHeaders)
        }

        if (url.pathname === MEET_CONFERENCES_PATH) {
          if (request.method !== 'GET') {
            return errorResponse('METHOD_NOT_ALLOWED', 'Only GET requests are supported.', 405, {
              ...baseHeaders,
              Allow: 'GET, OPTIONS',
            })
          }
          const { accessToken } = await getValidGoogleAccessToken({
            uid: verifiedUser.uid,
            kv: cfg.kv,
            encryptionSecret: cfg.encryptionSecret,
            clientId: cfg.clientId,
            clientSecret: cfg.clientSecret,
            fetchImpl,
            nowSeconds,
          })
          const pageToken = url.searchParams.get('pageToken') || ''
          const pageSize = url.searchParams.get('pageSize') || '15'
          const data = await listCompletedConferences({
            fetchImpl,
            accessToken,
            pageToken,
            pageSize,
          })
          return jsonResponse(data, 200, baseHeaders)
        }

        if (url.pathname === MEET_TRANSCRIPT_PATH) {
          if (request.method !== 'GET') {
            return errorResponse('METHOD_NOT_ALLOWED', 'Only GET requests are supported.', 405, {
              ...baseHeaders,
              Allow: 'GET, OPTIONS',
            })
          }
          const transcriptName = url.searchParams.get('transcriptName') || ''
          const { accessToken } = await getValidGoogleAccessToken({
            uid: verifiedUser.uid,
            kv: cfg.kv,
            encryptionSecret: cfg.encryptionSecret,
            clientId: cfg.clientId,
            clientSecret: cfg.clientSecret,
            fetchImpl,
            nowSeconds,
          })
          const data = await fetchFullTranscript({
            fetchImpl,
            accessToken,
            transcriptName,
          })
          return jsonResponse(data, 200, baseHeaders)
        }
      } catch (err) {
        if (
          err instanceof AuthError ||
          err instanceof RequestValidationError ||
          err instanceof GoogleOAuthError ||
          err instanceof GoogleMeetError
        ) {
          return errorResponse(err.code, err.message, err.status, baseHeaders)
        }
        return errorResponse('INTERNAL_ERROR', 'Unexpected Google Meet service error.', 500, baseHeaders)
      }
    }

    if (request.method !== 'POST') {
      return errorResponse('METHOD_NOT_ALLOWED', 'Only POST requests are supported.', 405, {
        ...baseHeaders,
        Allow: 'POST, OPTIONS',
      })
    }

    if (!env.GEMINI_API_KEY || !env.FIREBASE_PROJECT_ID) {
      const missing = []
      if (!env.GEMINI_API_KEY) missing.push('GEMINI_API_KEY')
      if (!env.FIREBASE_PROJECT_ID) missing.push('FIREBASE_PROJECT_ID')
      return errorResponse(
        'SERVER_CONFIG_ERROR',
        `Extraction service is not configured. Missing: ${missing.join(', ')}.`,
        500,
        baseHeaders
      )
    }

    const contentType = request.headers.get('content-type') || ''
    if (!/^application\/json\b/i.test(contentType)) {
      return errorResponse('UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json.', 415, baseHeaders)
    }

    try {
      const idToken = extractBearerToken(request.headers.get('authorization'))
      const verifiedUser = await verifyFirebaseIdToken(idToken, {
        firebaseProjectId: env.FIREBASE_PROJECT_ID,
        getSigningKey: getSigningKey || defaultSigningKeyProvider,
        nowSeconds,
        allowEmulatorTokens: env.ALLOW_FIREBASE_EMULATOR === 'true' && env.ENVIRONMENT !== 'production',
      })

      const userLimitCheck = rateLimiter.check({ uid: verifiedUser.uid })
      if (!userLimitCheck.allowed) {
        return errorResponse('RATE_LIMITED', 'Too many extraction requests. Please try again shortly.', 429, {
          ...baseHeaders,
          'Retry-After': String(userLimitCheck.retryAfterSeconds),
        })
      }

      const body = await readBoundedJsonBody(request)
      const parsedRequest = validateExtractionRequest(body)

      const { meeting, members } = await authorizeMeetingAccess({
        fetchImpl,
        env,
        firebaseProjectId: env.FIREBASE_PROJECT_ID,
        meetingId: parsedRequest.meetingId,
        claimedProjectId: parsedRequest.projectId,
        uid: verifiedUser.uid,
        idToken,
      })

      const effectiveMeetingDate = meeting.dateTime || parsedRequest.meetingDate || null
      const geminiResult = await callGeminiExtraction({
        fetchImpl,
        apiKey: env.GEMINI_API_KEY,
        model: env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
        sourceText: parsedRequest.sourceText,
        members,
        meetingDate: effectiveMeetingDate,
        timezone: parsedRequest.timezone,
      })

      const validated = validateAndGroundExtraction(geminiResult.parsed, {
        sourceText: parsedRequest.sourceText,
        members,
        timezone: parsedRequest.timezone,
        meetingDate: effectiveMeetingDate,
      })

      return jsonResponse(
        {
          modelProvider: 'gemini',
          modelVersion: geminiResult.modelVersion,
          promptVersion: geminiResult.promptVersion,
          ...validated,
        },
        200,
        baseHeaders
      )
    } catch (err) {
      if (
        err instanceof AuthError ||
        err instanceof AuthorizationError ||
        err instanceof RequestValidationError ||
        err instanceof GeminiUpstreamError ||
        err instanceof ExtractionResponseError
      ) {
        return errorResponse(err.code, err.message, err.status, baseHeaders)
      }
      return errorResponse('INTERNAL_ERROR', 'Unexpected extraction service error.', 500, baseHeaders)
    }
  }
}

const defaultHandler = createWorkerHandler()

export default {
  fetch: defaultHandler,
}
