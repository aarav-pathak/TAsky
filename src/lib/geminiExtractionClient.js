const DEFAULT_TIMEOUT_MS = 30_000
const EXTRACTION_ROUTE = '/api/extract-meeting-outcomes'

export class ExtractionClientError extends Error {
  constructor(message, { code = 'EXTRACTION_ERROR', status = 0, retryable = true } = {}) {
    super(message)
    this.name = 'ExtractionClientError'
    this.code = code
    this.status = status
    this.retryable = retryable
  }
}

export function getExtractionWorkerUrl(env = import.meta.env) {
  const primary = typeof env?.VITE_EVOLVM_AI_URL === 'string' ? env.VITE_EVOLVM_AI_URL.trim() : ''
  const legacy = typeof env?.VITE_EXTRACTION_WORKER_URL === 'string'
    ? env.VITE_EXTRACTION_WORKER_URL.trim()
    : ''
  const raw = primary || legacy
  if (!raw) return ''
  const trimmed = raw.replace(/\/+$/, '')
  if (trimmed.endsWith(EXTRACTION_ROUTE)) return trimmed
  return `${trimmed}${EXTRACTION_ROUTE}`
}

function mapHttpError(status, serverCode, serverMessage) {
  if (status === 401 || serverCode === 'UNAUTHORIZED') {
    return new ExtractionClientError(
      'Your session expired or could not be verified. Sign in again and retry.',
      { code: 'AUTH_ERROR', status, retryable: false }
    )
  }
  if (status === 403 || serverCode === 'FORBIDDEN') {
    return new ExtractionClientError(
      serverMessage || 'You do not have permission to extract outcomes for this meeting.',
      { code: 'PERMISSION_DENIED', status, retryable: false }
    )
  }
  if (status === 413 || serverCode === 'PAYLOAD_TOO_LARGE') {
    return new ExtractionClientError(
      serverMessage || 'Meeting notes exceed the maximum allowed size.',
      { code: 'PAYLOAD_TOO_LARGE', status, retryable: false }
    )
  }
  if (serverCode === 'FREE_TIER_UNAVAILABLE') {
    return new ExtractionClientError(
      serverMessage || 'Gemini free-tier quota is unavailable for this project. Use local deterministic extraction instead.',
      { code: 'FREE_TIER_UNAVAILABLE', status, retryable: false }
    )
  }
  if (serverCode === 'MODEL_UNAVAILABLE') {
    return new ExtractionClientError(
      serverMessage || 'Configured Gemini model is unavailable for this API project. Use local deterministic extraction instead.',
      { code: 'MODEL_UNAVAILABLE', status, retryable: false }
    )
  }
  if (serverCode === 'INVALID_API_KEY') {
    return new ExtractionClientError(
      serverMessage || 'Gemini API key is invalid or revoked. Update the Worker secret or use local deterministic extraction.',
      { code: 'INVALID_API_KEY', status, retryable: false }
    )
  }
  if (serverCode === 'QUOTA_EXCEEDED') {
    return new ExtractionClientError(
      serverMessage || 'Gemini API quota exhausted for this project. Use local deterministic extraction instead.',
      { code: 'QUOTA_EXCEEDED', status, retryable: false }
    )
  }
  if (status === 429 || serverCode === 'RATE_LIMITED') {
    return new ExtractionClientError(
      serverMessage || 'AI extraction rate limit reached. Wait a moment and retry, or use local deterministic extraction.',
      { code: serverCode || 'RATE_LIMITED', status, retryable: true }
    )
  }
  if (serverCode === 'INVALID_AI_RESPONSE' || serverCode === 'INVALID_EXTRACTION_SCHEMA') {
    return new ExtractionClientError(
      serverMessage || 'AI extraction returned an invalid response. Retry or use local fallback.',
      { code: serverCode, status, retryable: true }
    )
  }
  if (status === 504 || serverCode === 'UPSTREAM_TIMEOUT') {
    return new ExtractionClientError(
      'AI extraction timed out. Retry or use local fallback.',
      { code: 'TIMEOUT', status, retryable: true }
    )
  }
  return new ExtractionClientError(
    serverMessage || 'AI extraction failed. Retry or use local fallback.',
    { code: serverCode || 'UPSTREAM_ERROR', status, retryable: true }
  )
}

function combineSignals(externalSignal, timeoutSignal) {
  if (!externalSignal) return timeoutSignal
  if (typeof AbortSignal?.any === 'function') {
    return AbortSignal.any([externalSignal, timeoutSignal])
  }
  const controller = new AbortController()
  const onAbort = () => controller.abort()
  if (externalSignal.aborted || timeoutSignal.aborted) {
    controller.abort()
    return controller.signal
  }
  externalSignal.addEventListener('abort', onAbort, { once: true })
  timeoutSignal.addEventListener('abort', onAbort, { once: true })
  return controller.signal
}

export function createGeminiExtractionAdapter({
  endpointUrl,
  getIdToken,
  meetingId,
  projectId = null,
  timezone = null,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  return {
    provider: 'gemini',
    modelVersion: 'gemini-3.5-flash-lite',
    promptVersion: 'gemini-1.1.0',
    async extract(sourceText, options = {}) {
      if (!endpointUrl) {
        throw new ExtractionClientError(
          'AI extraction endpoint is not configured.',
          { code: 'CONFIG_ERROR', retryable: false }
        )
      }
      if (!meetingId) {
        throw new ExtractionClientError(
          'Meeting ID is required for AI extraction.',
          { code: 'BAD_REQUEST', retryable: false }
        )
      }
      if (typeof getIdToken !== 'function') {
        throw new ExtractionClientError(
          'Sign in again to run AI extraction.',
          { code: 'AUTH_ERROR', retryable: false }
        )
      }

      let idToken
      try {
        idToken = await getIdToken()
      } catch {
        throw new ExtractionClientError(
          'Could not verify your authentication session. Sign in again and retry.',
          { code: 'AUTH_ERROR', retryable: false }
        )
      }
      if (!idToken) {
        throw new ExtractionClientError(
          'Sign in again to run AI extraction.',
          { code: 'AUTH_ERROR', retryable: false }
        )
      }

      const resolvedTimezone =
        timezone ||
        options.timezone ||
        (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC') ||
        'UTC'

      const timeoutController = new AbortController()
      const timer = setTimeout(() => timeoutController.abort(), timeoutMs)
      const signal = combineSignals(options.signal, timeoutController.signal)

      let response
      try {
        response = await fetchImpl(endpointUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            meetingId,
            sourceText,
            timezone: resolvedTimezone,
            ...(projectId ? { projectId } : {}),
            ...(options.meetingDate ? { meetingDate: options.meetingDate } : {}),
          }),
          signal,
        })
      } catch (err) {
        if (options.signal?.aborted) {
          const abortErr = new Error('Extraction request was cancelled.')
          abortErr.name = 'AbortError'
          throw abortErr
        }
        if (err?.name === 'AbortError' || timeoutController.signal.aborted) {
          throw new ExtractionClientError(
            'AI extraction timed out. Retry or use local fallback.',
            { code: 'TIMEOUT', status: 504, retryable: true }
          )
        }
        throw new ExtractionClientError(
          'Network error reaching AI extraction service. Check your connection and retry, or use local fallback.',
          { code: 'NETWORK_ERROR', status: 0, retryable: true }
        )
      } finally {
        clearTimeout(timer)
      }

      const data = await response.json().catch(() => null)

      if (!response.ok) {
        const serverCode = data?.error?.code
        const serverMessage = typeof data?.error?.message === 'string' ? data.error.message : ''
        throw mapHttpError(response.status, serverCode, serverMessage)
      }

      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new ExtractionClientError(
          'AI extraction returned an invalid response. Retry or use local fallback.',
          { code: 'INVALID_AI_RESPONSE', status: 502, retryable: true }
        )
      }

      return data
    },
  }
}
