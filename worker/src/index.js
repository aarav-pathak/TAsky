import { AuthError, createJwksKeyProvider, extractBearerToken, verifyFirebaseIdToken } from './auth.js'
import { AuthorizationError, authorizeMeetingAccess } from './firestore.js'
import { callGeminiExtraction, DEFAULT_GEMINI_MODEL, GeminiUpstreamError } from './gemini.js'
import { createSlidingWindowRateLimiter } from './rateLimit.js'
import {
  ExtractionResponseError,
  MAX_REQUEST_BYTES,
  RequestValidationError,
  validateAndGroundExtraction,
  validateExtractionRequest,
} from './validation.js'

const EXTRACTION_PATH = '/api/extract-meeting-outcomes'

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

function buildAllowedOrigins(env = {}) {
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

function corsHeadersForOrigin(origin, allowedOrigins) {
  const headers = {
    Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  }
  if (origin && allowedOrigins.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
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
} = {}) {
  const defaultSigningKeyProvider = createJwksKeyProvider({ fetchImpl })

  return async function handleRequest(request, env = {}) {
    const url = new URL(request.url)
    const allowedOrigins = buildAllowedOrigins(env)
    const origin = request.headers.get('origin')
    const baseHeaders = corsHeadersForOrigin(origin, allowedOrigins)
    const isOriginAllowed = !origin || allowedOrigins.has(origin)

    if (url.pathname !== EXTRACTION_PATH) {
      return errorResponse('NOT_FOUND', 'Endpoint not found.', 404, baseHeaders)
    }

    if (request.method === 'OPTIONS') {
      if (!isOriginAllowed) {
        return errorResponse('FORBIDDEN', 'Origin not allowed.', 403, baseHeaders)
      }
      return new Response(null, { status: 204, headers: baseHeaders })
    }

    if (request.method !== 'POST') {
      return errorResponse('METHOD_NOT_ALLOWED', 'Only POST requests are supported.', 405, {
        ...baseHeaders,
        Allow: 'POST, OPTIONS',
      })
    }

    if (!isOriginAllowed) {
      return errorResponse('FORBIDDEN', 'Origin not allowed.', 403, baseHeaders)
    }

    const clientIp = request.headers.get('cf-connecting-ip') || 'unknown'
    const ipLimitCheck = rateLimiter.check({ ip: clientIp })
    if (!ipLimitCheck.allowed) {
      return errorResponse('RATE_LIMITED', 'Too many extraction requests. Please try again shortly.', 429, {
        ...baseHeaders,
        'Retry-After': String(ipLimitCheck.retryAfterSeconds),
      })
    }

    if (!env.GEMINI_API_KEY || !env.FIREBASE_PROJECT_ID) {
      return errorResponse('SERVER_CONFIG_ERROR', 'Extraction service is not configured.', 500, baseHeaders)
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
