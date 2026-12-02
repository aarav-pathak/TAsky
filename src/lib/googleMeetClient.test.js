import test from 'node:test'
import assert from 'node:assert/strict'
import {
  fetchMeetConferences,
  fetchMeetTranscript,
  getMeetConnectionStatus,
  getWorkerBaseUrl,
  GoogleMeetClientError,
  startMeetOAuth,
} from './googleMeetClient.js'

test('getWorkerBaseUrl strips /api/extract-meeting-outcomes and trailing slash', () => {
  assert.equal(
    getWorkerBaseUrl({ VITE_EVOLVM_AI_URL: 'https://worker.evolvm.tech/api/extract-meeting-outcomes/' }),
    'https://worker.evolvm.tech'
  )
  assert.equal(
    getWorkerBaseUrl({ VITE_EVOLVM_AI_URL: 'http://127.0.0.1:8787/' }),
    'http://127.0.0.1:8787'
  )
  assert.equal(
    getWorkerBaseUrl({ VITE_EVOLVM_AI_URL: 'https://evolvm-ai-api.aaravpathak9984.workers.dev/' }),
    'https://evolvm-ai-api.aaravpathak9984.workers.dev'
  )
  assert.equal(getWorkerBaseUrl({}), '')
})

test('Google Meet client calls authenticated Worker endpoints and maps typed errors', async () => {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    if (url.endsWith('/api/google-meet/connection')) {
      return new Response(JSON.stringify({ connected: true, status: 'connected', googleEmail: 'a@evolvm.tech' }), { status: 200 })
    }
    if (url.endsWith('/api/google-meet/oauth/start')) {
      return new Response(JSON.stringify({ authUrl: 'https://accounts.google.com/o/oauth2/v2/auth?x=1' }), { status: 200 })
    }
    if (url.includes('/api/google-meet/conferences')) {
      return new Response(JSON.stringify({ conferences: [], nextPageToken: null }), { status: 200 })
    }
    if (url.includes('/api/google-meet/transcript')) {
      return new Response(JSON.stringify({ error: { code: 'TRANSCRIPT_NOT_READY', message: 'Still processing' } }), { status: 409 })
    }
    return new Response('{}', { status: 404 })
  }

  const getIdToken = async () => 'firebase-jwt'
  const baseUrl = 'https://worker.evolvm.tech'

  const conn = await getMeetConnectionStatus({ getIdToken, baseUrl, fetchImpl })
  assert.equal(conn.connected, true)
  assert.equal(calls[0].init.headers.Authorization, 'Bearer firebase-jwt')

  const started = await startMeetOAuth({ getIdToken, returnOrigin: 'https://evolvm.tech', baseUrl, fetchImpl })
  assert.match(started.authUrl, /accounts\.google\.com/)

  const confs = await fetchMeetConferences({ getIdToken, pageToken: 'p2', baseUrl, fetchImpl })
  assert.deepEqual(confs, { conferences: [], nextPageToken: null })

  await assert.rejects(
    () => fetchMeetTranscript({ getIdToken, transcriptName: 'conferenceRecords/1/transcripts/2', baseUrl, fetchImpl }),
    (err) => err instanceof GoogleMeetClientError && err.code === 'TRANSCRIPT_NOT_READY' && err.status === 409
  )
})
