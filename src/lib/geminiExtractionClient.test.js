import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createGeminiExtractionAdapter,
  ExtractionClientError,
  getExtractionWorkerUrl,
} from './geminiExtractionClient.js'
import {
  executeExtractionWorkflow,
  getExtractionProviderMeta,
  isExtractionOutdated,
  validateNotesForExtraction,
} from './meetingExtractionWorkflow.js'
import {
  extractMeetingOutcomes,
  MAX_TRANSCRIPT_CHARS,
  normalizeExtractionResponse,
  resolveOwnerForCommitment,
  toLocalDateInputValue,
} from './meetingOutcomeExtraction.js'

const members = [
  { id: 'u-alice', name: 'Alice Chen' },
  { id: 'u-bob', name: 'Bob Patel' },
]

test('getExtractionWorkerUrl normalizes base URL and full route path', () => {
  assert.equal(getExtractionWorkerUrl({}), '')
  assert.equal(
    getExtractionWorkerUrl({ VITE_EVOLVM_AI_URL: 'https://evolvm-ai-api.aaravpathak9984.workers.dev/' }),
    'https://evolvm-ai-api.aaravpathak9984.workers.dev/api/extract-meeting-outcomes'
  )
  assert.equal(
    getExtractionWorkerUrl({ VITE_EXTRACTION_WORKER_URL: 'https://worker.evolvm.tech/' }),
    'https://worker.evolvm.tech/api/extract-meeting-outcomes'
  )
  assert.equal(
    getExtractionWorkerUrl({ VITE_EXTRACTION_WORKER_URL: 'https://worker.evolvm.tech/api/extract-meeting-outcomes' }),
    'https://worker.evolvm.tech/api/extract-meeting-outcomes'
  )
})

test('Gemini adapter sends Firebase token and preserves Gemini metadata and grounding', async () => {
  let capturedHeaders = null
  let capturedBody = null
  const adapter = createGeminiExtractionAdapter({
    endpointUrl: 'https://worker.evolvm.tech/api/extract-meeting-outcomes',
    getIdToken: async () => 'firebase-id-token-123',
    meetingId: 'mtg-1',
    timezone: 'UTC',
    fetchImpl: async (_url, init) => {
      capturedHeaders = init.headers
      capturedBody = JSON.parse(init.body)
      return new Response(
        JSON.stringify({
          modelProvider: 'gemini',
          modelVersion: 'gemini-3.5-flash-lite',
          promptVersion: 'gemini-1.0.0',
          decisions: [
            {
              title: 'Use Cloudflare Worker proxy',
              context: 'Keeps Gemini API key off the client.',
              evidenceQuote: '[10:00] Alice: We decided to use Cloudflare Worker proxy.',
              evidenceTimestamp: '10:00',
              confidence: 'high',
              uncertaintyReason: null,
            },
          ],
          proposedCommitments: [
            {
              title: 'Finish integration tests',
              context: 'Cover error and retry states.',
              ownerName: 'Bob',
              ownerId: 'u-bob',
              dueAt: '2026-12-05',
              evidenceQuote: '[10:02] Bob: I will finish integration tests by 2026-12-05.',
              evidenceTimestamp: '10:02',
              confidence: 'high',
              uncertaintyReason: null,
            },
            {
              title: 'Clarify analytics owner',
              context: 'Unresolved owner and invalid date.',
              ownerName: 'Zack',
              ownerId: 'u-non-member',
              dueAt: '2026-02-31',
              evidenceQuote: '[10:04] Zack will look into analytics.',
              evidenceTimestamp: '10:04',
              confidence: 'high',
              uncertaintyReason: null,
            },
          ],
          openQuestions: [],
          followUps: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    },
  })

  const sourceText = [
    '[10:00] Alice: We decided to use Cloudflare Worker proxy.',
    '[10:02] Bob: I will finish integration tests by 2026-12-05.',
    '[10:04] Zack will look into analytics.',
  ].join('\n')

  const result = await extractMeetingOutcomes(sourceText, {
    adapter,
    members,
    meetingDate: '2026-12-01T10:00',
  })

  assert.equal(capturedHeaders.Authorization, 'Bearer firebase-id-token-123')
  assert.equal(capturedBody.meetingId, 'mtg-1')
  assert.equal(capturedBody.members, undefined)
  assert.equal(capturedBody.projectId, undefined)

  assert.equal(result.modelProvider, 'gemini')
  assert.equal(result.modelVersion, 'gemini-3.5-flash-lite')
  assert.equal(result.promptVersion, 'gemini-1.0.0')

  assert.equal(result.proposedCommitments[0].ownerId, 'u-bob')
  assert.equal(result.proposedCommitments[0].reviewStatus, 'pending')

  // Defense-in-depth: non-member ownerId rejected, unresolved name preserved as unresolved, invalid date cleared
  assert.equal(result.proposedCommitments[1].ownerId, null)
  assert.equal(result.proposedCommitments[1].dueAt, null)
  assert.equal(result.proposedCommitments[1].reviewStatus, 'needs_clarification')
  assert.equal(resolveOwnerForCommitment(result.proposedCommitments[1], members).status, 'unresolved')
})

test('Gemini adapter maps 401, 403, 429, 502, and network failures to typed errors', async () => {
  const cases = [
    { status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'Expired' } }, expectedCode: 'AUTH_ERROR', retryable: false },
    { status: 403, body: { error: { code: 'FORBIDDEN', message: 'No access' } }, expectedCode: 'PERMISSION_DENIED', retryable: false },
    { status: 429, body: { error: { code: 'QUOTA_EXCEEDED', message: 'Quota' } }, expectedCode: 'QUOTA_EXCEEDED', retryable: false },
    { status: 429, body: { error: { code: 'FREE_TIER_UNAVAILABLE', message: 'No free tier' } }, expectedCode: 'FREE_TIER_UNAVAILABLE', retryable: false },
    { status: 429, body: { error: { code: 'RATE_LIMITED', message: 'Rate limit' } }, expectedCode: 'RATE_LIMITED', retryable: true },
    { status: 503, body: { error: { code: 'MODEL_UNAVAILABLE', message: 'Model unavailable' } }, expectedCode: 'MODEL_UNAVAILABLE', retryable: false },
    { status: 502, body: { error: { code: 'INVALID_API_KEY', message: 'Bad key' } }, expectedCode: 'INVALID_API_KEY', retryable: false },
    { status: 502, body: { error: { code: 'INVALID_AI_RESPONSE', message: 'Bad JSON' } }, expectedCode: 'INVALID_AI_RESPONSE', retryable: true },
  ]

  for (const tc of cases) {
    const adapter = createGeminiExtractionAdapter({
      endpointUrl: 'https://worker.evolvm.tech/api/extract-meeting-outcomes',
      getIdToken: async () => 'tok',
      meetingId: 'mtg-1',
      fetchImpl: async () => new Response(JSON.stringify(tc.body), { status: tc.status }),
    })
    await assert.rejects(
      adapter.extract('Notes'),
      (err) => err instanceof ExtractionClientError && err.code === tc.expectedCode && err.retryable === tc.retryable
    )
  }

  const netAdapter = createGeminiExtractionAdapter({
    endpointUrl: 'https://worker.evolvm.tech/api/extract-meeting-outcomes',
    getIdToken: async () => 'tok',
    meetingId: 'mtg-1',
    fetchImpl: async () => {
      throw new TypeError('Failed to fetch')
    },
  })
  await assert.rejects(
    netAdapter.extract('Notes'),
    (err) => err instanceof ExtractionClientError && err.code === 'NETWORK_ERROR' && err.retryable === true
  )
})

test('workflow handles error, retry, explicit fallback labeling, stale notes/responses, and preserves unsaved notes', async () => {
  let attempt = 0
  const savedCalls = []
  const draftNotes = '[10:01] Alice: I will ship the checklist by Friday.'
  const meeting = { id: 'mtg-1', notes: 'Old notes', notesVersion: 2, dateTime: '2026-12-01T10:00' }

  const flakyGeminiAdapter = {
    provider: 'gemini',
    modelVersion: 'gemini-3.5-flash-lite',
    promptVersion: 'gemini-1.0.0',
    async extract() {
      attempt += 1
      if (attempt === 1) {
        throw new ExtractionClientError('Rate limit reached', { code: 'RATE_LIMITED', status: 429, retryable: true })
      }
      return {
        modelProvider: 'gemini',
        modelVersion: 'gemini-3.5-flash-lite',
        promptVersion: 'gemini-1.0.0',
        decisions: [],
        proposedCommitments: [],
        openQuestions: [],
        followUps: [],
      }
    },
  }

  const fakeSaveNotes = async (_db, payload) => { savedCalls.push(payload) }
  const fakeRunExtraction = async (_db, { sourceText, adapter }) => ({
    id: 'ext_1',
    status: 'completed',
    ...(await extractMeetingOutcomes(sourceText, { adapter, members })),
    reused: false,
  })

  // 1. Failure does NOT silently fall back to local deterministic extractor
  const failed = await executeExtractionWorkflow({
    db: {},
    meetingRef: {},
    meeting,
    notes: draftNotes,
    notesVersion: 2,
    userId: 'u-alice',
    members,
    mode: 'gemini',
    geminiAdapter: flakyGeminiAdapter,
    saveMeetingNotesFn: fakeSaveNotes,
    runMeetingExtractionFn: fakeRunExtraction,
  })
  assert.equal(failed.status, 'error')
  assert.equal(failed.canFallback, true)
  assert.equal(failed.retryable, true)
  assert.equal(savedCalls.length, 1)

  // 2. Explicit local fallback runs local-deterministic and labels distinctly
  const fallbackRes = await executeExtractionWorkflow({
    db: {},
    meetingRef: {},
    meeting: { ...meeting, notes: draftNotes, notesVersion: failed.nextNotesVersion },
    notes: draftNotes,
    notesVersion: failed.nextNotesVersion,
    userId: 'u-alice',
    members,
    mode: 'local-fallback',
    geminiAdapter: flakyGeminiAdapter,
    saveMeetingNotesFn: fakeSaveNotes,
    runMeetingExtractionFn: fakeRunExtraction,
  })
  assert.equal(fallbackRes.status, 'success')
  assert.equal(fallbackRes.extraction.modelProvider, 'local-deterministic')
  assert.equal(fallbackRes.extraction.proposedCommitments.length, 1)
  assert.equal(getExtractionProviderMeta(fallbackRes.extraction, true).isFallback, true)
  assert.equal(getExtractionProviderMeta(fallbackRes.extraction, true).isGemini, false)
  assert.equal(getExtractionProviderMeta(fallbackRes.extraction, true).label, 'Local deterministic extraction')

  // 3. Retry succeeds with empty Gemini extraction
  const retryRes = await executeExtractionWorkflow({
    db: {},
    meetingRef: {},
    meeting: { ...meeting, notes: draftNotes, notesVersion: fallbackRes.nextNotesVersion },
    notes: draftNotes,
    notesVersion: fallbackRes.nextNotesVersion,
    userId: 'u-alice',
    members,
    mode: 'gemini',
    geminiAdapter: flakyGeminiAdapter,
    saveMeetingNotesFn: fakeSaveNotes,
    runMeetingExtractionFn: fakeRunExtraction,
  })
  assert.equal(retryRes.status, 'success')
  assert.equal(retryRes.extraction.modelProvider, 'gemini')
  assert.equal(retryRes.extraction.proposedCommitments.length, 0)
  assert.equal(getExtractionProviderMeta(retryRes.extraction, true).isGemini, true)
  assert.match(getExtractionProviderMeta(retryRes.extraction, true).label, /^Gemini AI extraction/)

  // 4. Stale notes detection & stale async response ignored
  assert.equal(isExtractionOutdated(retryRes.extraction, `${draftNotes}\nNew line`), true)
  const staleRes = await executeExtractionWorkflow({
    db: {},
    meetingRef: {},
    meeting: { ...meeting, notes: draftNotes },
    notes: draftNotes,
    userId: 'u-alice',
    members,
    mode: 'gemini',
    geminiAdapter: flakyGeminiAdapter,
    saveMeetingNotesFn: fakeSaveNotes,
    runMeetingExtractionFn: fakeRunExtraction,
    isStale: () => true,
  })
  assert.equal(staleRes.status, 'aborted')

  // 5. Oversized notes rejected pre-save
  const oversized = validateNotesForExtraction('x'.repeat(MAX_TRANSCRIPT_CHARS + 1))
  assert.equal(oversized.valid, false)
})

test('REGRESSION: explicit null ownerId from Gemini Worker is not silently reassigned by first-name prefix match', async () => {
  const sourceText = '[10:02] Bob: External contractor Alice will send the invoice.'
  const adapter = createGeminiExtractionAdapter({
    endpointUrl: 'https://worker.evolvm.tech/api/extract-meeting-outcomes',
    getIdToken: async () => 'tok',
    meetingId: 'mtg-1',
    fetchImpl: async () => new Response(
      JSON.stringify({
        modelProvider: 'gemini',
        modelVersion: 'gemini-3.5-flash-lite',
        promptVersion: 'gemini-1.0.0',
        decisions: [],
        proposedCommitments: [
          {
            title: 'Send the invoice',
            context: 'External contractor Alice assigned.',
            ownerName: 'Alice',
            ownerId: null,
            dueAt: null,
            evidenceQuote: '[10:02] Bob: External contractor Alice will send the invoice.',
            evidenceTimestamp: '10:02',
            confidence: 'low',
            uncertaintyReason: 'Proposed owner is not an active member of this project.',
            reviewStatus: 'needs_clarification',
          },
        ],
        openQuestions: [],
        followUps: [],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ),
  })

  const result = await extractMeetingOutcomes(sourceText, { adapter, members })
  assert.equal(result.proposedCommitments[0].ownerId, null)
  assert.equal(resolveOwnerForCommitment(result.proposedCommitments[0], members).status, 'unresolved')
})

test('REGRESSION: normalizeExtractionResponse respects explicit ownerId vs undefined fallback and toLocalDateInputValue formats local calendar date', () => {
  const sourceText = '[10:02] Alice: I will prepare the demo.'
  const explicitNull = normalizeExtractionResponse(
    {
      proposedCommitments: [
        {
          title: 'Prepare demo',
          ownerName: 'Alice',
          ownerId: null,
          evidenceQuote: sourceText,
        },
      ],
    },
    sourceText,
    { members }
  )
  assert.equal(explicitNull.proposedCommitments[0].ownerId, null)

  const omittedOwnerId = normalizeExtractionResponse(
    {
      proposedCommitments: [
        {
          title: 'Prepare demo',
          ownerName: 'Alice',
          evidenceQuote: sourceText,
        },
      ],
    },
    sourceText,
    { members }
  )
  assert.equal(omittedOwnerId.proposedCommitments[0].ownerId, 'u-alice')

  const invalidOwnerId = normalizeExtractionResponse(
    {
      proposedCommitments: [
        {
          title: 'Prepare demo',
          ownerName: 'Alice',
          ownerId: 'u-stranger',
          evidenceQuote: sourceText,
        },
      ],
    },
    sourceText,
    { members }
  )
  assert.equal(invalidOwnerId.proposedCommitments[0].ownerId, null)

  assert.equal(toLocalDateInputValue(null), '')
  assert.equal(toLocalDateInputValue(''), '')
  assert.equal(toLocalDateInputValue('not-a-date'), '')
  const lateLocal = new Date(2026, 11, 5, 23, 30, 0, 0).toISOString()
  assert.equal(toLocalDateInputValue(lateLocal), '2026-12-05')
  const savedLocal = new Date('2026-12-05T17:00:00').toISOString()
  assert.equal(toLocalDateInputValue(savedLocal), '2026-12-05')
})
