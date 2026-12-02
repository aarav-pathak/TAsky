export const MAX_REQUEST_BYTES = 524_288
export const MAX_TRANSCRIPT_CHARS = 200_000
export const MAX_OUTCOMES_PER_CATEGORY = 50

const CONFIDENCE_LEVELS = new Set(['high', 'medium', 'low'])
const CATEGORY_KEYS = ['decisions', 'proposedCommitments', 'openQuestions', 'followUps']

export class RequestValidationError extends Error {
  constructor(message, status = 400, code = 'BAD_REQUEST') {
    super(message)
    this.name = 'RequestValidationError'
    this.status = status
    this.code = code
  }
}

export class ExtractionResponseError extends Error {
  constructor(message, status = 502, code = 'INVALID_EXTRACTION_SCHEMA') {
    super(message)
    this.name = 'ExtractionResponseError'
    this.status = status
    this.code = code
  }
}

function normalizeWhitespace(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

function stripControlChars(input) {
  let out = ''
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i)
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)) {
      out += input[i]
    }
  }
  return out
}

const TEXT_ENCODER = new TextEncoder()

function utf8ByteLength(input) {
  return TEXT_ENCODER.encode(input).byteLength
}

function truncateUtf8Bytes(input, maxBytes) {
  if (maxBytes <= 0 || !input) return ''
  if (utf8ByteLength(input) <= maxBytes) return input

  let usedBytes = 0
  let result = ''
  for (const ch of input) {
    const chBytes = utf8ByteLength(ch)
    if (usedBytes + chBytes > maxBytes) break
    result += ch
    usedBytes += chBytes
  }
  return result
}

function stripUnsafeText(value, maxBytes) {
  const cleaned = normalizeWhitespace(stripControlChars(String(value || '')))
  return truncateUtf8Bytes(cleaned, maxBytes)
}

export function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz.trim() || tz.length > 64) return false
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz.trim() })
    return true
  } catch {
    return false
  }
}

function isValidCalendarDate(year, month, day) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const check = new Date(Date.UTC(year, month - 1, day))
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  )
}

function zonedDateTimeToIso(year, month, day, hour = 17, minute = 0, timezone = 'UTC') {
  const tz = isValidTimezone(timezone) ? timezone : 'UTC'
  const approxUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0))
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(approxUtc)

  const byType = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]))
  const renderedAsUtc = Date.UTC(
    byType.year,
    byType.month - 1,
    byType.day,
    byType.hour,
    byType.minute,
    byType.second
  )
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0)
  const offsetMs = renderedAsUtc - approxUtc.getTime()
  return new Date(targetAsUtc - offsetMs).toISOString()
}

export function parseIsoDueDate(rawDue, timezone = 'UTC', meetingDate = null) {
  if (rawDue === null || rawDue === undefined || rawDue === '') return { valid: true, value: null }
  if (typeof rawDue !== 'string') return { valid: false, value: null }
  const str = rawDue.trim()
  if (!str) return { valid: true, value: null }

  const match = str.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/
  )
  if (!match) {
    const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
    const dayIndex = weekdays.indexOf(str.toLowerCase())
    if (dayIndex !== -1) {
      const base = meetingDate ? new Date(meetingDate) : null
      if (!base || Number.isNaN(base.getTime())) {
        return {
          valid: false,
          value: null,
          reason: `Relative deadline ("${str}") could not be resolved because meeting date is missing.`,
        }
      }
      const tz = isValidTimezone(timezone) ? timezone : 'UTC'
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        weekday: 'long',
      }).formatToParts(base)
      const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]))
      const baseDayIndex = weekdays.indexOf(String(byType.weekday || '').toLowerCase())
      if (baseDayIndex === -1) return { valid: false, value: null }
      const delta = (dayIndex - baseDayIndex + 7) % 7 || 7
      const targetUtc = new Date(Date.UTC(Number(byType.year), Number(byType.month) - 1, Number(byType.day) + delta))
      return {
        valid: true,
        value: zonedDateTimeToIso(
          targetUtc.getUTCFullYear(),
          targetUtc.getUTCMonth() + 1,
          targetUtc.getUTCDate(),
          17,
          0,
          tz
        ),
      }
    }
    return { valid: false, value: null }
  }

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!isValidCalendarDate(year, month, day)) {
    return { valid: false, value: null }
  }

  // Date-only string -> normalize to 17:00 in requested/meeting timezone
  if (match[4] === undefined) {
    return { valid: true, value: zonedDateTimeToIso(year, month, day, 17, 0, timezone) }
  }

  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = match[6] ? Number(match[6]) : 0
  if (hour > 23 || minute > 59 || second > 59) {
    return { valid: false, value: null }
  }

  if (!match[7]) {
    return { valid: true, value: zonedDateTimeToIso(year, month, day, hour, minute, timezone) }
  }

  const parsed = new Date(str)
  if (Number.isNaN(parsed.getTime())) {
    return { valid: false, value: null }
  }
  return { valid: true, value: parsed.toISOString() }
}

export function validateExtractionRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RequestValidationError('Request body must be a JSON object.')
  }

  const meetingId = typeof body.meetingId === 'string' ? body.meetingId.trim() : ''
  if (!meetingId || meetingId.length > 128 || !/^[A-Za-z0-9_-]+$/.test(meetingId)) {
    throw new RequestValidationError('A valid meetingId is required.')
  }

  if (typeof body.sourceText !== 'string') {
    throw new RequestValidationError('sourceText must be a string.')
  }
  const sourceText = body.sourceText.trim()
  if (!sourceText) {
    throw new RequestValidationError('Add meeting notes or transcript text before extracting outcomes.')
  }
  if (sourceText.length > MAX_TRANSCRIPT_CHARS) {
    throw new RequestValidationError(
      `Transcript exceeds ${MAX_TRANSCRIPT_CHARS.toLocaleString()} character limit.`,
      413,
      'PAYLOAD_TOO_LARGE'
    )
  }

  let meetingDate = null
  if (body.meetingDate !== undefined && body.meetingDate !== null && body.meetingDate !== '') {
    if (typeof body.meetingDate !== 'string' || body.meetingDate.length > 64) {
      throw new RequestValidationError('Invalid meetingDate format.')
    }
    const parsed = new Date(body.meetingDate)
    if (Number.isNaN(parsed.getTime())) {
      throw new RequestValidationError('Invalid meetingDate value.')
    }
    meetingDate = body.meetingDate.trim()
  }

  const timezone = isValidTimezone(body.timezone) ? body.timezone.trim() : 'UTC'

  let projectId = null
  if (body.projectId !== undefined && body.projectId !== null && body.projectId !== '') {
    if (typeof body.projectId !== 'string' || !body.projectId.trim() || body.projectId.trim().length > 128 || !/^[A-Za-z0-9_-]+$/.test(body.projectId.trim())) {
      throw new RequestValidationError('Invalid projectId format.')
    }
    projectId = body.projectId.trim()
  }

  return {
    meetingId,
    projectId,
    sourceText,
    meetingDate,
    timezone,
  }
}

export function verifyEvidenceQuote(quote, sourceText) {
  const cleanQuote = normalizeWhitespace(quote)
  const cleanSource = normalizeWhitespace(sourceText)
  if (!cleanQuote || !cleanSource) return false
  return cleanSource.toLowerCase().includes(cleanQuote.toLowerCase())
}

export function verifyEvidenceTimestamp(timestamp, sourceText) {
  if (typeof timestamp !== 'string') return null
  const cleanTs = timestamp.trim()
  if (!cleanTs || utf8ByteLength(cleanTs) > 80 || !String(sourceText || '').includes(cleanTs)) return null
  return cleanTs
}

function isSuggestionOrQuestionEvidence(quote) {
  const clean = normalizeWhitespace(quote)
  if (!clean) return false
  if (clean.endsWith('?')) return true
  return /\b(someone should|we should maybe|it would be nice|maybe we could|what if we|should we)\b/i.test(clean)
}

function resolveMemberIdFromHint(ownerName, members = []) {
  if (!ownerName || !Array.isArray(members) || members.length === 0) return { id: null, ambiguous: false }
  const target = normalizeWhitespace(ownerName).toLowerCase()
  if (!target) return { id: null, ambiguous: false }

  const getCandidates = (m) => [m?.name, m?.displayName, m?.email?.split('@')[0]].filter(Boolean)

  const exactHits = members.filter((m) =>
    getCandidates(m).some((c) => normalizeWhitespace(c).toLowerCase() === target)
  )
  if (exactHits.length === 1) return { id: exactHits[0].id, ambiguous: false }
  if (exactHits.length > 1) return { id: null, ambiguous: true }

  if (!target.includes(' ')) {
    const prefixHits = members.filter((m) =>
      getCandidates(m).some((c) => normalizeWhitespace(c).toLowerCase().startsWith(`${target} `))
    )
    if (prefixHits.length === 1) return { id: prefixHits[0].id, ambiguous: false }
    if (prefixHits.length > 1) return { id: null, ambiguous: true }
  }

  return { id: null, ambiguous: false }
}

function validateCategoryItem(raw, categoryKey, sourceText, members, allowedMemberIds, timezone, meetingDate) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ExtractionResponseError('Extraction item must be an object.')
  }
  if (typeof raw.title !== 'string') {
    throw new ExtractionResponseError('Extraction item is missing a valid title.')
  }
  const title = stripUnsafeText(raw.title, 180)
  if (!title) {
    throw new ExtractionResponseError('Extraction item title cannot be empty.')
  }

  const context = typeof raw.context === 'string' ? stripUnsafeText(raw.context, 2000) : ''
  const rawQuote = typeof raw.evidenceQuote === 'string' ? stripUnsafeText(raw.evidenceQuote, 1000) : ''
  const hasValidEvidence = verifyEvidenceQuote(rawQuote, sourceText)
  const evidenceTimestamp = verifyEvidenceTimestamp(raw.evidenceTimestamp, sourceText)

  let confidence = CONFIDENCE_LEVELS.has(raw.confidence) ? raw.confidence : 'medium'
  let reviewStatus = 'pending'
  let uncertaintyReason = typeof raw.uncertaintyReason === 'string'
    ? stripUnsafeText(raw.uncertaintyReason, 300) || null
    : null

  if (!hasValidEvidence) {
    confidence = 'low'
    reviewStatus = 'needs_clarification'
    uncertaintyReason = uncertaintyReason || 'Supporting quote could not be verified verbatim in source text.'
  } else if (categoryKey === 'proposedCommitments' && isSuggestionOrQuestionEvidence(rawQuote)) {
    confidence = 'low'
    reviewStatus = 'needs_clarification'
    uncertaintyReason = uncertaintyReason || 'Evidence quote appears to be a question or suggestion rather than an explicit commitment.'
  }

  if (categoryKey === 'decisions' || categoryKey === 'openQuestions') {
    return {
      title,
      context,
      evidenceQuote: hasValidEvidence ? rawQuote : '',
      evidenceTimestamp,
      confidence,
      uncertaintyReason,
      reviewStatus,
    }
  }

  const ownerName = typeof raw.ownerName === 'string'
    ? stripUnsafeText(raw.ownerName, 120) || null
    : null
  let ownerId = typeof raw.ownerId === 'string' && raw.ownerId.trim() ? raw.ownerId.trim() : null
  const reasonMarksExternalOrAmbiguous = Boolean(
    uncertaintyReason && /\b(external|not a member|not an active member|ambiguous|multiple)\b/i.test(uncertaintyReason)
  )

  if (ownerId && !allowedMemberIds.has(ownerId)) {
    ownerId = null
    confidence = 'low'
    reviewStatus = 'needs_clarification'
    uncertaintyReason = uncertaintyReason || 'Proposed owner is not an active member of this project.'
  } else if (!ownerId && ownerName && !reasonMarksExternalOrAmbiguous) {
    const resolved = resolveMemberIdFromHint(ownerName, members)
    if (resolved.id && allowedMemberIds.has(resolved.id)) {
      ownerId = resolved.id
    } else if (categoryKey === 'proposedCommitments') {
      reviewStatus = 'needs_clarification'
      uncertaintyReason = uncertaintyReason || (
        resolved.ambiguous
          ? 'Multiple project members match this owner name. Select the intended owner.'
          : 'Owner could not be unambiguously matched to a project member.'
      )
    }
  } else if (categoryKey === 'proposedCommitments' && !ownerId) {
    reviewStatus = 'needs_clarification'
    if (ownerName) {
      uncertaintyReason = uncertaintyReason || 'Owner could not be unambiguously matched to a project member.'
    }
  }

  const rawDue = raw.dueAt !== undefined ? raw.dueAt : raw.deadline
  const dueResult = parseIsoDueDate(rawDue, timezone, meetingDate)
  if (!dueResult.valid) {
    reviewStatus = 'needs_clarification'
    uncertaintyReason = uncertaintyReason || dueResult.reason || 'Deadline could not be resolved to an explicit date.'
  }

  const base = {
    title,
    context,
    ownerName,
    ownerId,
    dueAt: dueResult.value,
    evidenceQuote: hasValidEvidence ? rawQuote : '',
    evidenceTimestamp,
    confidence,
    uncertaintyReason,
    reviewStatus,
  }

  if (categoryKey === 'followUps') {
    return {
      ...base,
      relatedTopic: typeof raw.relatedTopic === 'string' ? stripUnsafeText(raw.relatedTopic, 120) || null : null,
    }
  }

  return base
}

export function validateAndGroundExtraction(rawParsed, { sourceText, members = [], timezone = 'UTC', meetingDate = null }) {
  if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
    throw new ExtractionResponseError('Extraction output must be a JSON object.')
  }

  for (const key of CATEGORY_KEYS) {
    if (!Array.isArray(rawParsed[key])) {
      throw new ExtractionResponseError(`Extraction output is missing required array "${key}".`)
    }
  }

  const allowedMemberIds = new Set(
    (Array.isArray(members) ? members : [])
      .map((m) => m?.id)
      .filter((id) => typeof id === 'string' && id)
  )

  const result = {}
  for (const key of CATEGORY_KEYS) {
    result[key] = rawParsed[key]
      .slice(0, MAX_OUTCOMES_PER_CATEGORY)
      .map((item) => validateCategoryItem(item, key, sourceText, members, allowedMemberIds, timezone, meetingDate))
  }
  return result
}
