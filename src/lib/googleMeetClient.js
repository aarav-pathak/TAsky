const EXTRACTION_ROUTE = '/api/extract-meeting-outcomes'
const DEFAULT_TIMEOUT_MS = 20_000

export class GoogleMeetClientError extends Error {
  constructor(message, { code = 'GOOGLE_MEET_ERROR', status = 0, retryable = false } = {}) {
    super(message)
    this.name = 'GoogleMeetClientError'
    this.code = code
    this.status = status
    this.retryable = retryable
  }
}

export function getWorkerBaseUrl(env = import.meta.env) {
  const primary = typeof env?.VITE_EVOLVM_AI_URL === 'string' ? env.VITE_EVOLVM_AI_URL.trim() : ''
  const legacy = typeof env?.VITE_EXTRACTION_WORKER_URL === 'string'
    ? env.VITE_EXTRACTION_WORKER_URL.trim()
    : ''
  const raw = primary || legacy
  if (!raw) return ''
  const trimmed = raw.replace(/\/+$/, '')
  if (trimmed.endsWith(EXTRACTION_ROUTE)) {
    return trimmed.slice(0, -EXTRACTION_ROUTE.length)
  }
  return trimmed
}

async function workerFetchJson({
  path,
  method = 'GET',
  body = null,
  getIdToken,
  baseUrl = getWorkerBaseUrl(),
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  if (!baseUrl) {
    throw new GoogleMeetClientError(
      'Worker URL is not configured (VITE_EVOLVM_AI_URL).',
      { code: 'NOT_CONFIGURED', status: 0, retryable: false }
    )
  }
  const idToken = await getIdToken()
  if (!idToken) {
    throw new GoogleMeetClientError(
      'Your Evolvm session could not be verified. Sign in again.',
      { code: 'UNAUTHORIZED', status: 401, retryable: false }
    )
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let response
  try {
    response = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
        ...(body !== null ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== null ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    })
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new GoogleMeetClientError('Request timed out. Please retry.', {
        code: 'UPSTREAM_TIMEOUT',
        status: 504,
        retryable: true,
      })
    }
    throw new GoogleMeetClientError('Could not reach the Evolvm Meet service.', {
      code: 'NETWORK_ERROR',
      status: 0,
      retryable: true,
    })
  } finally {
    clearTimeout(timer)
  }

  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const serverCode = data?.error?.code || 'UPSTREAM_ERROR'
    const serverMessage = data?.error?.message || `Request failed (${response.status}).`
    throw new GoogleMeetClientError(serverMessage, {
      code: serverCode,
      status: response.status,
      retryable: response.status >= 500 || response.status === 429,
    })
  }
  return data
}

export function getMeetConnectionStatus({ getIdToken, baseUrl, fetchImpl } = {}) {
  return workerFetchJson({
    path: '/api/google-meet/connection',
    method: 'GET',
    getIdToken,
    baseUrl,
    fetchImpl,
  })
}

export function startMeetOAuth({ getIdToken, returnOrigin = window.location.origin, baseUrl, fetchImpl } = {}) {
  return workerFetchJson({
    path: '/api/google-meet/oauth/start',
    method: 'POST',
    body: { returnOrigin },
    getIdToken,
    baseUrl,
    fetchImpl,
  })
}

export function disconnectMeetAccount({ getIdToken, baseUrl, fetchImpl } = {}) {
  return workerFetchJson({
    path: '/api/google-meet/disconnect',
    method: 'POST',
    body: {},
    getIdToken,
    baseUrl,
    fetchImpl,
  })
}

export function fetchMeetConferences({ getIdToken, pageToken = '', pageSize = 15, baseUrl, fetchImpl } = {}) {
  const params = new URLSearchParams({ pageSize: String(pageSize) })
  if (pageToken) params.set('pageToken', pageToken)
  return workerFetchJson({
    path: `/api/google-meet/conferences?${params.toString()}`,
    method: 'GET',
    getIdToken,
    baseUrl,
    fetchImpl,
  })
}

export function fetchMeetTranscript({ getIdToken, transcriptName, baseUrl, fetchImpl } = {}) {
  const params = new URLSearchParams({ transcriptName: String(transcriptName || '') })
  return workerFetchJson({
    path: `/api/google-meet/transcript?${params.toString()}`,
    method: 'GET',
    getIdToken,
    baseUrl,
    fetchImpl,
  })
}
