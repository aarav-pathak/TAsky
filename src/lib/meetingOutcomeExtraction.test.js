import test from 'node:test'
import assert from 'node:assert/strict'
import {
  extractMeetingOutcomes,
  hashSourceText,
  MAX_TRANSCRIPT_CHARS,
  normalizeExtractionResponse,
} from './meetingOutcomeExtraction.js'

const members = [
  { id: 'u-alice', name: 'Alice' },
  { id: 'u-bob', name: 'Bob' },
]
const meetingDate = '2026-12-01T10:00:00.000Z'

test('extracts explicit decisions, promises, open questions, and follow-ups with exact evidence', async () => {
  const transcript = [
    '[10:01] Alice: We will use Firebase Authentication instead of building our own.',
    '[10:03] Bob: I will complete the authentication module by Friday.',
    '[10:05] Alice: Should we use PostgreSQL or Firestore for analytics? We will decide next week.',
    '[10:07] Bob: We should compare hosting costs before choosing a provider.',
  ].join('\n')

  const res = await extractMeetingOutcomes(transcript, { members, meetingDate })
  assert.equal(res.modelProvider, 'local-deterministic')
  assert.equal(res.decisions.length, 1)
  assert.equal(res.decisions[0].evidenceQuote, '[10:01] Alice: We will use Firebase Authentication instead of building our own.')
  assert.equal(res.decisions[0].evidenceTimestamp, '10:01')

  assert.equal(res.proposedCommitments.length, 1)
  assert.equal(res.proposedCommitments[0].ownerId, 'u-bob')
  assert.ok(res.proposedCommitments[0].dueAt)
  assert.equal(res.proposedCommitments[0].reviewStatus, 'pending')

  assert.equal(res.openQuestions.length, 1)
  assert.equal(res.followUps.length, 1)
})

test('does not classify vague suggestions as commitments and handles missing owner/deadline/timestamp', async () => {
  const transcript = [
    'Someone should update the landing page copy.',
    'I will audit the deployment checklist.',
  ].join('\n')

  const res = await extractMeetingOutcomes(transcript, { members, meetingDate })
  assert.equal(res.proposedCommitments.length, 1)
  assert.equal(res.proposedCommitments[0].ownerId, null)
  assert.equal(res.proposedCommitments[0].dueAt, null)
  assert.equal(res.proposedCommitments[0].evidenceTimestamp, null)
  assert.equal(res.proposedCommitments[0].reviewStatus, 'needs_clarification')
})

test('flags fabricated evidence and conflicting statements as needs_clarification', async () => {
  const source = 'Alice: We decided to ship on Monday, actually no, maybe we disagree.'
  const res = await extractMeetingOutcomes(source, { members })
  assert.equal(res.decisions.length, 0) // hedged with "maybe"

  const normalized = normalizeExtractionResponse({
    decisions: [{ title: 'Ship Monday', evidenceQuote: 'Fabricated quote not in transcript', confidence: 'high' }],
  }, source, { members })
  assert.equal(normalized.decisions[0].reviewStatus, 'needs_clarification')
  assert.equal(normalized.decisions[0].confidence, 'low')
  assert.equal(normalized.decisions[0].evidenceQuote, '')
})

test('handles malformed model output, empty transcript, and oversized transcript', async () => {
  const empty = await extractMeetingOutcomes('   ')
  assert.deepEqual(empty.decisions, [])
  assert.deepEqual(empty.proposedCommitments, [])

  assert.throws(() => normalizeExtractionResponse('{bad json', 'hello'), /malformed JSON/)

  await assert.rejects(
    extractMeetingOutcomes('a'.repeat(MAX_TRANSCRIPT_CHARS + 1)),
    /character limit/
  )
})

test('hashSourceText detects transcript edits deterministically', () => {
  assert.equal(hashSourceText('hello\r\nworld'), hashSourceText('hello\nworld'))
  assert.notEqual(hashSourceText('hello'), hashSourceText('hello!'))
})
