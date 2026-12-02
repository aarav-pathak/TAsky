import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorkerHandler } from '../src/index.js'
import { fetchFullTranscript, GoogleMeetError, listCompletedConferences, MAX_PAGINATION_PAGES } from '../src/googleMeet.js'
import { createMemoryKv, MEET_READONLY_SCOPE } from '../src/googleOAuth.js'
import { createSlidingWindowRateLimiter } from '../src/rateLimit.js'

const PROJECT_ID = 'taskmanager-1f579'
const ORIGIN = 'https://evolvm.tech'
const WORKER_ORIGIN = 'https://evolvm-ai-api.aaravpathak9984.workers.dev'

function toBase64Url(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i])
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

const { privateKey, publicKey } = await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['sign', 'verify']
)
const publicJwk = await crypto.subtle.exportKey('jwk', publicKey)
const KID = 'meet-test-key'

async function signJwt(sub = 'uid-alice') {
  const nowSec = Math.floor(Date.now() / 1000)
  const header = { alg: 'RS256', typ: 'JWT', kid: KID }
  const payload = {
    aud: PROJECT_ID,
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    sub,
    user_id: sub,
    iat: nowSec - 60,
    auth_time: nowSec - 60,
    exp: nowSec + 3600,
  }
  const signingInput = `${toBase64Url(JSON.stringify(header))}.${toBase64Url(JSON.stringify(payload))}`
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(signingInput))
  return `${signingInput}.${toBase64Url(sig)}`
}

function makeEnv(overrides = {}) {
  return {
    FIREBASE_PROJECT_ID: PROJECT_ID,
    GOOGLE_OAUTH_CLIENT_ID: 'google-client-id.apps.googleusercontent.com',
    GOOGLE_OAUTH_CLIENT_SECRET: 'super-secret-oauth-client-secret',
    OAUTH_TOKEN_ENCRYPTION_KEY: 'test-encryption-secret-32-bytes-min',
    ALLOW_DEV_ORIGINS: 'false',
    ENVIRONMENT: 'production',
    ...overrides,
  }
}

function makeHandler({ fetchImpl, kv = createMemoryKv(), nowSeconds } = {}) {
  const cryptoKeyPromise = crypto.subtle.importKey(
    'jwk',
    publicJwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  )
  return createWorkerHandler({
    fetchImpl,
    getSigningKey: async (kid) => (kid === KID ? cryptoKeyPromise : null),
    rateLimiter: createSlidingWindowRateLimiter({ ipLimit: 100, uidLimit: 100 }),
    kv,
    nowSeconds,
  })
}

test('rejects unauthorized Firebase user on Google Meet endpoints', async () => {
  const handler = makeHandler({ fetchImpl: async () => new Response('{}', { status: 200 }) })
  const res = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/connection`, {
      method: 'GET',
      headers: { Origin: ORIGIN },
    }),
    makeEnv()
  )
  assert.equal(res.status, 401)
})

test('OAuth state validation rejects tampered, expired, and replayed state', async () => {
  let currentSec = Math.floor(Date.now() / 1000)
  const kv = createMemoryKv()
  const fetchImpl = async (url) => {
    if (String(url).includes('oauth2.googleapis.com/token')) {
      return new Response(
        JSON.stringify({
          access_token: 'ya29.access',
          refresh_token: '1//refresh-secret',
          expires_in: 3600,
          scope: `${MEET_READONLY_SCOPE} openid email`,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }
    if (String(url).includes('oauth2/v2/userinfo')) {
      return new Response(JSON.stringify({ email: 'alice@evolvm.tech' }), { status: 200 })
    }
    return new Response('{}', { status: 404 })
  }
  const handler = makeHandler({ fetchImpl, kv, nowSeconds: () => currentSec })
  const token = await signJwt('uid-alice')

  const startRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/start`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnOrigin: ORIGIN }),
    }),
    makeEnv()
  )
  assert.equal(startRes.status, 200)
  const { authUrl } = await startRes.json()
  const state = new URL(authUrl).searchParams.get('state')
  assert.ok(state)

  // Tampered state rejected
  const tamperedRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/callback?code=abc&state=${encodeURIComponent(`${state}x`)}`),
    makeEnv()
  )
  assert.equal(tamperedRes.status, 400)

  // Valid state succeeds and redirects back to Evolvm
  const cbRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/callback?code=valid-code&state=${encodeURIComponent(state)}`),
    makeEnv()
  )
  assert.equal(cbRes.status, 302)
  assert.equal(cbRes.headers.get('location'), `${ORIGIN}/meetings/import?meet_import=connected`)

  // Replay of same state rejected
  const replayRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/callback?code=valid-code&state=${encodeURIComponent(state)}`),
    makeEnv()
  )
  assert.equal(replayRes.status, 400)

  // Expired state rejected
  const startRes2 = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/start`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnOrigin: ORIGIN }),
    }),
    makeEnv()
  )
  const { authUrl: authUrl2 } = await startRes2.json()
  const state2 = new URL(authUrl2).searchParams.get('state')
  currentSec += 700
  const expiredRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/callback?code=valid-code&state=${encodeURIComponent(state2)}`),
    makeEnv()
  )
  assert.equal(expiredRes.status, 400)
  assert.equal((await expiredRes.json()).error.code, 'EXPIRED_OAUTH_STATE')
})

test('handles invalid/expired authorization code and missing Meet scope', async () => {
  const kv = createMemoryKv()
  let mode = 'invalid_grant'
  const fetchImpl = async (url) => {
    if (String(url).includes('oauth2.googleapis.com/token')) {
      if (mode === 'invalid_grant') {
        return new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Code expired' }), { status: 400 })
      }
      return new Response(
        JSON.stringify({
          access_token: 'ya29.access',
          refresh_token: '1//refresh',
          expires_in: 3600,
          scope: 'openid email',
        }),
        { status: 200 }
      )
    }
    return new Response('{}', { status: 404 })
  }
  const handler = makeHandler({ fetchImpl, kv })
  const token = await signJwt('uid-alice')

  const s1 = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/start`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnOrigin: ORIGIN }),
    }),
    makeEnv()
  )
  const state1 = new URL((await s1.json()).authUrl).searchParams.get('state')
  const cb1 = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/callback?code=bad&state=${encodeURIComponent(state1)}`),
    makeEnv()
  )
  assert.equal(cb1.status, 302)
  assert.match(cb1.headers.get('location'), /INVALID_OAUTH_CODE/)

  mode = 'missing_scope'
  const s2 = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/start`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnOrigin: ORIGIN }),
    }),
    makeEnv()
  )
  const state2 = new URL((await s2.json()).authUrl).searchParams.get('state')
  const cb2 = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/callback?code=ok&state=${encodeURIComponent(state2)}`),
    makeEnv()
  )
  assert.equal(cb2.status, 302)
  assert.match(cb2.headers.get('location'), /MISSING_MEET_SCOPE/)
})

test('prevents cross-user access, refreshes expired token, and handles revoked access & disconnect', async () => {
  let nowSec = Math.floor(Date.now() / 1000)
  const kv = createMemoryKv()
  let refreshMode = 'ok'
  let revokedCalled = false

  const fetchImpl = async (url, init = {}) => {
    const u = String(url)
    if (u.includes('oauth2.googleapis.com/token')) {
      const bodyStr = String(init.body || '')
      if (bodyStr.includes('authorization_code')) {
        return new Response(
          JSON.stringify({
            access_token: 'ya29.initial',
            refresh_token: '1//secret-refresh',
            expires_in: 100,
            scope: `${MEET_READONLY_SCOPE} openid email`,
          }),
          { status: 200 }
        )
      }
      if (refreshMode === 'revoked') {
        return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })
      }
      return new Response(
        JSON.stringify({
          access_token: 'ya29.refreshed',
          expires_in: 3600,
        }),
        { status: 200 }
      )
    }
    if (u.includes('oauth2/v2/userinfo')) {
      return new Response(JSON.stringify({ email: 'alice@evolvm.tech' }), { status: 200 })
    }
    if (u.includes('oauth2.googleapis.com/revoke')) {
      revokedCalled = true
      return new Response('', { status: 200 })
    }
    if (u.includes('meet.googleapis.com/v2/conferenceRecords')) {
      assert.equal(init.headers?.Authorization, 'Bearer ya29.refreshed')
      return new Response(JSON.stringify({ conferenceRecords: [] }), { status: 200 })
    }
    return new Response('{}', { status: 404 })
  }

  const handler = makeHandler({ fetchImpl, kv, nowSeconds: () => nowSec })
  const aliceToken = await signJwt('uid-alice')
  const bobToken = await signJwt('uid-bob')

  // Alice connects
  const startRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/start`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnOrigin: ORIGIN }),
    }),
    makeEnv()
  )
  const state = new URL((await startRes.json()).authUrl).searchParams.get('state')
  await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/callback?code=ok&state=${encodeURIComponent(state)}`),
    makeEnv()
  )

  // Alice sees connected (and no tokens leaked!)
  const aliceConnRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/connection`, {
      headers: { Origin: ORIGIN, Authorization: `Bearer ${aliceToken}` },
    }),
    makeEnv()
  )
  const aliceConnBody = await aliceConnRes.text()
  assert.equal(aliceConnRes.status, 200)
  assert.ok(!aliceConnBody.includes('ya29.'))
  assert.ok(!aliceConnBody.includes('1//secret-refresh'))
  assert.equal(JSON.parse(aliceConnBody).googleEmail, 'alice@evolvm.tech')

  // Bob cannot see or use Alice's connection
  const bobConnRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/connection`, {
      headers: { Origin: ORIGIN, Authorization: `Bearer ${bobToken}` },
    }),
    makeEnv()
  )
  assert.equal((await bobConnRes.json()).connected, false)
  const bobConfRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/conferences`, {
      headers: { Origin: ORIGIN, Authorization: `Bearer ${bobToken}` },
    }),
    makeEnv()
  )
  assert.equal(bobConfRes.status, 401)

  // Advance clock past access token expiry -> triggers refresh
  nowSec += 200
  const confRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/conferences`, {
      headers: { Origin: ORIGIN, Authorization: `Bearer ${aliceToken}` },
    }),
    makeEnv()
  )
  assert.equal(confRes.status, 200)

  // Disconnect revokes token and deletes connection
  const discRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/disconnect`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
      body: '{}',
    }),
    makeEnv()
  )
  assert.equal(discRes.status, 200)
  assert.equal(revokedCalled, true)

  // Reconnect then simulate revoked refresh token
  const s2 = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/start`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnOrigin: ORIGIN }),
    }),
    makeEnv()
  )
  const st2 = new URL((await s2.json()).authUrl).searchParams.get('state')
  await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/callback?code=ok&state=${encodeURIComponent(st2)}`),
    makeEnv()
  )
  nowSec += 200
  refreshMode = 'revoked'
  const revokedRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/conferences`, {
      headers: { Origin: ORIGIN, Authorization: `Bearer ${aliceToken}` },
    }),
    makeEnv()
  )
  assert.equal(revokedRes.status, 401)
  assert.equal((await revokedRes.json()).error.code, 'GOOGLE_AUTH_REVOKED')
})

test('discovers conferences, handles missing/delayed transcripts, paginates entries, attributes speakers, and sorts chronologically', async () => {
  const nowSec = Math.floor(Date.now() / 1000)
  const kv = createMemoryKv()
  const fetchImpl = async (url) => {
    const u = String(url)
    if (u.includes('oauth2.googleapis.com/token')) {
      return new Response(
        JSON.stringify({
          access_token: 'ya29.live',
          refresh_token: '1//refresh',
          expires_in: 3600,
          scope: `${MEET_READONLY_SCOPE} openid email`,
        }),
        { status: 200 }
      )
    }
    if (u.includes('oauth2/v2/userinfo')) {
      return new Response(JSON.stringify({ email: 'alice@evolvm.tech' }), { status: 200 })
    }
    if (u.endsWith('/conferenceRecords?pageSize=15')) {
      return new Response(
        JSON.stringify({
          conferenceRecords: [
            { name: 'conferenceRecords/cr-live', startTime: '2026-12-01T10:00:00Z', space: 'spaces/sp-live' }, // ongoing (no endTime)
            { name: 'conferenceRecords/cr-ready', startTime: '2026-12-01T08:00:00Z', endTime: '2026-12-01T09:00:00Z', space: 'spaces/sp-ready' },
            { name: 'conferenceRecords/cr-delay', startTime: '2026-12-01T06:00:00Z', endTime: '2026-12-01T07:00:00Z', space: 'spaces/sp-delay' },
            { name: 'conferenceRecords/cr-none', startTime: '2026-12-01T04:00:00Z', endTime: '2026-12-01T05:00:00Z', space: 'spaces/sp-none' },
          ],
          nextPageToken: 'page-2',
        }),
        { status: 200 }
      )
    }
    if (u.endsWith('/conferenceRecords/cr-ready/transcripts')) {
      return new Response(JSON.stringify({ transcripts: [{ name: 'conferenceRecords/cr-ready/transcripts/tr-1', state: 'FILE_GENERATED' }] }), { status: 200 })
    }
    if (u.endsWith('/conferenceRecords/cr-delay/transcripts')) {
      return new Response(JSON.stringify({ transcripts: [{ name: 'conferenceRecords/cr-delay/transcripts/tr-2', state: 'ENDED' }] }), { status: 200 })
    }
    if (u.endsWith('/conferenceRecords/cr-none/transcripts')) {
      return new Response(JSON.stringify({ transcripts: [] }), { status: 200 })
    }
    if (u.endsWith('/spaces/sp-ready')) {
      return new Response(JSON.stringify({ name: 'spaces/sp-ready', meetingCode: 'abc-defg-hij', meetingUri: 'https://meet.google.com/abc-defg-hij' }), { status: 200 })
    }
    if (u.endsWith('/conferenceRecords/cr-delay/transcripts/tr-2')) {
      return new Response(JSON.stringify({ name: 'conferenceRecords/cr-delay/transcripts/tr-2', state: 'ENDED' }), { status: 200 })
    }
    if (u.endsWith('/conferenceRecords/cr-ready/transcripts/tr-1')) {
      return new Response(
        JSON.stringify({
          name: 'conferenceRecords/cr-ready/transcripts/tr-1',
          state: 'FILE_GENERATED',
          startTime: '2026-12-01T08:00:00Z',
          endTime: '2026-12-01T09:00:00Z',
        }),
        { status: 200 }
      )
    }
    if (u.includes('/conferenceRecords/cr-ready/participants')) {
      return new Response(
        JSON.stringify({
          participants: [
            { name: 'conferenceRecords/cr-ready/participants/p1', signedinUser: { displayName: 'Alice Smith' } },
            { name: 'conferenceRecords/cr-ready/participants/p2', anonymousUser: { displayName: 'Guest Bob' } },
          ],
        }),
        { status: 200 }
      )
    }
    if (u.endsWith('/conferenceRecords/cr-ready/transcripts/tr-1/entries?pageSize=100')) {
      return new Response(
        JSON.stringify({
          transcriptEntries: [
            {
              name: 'e2',
              participant: 'conferenceRecords/cr-ready/participants/p2',
              text: 'I will send the spec by Friday.',
              languageCode: 'en-US',
              startTime: '2026-12-01T08:05:00Z',
              endTime: '2026-12-01T08:05:10Z',
            },
          ],
          nextPageToken: 'entries-p2',
        }),
        { status: 200 }
      )
    }
    if (u.endsWith('/conferenceRecords/cr-ready/transcripts/tr-1/entries?pageSize=100&pageToken=entries-p2')) {
      return new Response(
        JSON.stringify({
          transcriptEntries: [
            {
              name: 'e1',
              participant: 'conferenceRecords/cr-ready/participants/p1',
              text: 'We decided to use Cloudflare Workers.',
              languageCode: 'en-US',
              startTime: '2026-12-01T08:01:00Z',
              endTime: '2026-12-01T08:01:15Z',
            },
          ],
        }),
        { status: 200 }
      )
    }
    return new Response('{}', { status: 404 })
  }

  const handler = makeHandler({ fetchImpl, kv, nowSeconds: () => nowSec })
  const token = await signJwt('uid-alice')

  // Connect
  const s = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/start`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnOrigin: ORIGIN }),
    }),
    makeEnv()
  )
  const st = new URL((await s.json()).authUrl).searchParams.get('state')
  await handler(new Request(`${WORKER_ORIGIN}/api/google-meet/oauth/callback?code=ok&state=${encodeURIComponent(st)}`), makeEnv())

  // List conferences
  const confRes = await handler(
    new Request(`${WORKER_ORIGIN}/api/google-meet/conferences`, {
      headers: { Origin: ORIGIN, Authorization: `Bearer ${token}` },
    }),
    makeEnv()
  )
  assert.equal(confRes.status, 200)
  const confJson = await confRes.json()
  assert.equal(confJson.nextPageToken, 'page-2')
  assert.equal(confJson.conferences.length, 3) // ongoing cr-live filtered out
  assert.equal(confJson.conferences[0].transcriptStatus, 'available')
  assert.equal(confJson.conferences[0].meetingCode, 'abc-defg-hij')
  assert.equal(confJson.conferences[1].transcriptStatus, 'processing')
  assert.equal(confJson.conferences[2].transcriptStatus, 'unavailable')

  // Delayed transcript returns 409
  const delayRes = await handler(
    new Request(
      `${WORKER_ORIGIN}/api/google-meet/transcript?transcriptName=${encodeURIComponent('conferenceRecords/cr-delay/transcripts/tr-2')}`,
      { headers: { Origin: ORIGIN, Authorization: `Bearer ${token}` } }
    ),
    makeEnv()
  )
  assert.equal(delayRes.status, 409)
  assert.equal((await delayRes.json()).error.code, 'TRANSCRIPT_NOT_READY')

  // Ready transcript paginates, resolves speakers, and sorts chronologically
  const trRes = await handler(
    new Request(
      `${WORKER_ORIGIN}/api/google-meet/transcript?transcriptName=${encodeURIComponent('conferenceRecords/cr-ready/transcripts/tr-1')}`,
      { headers: { Origin: ORIGIN, Authorization: `Bearer ${token}` } }
    ),
    makeEnv()
  )
  assert.equal(trRes.status, 200)
  const trJson = await trRes.json()
  assert.equal(trJson.entryCount, 2)
  assert.equal(trJson.languageCode, 'en-US')
  assert.equal(trJson.entries[0].speakerName, 'Alice Smith')
  assert.equal(trJson.entries[1].speakerName, 'Guest Bob')
  assert.match(trJson.formattedTranscript, /^\[08:01:00\] Alice Smith: We decided/)
  assert.match(trJson.formattedTranscript, /\n\[08:05:00\] Guest Bob: I will send/)
})

test('listCompletedConferences propagates 401, 403, 429, and 5xx errors and only treats 404 as missing transcript', async () => {
  const baseRecords = {
    conferenceRecords: [
      {
        name: 'conferenceRecords/cr-1',
        space: 'spaces/sp-1',
        startTime: '2026-12-01T08:00:00Z',
        endTime: '2026-12-01T09:00:00Z',
      },
    ],
  }

  // 404 on /transcripts and /spaces is treated as unavailable transcript, not an error
  const res404 = await listCompletedConferences({
    accessToken: 'tok',
    fetchImpl: async (url) => {
      if (String(url).includes('/conferenceRecords?')) {
        return new Response(JSON.stringify(baseRecords), { status: 200 })
      }
      return new Response(JSON.stringify({ error: { message: 'Not found' } }), { status: 404 })
    },
  })
  assert.equal(res404.conferences.length, 1)
  assert.equal(res404.conferences[0].transcriptStatus, 'unavailable')

  for (const [status, expectedStatus, expectedCode] of [
    [401, 401, 'GOOGLE_AUTH_REVOKED'],
    [403, 403, 'MEET_PERMISSION_DENIED'],
    [429, 429, 'RATE_LIMITED'],
    [503, 502, 'UPSTREAM_ERROR'],
  ]) {
    await assert.rejects(
      () =>
        listCompletedConferences({
          accessToken: 'tok',
          fetchImpl: async (url) => {
            if (String(url).includes('/conferenceRecords?')) {
              return new Response(JSON.stringify(baseRecords), { status: 200 })
            }
            return new Response(JSON.stringify({ error: { message: `Err ${status}` } }), { status })
          },
        }),
      (err) => err instanceof GoogleMeetError && err.status === expectedStatus && err.code === expectedCode
    )
  }
})

test('fetchFullTranscript preserves >50k chars and >400 entries and flags pagination limit truncation', async () => {
  const longEntries = Array.from({ length: 450 }, (_, idx) => ({
    name: `e-${idx}`,
    participant: 'conferenceRecords/cr-long/participants/p1',
    text: `Segment ${idx + 1} ` + 'a'.repeat(120),
    languageCode: 'en-US',
    startTime: `2026-12-01T10:${String(Math.floor(idx / 60)).padStart(2, '0')}:${String(idx % 60).padStart(2, '0')}Z`,
    endTime: `2026-12-01T10:${String(Math.floor(idx / 60)).padStart(2, '0')}:${String(idx % 60).padStart(2, '0')}Z`,
  }))

  const fullResult = await fetchFullTranscript({
    accessToken: 'tok',
    transcriptName: 'conferenceRecords/cr-long/transcripts/tr-long',
    fetchImpl: async (url) => {
      const u = String(url)
      if (u.endsWith('/conferenceRecords/cr-long/transcripts/tr-long')) {
        return new Response(JSON.stringify({ name: 'conferenceRecords/cr-long/transcripts/tr-long', state: 'FILE_GENERATED' }), { status: 200 })
      }
      if (u.includes('/participants')) {
        return new Response(JSON.stringify({
          participants: [{ name: 'conferenceRecords/cr-long/participants/p1', signedinUser: { displayName: 'Alice' } }],
        }), { status: 200 })
      }
      if (u.includes('/entries')) {
        return new Response(JSON.stringify({ transcriptEntries: longEntries }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    },
  })

  assert.equal(fullResult.entryCount, 450)
  assert.ok(fullResult.formattedTranscript.length > 50_000)
  assert.equal(fullResult.truncated, false)
  assert.equal(fullResult.truncationReason, null)

  // Pagination limit reached (> MAX_PAGINATION_PAGES) explicitly flags truncated=true
  let pageCount = 0
  const pagedResult = await fetchFullTranscript({
    accessToken: 'tok',
    transcriptName: 'conferenceRecords/cr-paged/transcripts/tr-paged',
    fetchImpl: async (url) => {
      const u = String(url)
      if (u.endsWith('/conferenceRecords/cr-paged/transcripts/tr-paged')) {
        return new Response(JSON.stringify({ name: 'conferenceRecords/cr-paged/transcripts/tr-paged', state: 'FILE_GENERATED' }), { status: 200 })
      }
      if (u.includes('/participants')) {
        return new Response(JSON.stringify({ participants: [] }), { status: 200 })
      }
      if (u.includes('/entries')) {
        pageCount += 1
        return new Response(
          JSON.stringify({
            transcriptEntries: [
              {
                name: `p-${pageCount}`,
                text: `Page ${pageCount} spoken line`,
                startTime: '2026-12-01T10:00:00Z',
              },
            ],
            nextPageToken: `next-${pageCount}`,
          }),
          { status: 200 }
        )
      }
      return new Response('{}', { status: 404 })
    },
  })

  assert.equal(pageCount, MAX_PAGINATION_PAGES)
  assert.equal(pagedResult.truncated, true)
  assert.equal(pagedResult.truncationReason, 'PAGINATION_LIMIT')
})
