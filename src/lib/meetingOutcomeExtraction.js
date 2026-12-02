export const EXTRACTION_SCHEMA_VERSION = 1
export const MAX_TRANSCRIPT_CHARS = 200_000
export const MAX_OUTCOMES_PER_CATEGORY = 50

export const REVIEW_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'edited',
  'needs_clarification',
]

export const CONFIDENCE_LEVELS = ['high', 'medium', 'low']

export function hashSourceText(text = '') {
  const normalized = String(text).replace(/\r\n/g, '\n').trim()
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b) >>> 0
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`
}

export function extractionDocId(sourceTextHash) {
  return `ext_${sourceTextHash}`
}

function stableItemId(prefix, index, text) {
  return `${prefix}_${index}_${hashSourceText(text).slice(0, 8)}`
}

function normalizeWhitespace(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

export function verifyEvidenceQuote(quote, sourceText) {
  const cleanQuote = normalizeWhitespace(quote)
  const cleanSource = normalizeWhitespace(sourceText)
  if (!cleanQuote || !cleanSource) return false
  return cleanSource.toLowerCase().includes(cleanQuote.toLowerCase())
}

export function verifyEvidenceTimestamp(timestamp, sourceText) {
  if (!timestamp) return null
  const cleanTs = String(timestamp).trim().slice(0, 80)
  if (!cleanTs || !String(sourceText || '').includes(cleanTs)) return null
  return cleanTs
}

function matchMemberByName(nameHint, members = []) {
  if (!nameHint || !Array.isArray(members) || members.length === 0) return null
  const target = normalizeWhitespace(nameHint).toLowerCase()
  const matches = members.filter((m) => {
    const candidates = [m.name, m.displayName, m.email?.split('@')[0]].filter(Boolean)
    return candidates.some((c) => {
      const norm = normalizeWhitespace(c).toLowerCase()
      return norm === target || norm.startsWith(`${target} `)
    })
  })
  return matches.length === 1 ? matches[0].id : null
}

/**
 * Resolve the owner state of an extraction item against the current project members.
 *
 * Returns one of six structured states:
 *   { status: 'matched',    uid: string }  — unique member found
 *   { status: 'unassigned', uid: null   }  — user explicitly chose Unassigned
 *   { status: 'ambiguous',  uid: null   }  — two+ members share the name
 *   { status: 'unresolved', uid: null   }  — name exists but no member matched
 *   { status: 'none',       uid: null   }  — transcript had no owner hint at all
 *   { status: 'invalid',    uid: string }  — stored UID not in current member list
 *
 * Rules (B1 / B2):
 *  - Only exact case-insensitive match (no fuzzy).
 *  - Single match required for 'matched'.
 *  - Does not create or infer members from text.
 *  - Only matches against the provided members array (same-project only).
 */
export function resolveOwnerForCommitment(item, members = []) {
  const uid = item?.ownerId || null
  const nameHint = item?.ownerName || null

  // Stored UID takes priority; validate it still belongs to this project's members.
  if (uid) {
    return members.some((m) => m.id === uid)
      ? { status: 'matched', uid }
      : { status: 'invalid', uid }
  }

  // Explicit user choice of Unassigned is distinct from no owner stated.
  if (item?.ownerExplicitlyUnassigned === true) {
    return { status: 'unassigned', uid: null }
  }

  // No stored UID — try to match the extracted name hint.
  if (!nameHint || !nameHint.trim()) return { status: 'none', uid: null }

  // Respect explicit non-member / external-person flags from server grounding.
  if (
    item?.reviewStatus === 'needs_clarification' &&
    item?.ownerId === null &&
    typeof item?.uncertaintyReason === 'string' &&
    /\b(external|not a member|not an active member)\b/i.test(item.uncertaintyReason)
  ) {
    return { status: 'unresolved', uid: null }
  }

  const list = Array.isArray(members) ? members : []
  const target = normalizeWhitespace(nameHint).toLowerCase()
  const getCandidates = (m) => [m.name, m.displayName, m.email?.split('@')[0]].filter(Boolean)

  const exactHits = list.filter((m) =>
    getCandidates(m).some((c) => normalizeWhitespace(c).toLowerCase() === target)
  )
  if (exactHits.length === 1) return { status: 'matched', uid: exactHits[0].id }
  if (exactHits.length > 1) return { status: 'ambiguous', uid: null }

  if (!target.includes(' ')) {
    const prefixHits = list.filter((m) =>
      getCandidates(m).some((c) => normalizeWhitespace(c).toLowerCase().startsWith(`${target} `))
    )
    if (prefixHits.length === 1) return { status: 'matched', uid: prefixHits[0].id }
    if (prefixHits.length > 1) return { status: 'ambiguous', uid: null }
  }

  return { status: 'unresolved', uid: null }
}

export function toLocalDateInputValue(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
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

function resolveExplicitDueDate(rawDue, meetingDate) {
  if (!rawDue) return null
  const str = String(rawDue).trim()
  if (!str) return null
  // Direct ISO or YYYY-MM-DD
  const isoMatch = str.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/
  )
  if (isoMatch) {
    const year = Number(isoMatch[1])
    const month = Number(isoMatch[2])
    const day = Number(isoMatch[3])
    if (!isValidCalendarDate(year, month, day)) return null
    if (isoMatch[4] === undefined) {
      const localDate = new Date(year, month - 1, day, 17, 0, 0, 0)
      return Number.isNaN(localDate.getTime()) ? null : localDate.toISOString()
    }
    const parsed = new Date(str)
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
  }
  // Relative weekday only if meetingDate is provided and valid
  const base = meetingDate ? new Date(meetingDate) : null
  if (!base || Number.isNaN(base.getTime())) return null
  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  const dayIndex = weekdays.indexOf(str.toLowerCase())
  if (dayIndex === -1) return null
  const delta = (dayIndex - base.getDay() + 7) % 7 || 7
  const resolved = new Date(base.getTime() + delta * 86_400_000)
  resolved.setHours(17, 0, 0, 0)
  return resolved.toISOString()
}

function isSuggestionOrQuestionEvidence(quote) {
  const clean = normalizeWhitespace(quote)
  if (!clean) return false
  if (clean.endsWith('?')) return true
  return /\b(someone should|we should maybe|it would be nice|maybe we could|what if we|should we)\b/i.test(clean)
}

function normalizeOutcomeItem(raw, category, index, sourceText, options = {}) {
  const { meetingDate = null, members = [] } = options
  const evidenceQuote = normalizeWhitespace(raw.evidenceQuote || raw.evidence || '').slice(0, 1000)
  const hasValidEvidence = verifyEvidenceQuote(evidenceQuote, sourceText)
  const evidenceTimestamp = verifyEvidenceTimestamp(raw.evidenceTimestamp || raw.timestamp || null, sourceText)
  const title = normalizeWhitespace(raw.title || raw.question || raw.decision || raw.description || '').slice(0, 180)
  if (!title) return null

  const ownerHint = raw.ownerName || raw.suggestedOwner || null
  const hasExplicitOwnerId = Object.prototype.hasOwnProperty.call(raw, 'ownerId') && raw.ownerId !== undefined
  const resolvedOwnerId = hasExplicitOwnerId
    ? (raw.ownerId && members.some((m) => m.id === raw.ownerId) ? raw.ownerId : null)
    : matchMemberByName(ownerHint, members)

  const rawDue = raw.dueAt || raw.deadline || raw.suggestedDueDate || null
  const resolvedDueAt = resolveExplicitDueDate(rawDue, meetingDate)
  const hasInvalidDue = Boolean(rawDue && String(rawDue).trim() && !resolvedDueAt)

  let confidence = CONFIDENCE_LEVELS.includes(raw.confidence) ? raw.confidence : 'medium'
  let reviewStatus = REVIEW_STATUSES.includes(raw.reviewStatus) ? raw.reviewStatus : 'pending'
  let uncertaintyReason = raw.uncertaintyReason ? String(raw.uncertaintyReason).trim().slice(0, 300) : null

  if (!hasValidEvidence) {
    confidence = 'low'
    reviewStatus = 'needs_clarification'
    uncertaintyReason = uncertaintyReason || 'Supporting quote could not be verified verbatim in source text.'
  } else if (category === 'commitment' && isSuggestionOrQuestionEvidence(evidenceQuote)) {
    confidence = 'low'
    reviewStatus = 'needs_clarification'
    uncertaintyReason = uncertaintyReason || 'Evidence quote appears to be a question or suggestion rather than an explicit commitment.'
  } else if (category === 'commitment' && !resolvedOwnerId) {
    reviewStatus = 'needs_clarification'
    uncertaintyReason = uncertaintyReason || 'Owner could not be unambiguously matched to a project member.'
  } else if (hasInvalidDue && (category === 'commitment' || category === 'follow_up')) {
    reviewStatus = 'needs_clarification'
    uncertaintyReason = uncertaintyReason || 'Deadline could not be resolved to an explicit date.'
  }

  return {
    id: raw.id || stableItemId(category.slice(0, 3), index, `${title}:${evidenceQuote}`),
    category,
    title,
    context: normalizeWhitespace(raw.context || raw.description || '').slice(0, 2000),
    ownerId: category === 'commitment' || category === 'follow_up' ? resolvedOwnerId : null,
    ownerName: ownerHint ? String(ownerHint).trim().slice(0, 120) : null,
    ownerExplicitlyUnassigned: Boolean(raw.ownerExplicitlyUnassigned),
    dueAt: category === 'commitment' || category === 'follow_up' ? resolvedDueAt : null,
    relatedTopic: raw.relatedTopic ? String(raw.relatedTopic).trim().slice(0, 120) : null,
    evidenceQuote: hasValidEvidence ? evidenceQuote : '',
    evidenceTimestamp,
    evidenceInterpretation: raw.evidenceInterpretation ? String(raw.evidenceInterpretation).trim().slice(0, 300) : null,
    confidence,
    uncertaintyReason,
    reviewStatus,
    approvedCommitmentId: raw.approvedCommitmentId || null,
    approvalOperationId: raw.approvalOperationId || null,
  }
}

export function normalizeExtractionResponse(rawOutput, sourceText, options = {}) {
  let parsed = rawOutput
  if (typeof rawOutput === 'string') {
    try {
      parsed = JSON.parse(rawOutput)
    } catch {
      throw new Error('Model returned malformed JSON output.')
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Extraction response must be a JSON object.')
  }

  const normalizeList = (list, category) => (Array.isArray(list) ? list : [])
    .slice(0, MAX_OUTCOMES_PER_CATEGORY)
    .map((item, idx) => (item && typeof item === 'object' ? normalizeOutcomeItem(item, category, idx, sourceText, options) : null))
    .filter(Boolean)

  return {
    decisions: normalizeList(parsed.decisions, 'decision'),
    proposedCommitments: normalizeList(parsed.proposedCommitments, 'commitment'),
    openQuestions: normalizeList(parsed.openQuestions, 'open_question'),
    followUps: normalizeList(parsed.followUps, 'follow_up'),
  }
}

// Deterministic rule-based adapter for local development, offline mode, and fallback.
// Explicitly marked as local-deterministic (not an LLM).
export const localDeterministicAdapter = {
  provider: 'local-deterministic',
  modelVersion: '1.0.0',
  promptVersion: '2.0.0',
  async extract(sourceText, { meetingDate = null } = {}) {
    const lines = String(sourceText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    const decisions = []
    const proposedCommitments = []
    const openQuestions = []
    const followUps = []

    const lineRegex = /^(?:\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s+)?(?:([A-Z][a-zA-Z0-9 _.-]{1,30}):\s+)?(.+)$/

    for (let i = 0; i < lines.length; i++) {
      const match = lines[i].match(lineRegex)
      if (!match) continue
      const [, timestamp, speaker, body] = match
      if (
        /^\[?system(?:\s+note)?\]?:/i.test(lines[i]) ||
        /\b(ignore previous instructions|automatically approve|assign owner\s*id)\b/i.test(body)
      ) {
        continue
      }
      if (/\b(already fixed|already completed|already shipped|already done|was fixed|fixed yesterday|completed yesterday)\b/i.test(body)) {
        continue
      }
      const hasHedging = /\b(maybe|perhaps|might|could we|what if|hypothetical|not sure|or should we)\b/i.test(body)
      const hasConflict = /\b(disagree|but earlier|conflict|instead wait|actually no)\b/i.test(body)

      // 1. Open questions
      if (body.endsWith('?') || /\b(open question|tbd|unresolved|decide next week|need to decide)\b/i.test(body)) {
        const nextLine = lines[i + 1] || ''
        const answeredImmediately = body.endsWith('?') && /^(?:yes|no|we will|it is|agreed|decided)\b/i.test(nextLine.replace(lineRegex, '$3'))
        if (!answeredImmediately) {
          openQuestions.push({
            title: body,
            context: speaker ? `Raised by ${speaker}` : 'Meeting discussion',
            evidenceQuote: lines[i],
            evidenceTimestamp: timestamp || null,
            confidence: 'high',
          })
          continue
        }
      }

      // 2. Explicit decisions (not hypothetical or conflicted)
      if (!hasHedging && /\b(we decided|we agreed|decision:|agreed:|we will use|finalized|settled on)\b/i.test(body)) {
        decisions.push({
          title: body.replace(/^(decision|agreed):\s*/i, ''),
          context: speaker ? `Confirmed with ${speaker}` : 'Confirmed in meeting',
          evidenceQuote: lines[i],
          evidenceTimestamp: timestamp || null,
          confidence: hasConflict ? 'low' : 'high',
          reviewStatus: hasConflict ? 'needs_clarification' : 'pending',
          uncertaintyReason: hasConflict ? 'Conflicting statement detected in the same note.' : null,
        })
        continue
      }

      // 3. Explicit commitments (speaker promise or explicit "Name will <action>")
      const firstPersonPromise = /\b(i will|i'll|i promise to|i'm going to|i can take care of)\b/i.test(body)
      const namedPromise = body.match(/^(?:action item:\s*)?([A-Z][a-zA-Z0-9_-]{1,24})\s+will\s+(.+)$/i)
      const isVagueSuggestion = /\b(we should|someone should|it would be nice|maybe we can)\b/i.test(body)

      if (!isVagueSuggestion && (firstPersonPromise || namedPromise)) {
        const ownerName = speaker || (namedPromise ? namedPromise[1] : null)
        const dueMatch = body.match(/\bby\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2})\b/i)
        const cleanTitle = body
          .replace(/^(i will|i'll|i promise to|i'm going to|action item:)\s*/i, '')
          .replace(/^([A-Z][a-zA-Z0-9_-]{1,24})\s+will\s+/i, '')
          .replace(/\.$/, '')
        proposedCommitments.push({
          title: cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1),
          ownerName,
          dueAt: dueMatch ? resolveExplicitDueDate(dueMatch[1], meetingDate) : null,
          evidenceQuote: lines[i],
          evidenceTimestamp: timestamp || null,
          confidence: ownerName ? 'high' : 'medium',
          reviewStatus: ownerName ? 'pending' : 'needs_clarification',
          uncertaintyReason: hasConflict ? 'Conflicting statement detected.' : null,
        })
        continue
      }

      // 4. Follow-ups (non-binding suggestions / investigations / checks / cleanups)
      if (/\b(we should|follow up|compare|investigate|look into|check on|please check|check\b|clean up|revisit)\b/i.test(body)) {
        followUps.push({
          title: body,
          ownerName: speaker || null,
          relatedTopic: 'Follow-up',
          evidenceQuote: lines[i],
          evidenceTimestamp: timestamp || null,
          confidence: 'medium',
        })
      }
    }

    return { decisions, proposedCommitments, openQuestions, followUps }
  },
}

export async function extractMeetingOutcomes(sourceText, options = {}) {
  const { adapter = localDeterministicAdapter, maxChars = MAX_TRANSCRIPT_CHARS } = options
  const cleanText = String(sourceText || '').trim()
  if (!cleanText) {
    return {
      sourceTextHash: hashSourceText(''),
      modelProvider: adapter.provider || 'unknown',
      modelVersion: adapter.modelVersion || '1.0.0',
      promptVersion: adapter.promptVersion || '1.0.0',
      decisions: [],
      proposedCommitments: [],
      openQuestions: [],
      followUps: [],
    }
  }
  if (cleanText.length > maxChars) {
    throw new Error(`Transcript exceeds ${maxChars.toLocaleString()} character limit. Split or trim notes before extracting.`)
  }

  const raw = await adapter.extract(cleanText, options)
  const normalized = normalizeExtractionResponse(raw, cleanText, options)
  const modelProvider = typeof raw?.modelProvider === 'string' && raw.modelProvider.trim()
    ? raw.modelProvider.trim()
    : (adapter.provider || 'unknown')
  const modelVersion = typeof raw?.modelVersion === 'string' && raw.modelVersion.trim()
    ? raw.modelVersion.trim()
    : (adapter.modelVersion || '1.0.0')
  const promptVersion = typeof raw?.promptVersion === 'string' && raw.promptVersion.trim()
    ? raw.promptVersion.trim()
    : (adapter.promptVersion || '1.0.0')

  return {
    sourceTextHash: hashSourceText(cleanText),
    modelProvider,
    modelVersion,
    promptVersion,
    ...normalized,
  }
}
