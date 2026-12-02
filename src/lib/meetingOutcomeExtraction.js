export const EXTRACTION_SCHEMA_VERSION = 1
export const MAX_TRANSCRIPT_CHARS = 50_000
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
  const cleanTs = String(timestamp).trim()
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

  const target = normalizeWhitespace(nameHint).toLowerCase()
  const hits = (Array.isArray(members) ? members : []).filter((m) => {
    const candidates = [m.name, m.displayName, m.email?.split('@')[0]].filter(Boolean)
    return candidates.some((c) => {
      const norm = normalizeWhitespace(c).toLowerCase()
      return norm === target || norm.startsWith(`${target} `)
    })
  })

  if (hits.length === 1) return { status: 'matched', uid: hits[0].id }
  if (hits.length > 1) return { status: 'ambiguous', uid: null }
  return { status: 'unresolved', uid: null }
}

function resolveExplicitDueDate(rawDue, meetingDate) {
  if (!rawDue) return null
  const str = String(rawDue).trim()
  if (!str) return null
  // Direct ISO or YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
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

function normalizeOutcomeItem(raw, category, index, sourceText, options = {}) {
  const { meetingDate = null, members = [] } = options
  const evidenceQuote = normalizeWhitespace(raw.evidenceQuote || raw.evidence || '')
  const hasValidEvidence = verifyEvidenceQuote(evidenceQuote, sourceText)
  const evidenceTimestamp = verifyEvidenceTimestamp(raw.evidenceTimestamp || raw.timestamp || null, sourceText)
  const title = normalizeWhitespace(raw.title || raw.question || raw.decision || raw.description || '')
  if (!title) return null

  const ownerHint = raw.ownerName || raw.suggestedOwner || null
  const resolvedOwnerId = raw.ownerId && members.some((m) => m.id === raw.ownerId)
    ? raw.ownerId
    : matchMemberByName(ownerHint, members)

  const rawDue = raw.dueAt || raw.deadline || raw.suggestedDueDate || null
  const resolvedDueAt = resolveExplicitDueDate(rawDue, meetingDate)

  let confidence = CONFIDENCE_LEVELS.includes(raw.confidence) ? raw.confidence : 'medium'
  let reviewStatus = REVIEW_STATUSES.includes(raw.reviewStatus) ? raw.reviewStatus : 'pending'
  let uncertaintyReason = raw.uncertaintyReason ? String(raw.uncertaintyReason).trim() : null

  if (!hasValidEvidence) {
    confidence = 'low'
    reviewStatus = 'needs_clarification'
    uncertaintyReason = uncertaintyReason || 'Supporting quote could not be verified verbatim in source text.'
  } else if (category === 'commitment' && !resolvedOwnerId) {
    reviewStatus = 'needs_clarification'
    uncertaintyReason = uncertaintyReason || 'Owner could not be unambiguously matched to a project member.'
  }

  return {
    id: raw.id || stableItemId(category.slice(0, 3), index, `${title}:${evidenceQuote}`),
    category,
    title,
    context: normalizeWhitespace(raw.context || raw.description || ''),
    ownerId: category === 'commitment' || category === 'follow_up' ? resolvedOwnerId : null,
    ownerName: ownerHint ? String(ownerHint).trim() : null,
    ownerExplicitlyUnassigned: Boolean(raw.ownerExplicitlyUnassigned),
    dueAt: category === 'commitment' || category === 'follow_up' ? resolvedDueAt : null,
    relatedTopic: raw.relatedTopic ? String(raw.relatedTopic).trim() : null,
    evidenceQuote: hasValidEvidence ? evidenceQuote : '',
    evidenceTimestamp,
    evidenceInterpretation: raw.evidenceInterpretation ? String(raw.evidenceInterpretation).trim() : null,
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

// Deterministic rule-based adapter for local development, offline mode, and tests.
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

      // 4. Follow-ups (non-binding suggestions / investigations)
      if (/\b(we should|follow up|compare|investigate|look into|check on|revisit)\b/i.test(body)) {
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
  return {
    sourceTextHash: hashSourceText(cleanText),
    modelProvider: adapter.provider || 'unknown',
    modelVersion: adapter.modelVersion || '1.0.0',
    promptVersion: adapter.promptVersion || '1.0.0',
    ...normalized,
  }
}
