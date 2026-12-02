const MEET_API_BASE = 'https://meet.googleapis.com/v2'
const MEET_TIMEOUT_MS = 10_000
export const MAX_PAGINATION_PAGES = 50
export const MAX_MEET_TRANSCRIPT_CHARS = 500_000
const CONFERENCE_NAME_RE = /^conferenceRecords\/[A-Za-z0-9._-]+$/
const TRANSCRIPT_NAME_RE = /^(conferenceRecords\/[A-Za-z0-9._-]+)\/transcripts\/[A-Za-z0-9._-]+$/

export class GoogleMeetError extends Error {
  constructor(message, status = 502, code = 'GOOGLE_MEET_ERROR') {
    super(message)
    this.name = 'GoogleMeetError'
    this.status = status
    this.code = code
  }
}

async function meetFetchJson({ fetchImpl = fetch, accessToken, path }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), MEET_TIMEOUT_MS)
  let response
  try {
    response = await fetchImpl(`${MEET_API_BASE}/${path}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    })
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new GoogleMeetError('Google Meet API request timed out.', 504, 'UPSTREAM_TIMEOUT')
    }
    throw new GoogleMeetError('Could not reach Google Meet API.', 502, 'UPSTREAM_ERROR')
  } finally {
    clearTimeout(timer)
  }

  const data = await response.json().catch(() => null)
  if (response.status === 401) {
    throw new GoogleMeetError('Google Meet authorization expired or revoked. Please reconnect.', 401, 'GOOGLE_AUTH_REVOKED')
  }
  if (response.status === 403) {
    throw new GoogleMeetError(
      data?.error?.message || 'Google Meet permission denied for this resource.',
      403,
      'MEET_PERMISSION_DENIED'
    )
  }
  if (response.status === 404) {
    throw new GoogleMeetError('Requested Google Meet resource was not found.', 404, 'MEET_NOT_FOUND')
  }
  if (response.status === 429) {
    throw new GoogleMeetError('Google Meet API rate limit reached. Please retry shortly.', 429, 'RATE_LIMITED')
  }
  if (!response.ok || !data) {
    throw new GoogleMeetError(
      data?.error?.message || 'Google Meet API returned an error.',
      502,
      'UPSTREAM_ERROR'
    )
  }
  return data
}

function deriveTranscriptAvailability(transcripts = []) {
  if (!Array.isArray(transcripts) || transcripts.length === 0) {
    return { status: 'unavailable', transcript: null }
  }
  const generated = transcripts.find((t) => t?.state === 'FILE_GENERATED')
  if (generated) {
    return { status: 'available', transcript: generated }
  }
  const processing = transcripts.find((t) => t?.state === 'STARTED' || t?.state === 'ENDED')
  if (processing) {
    return { status: 'processing', transcript: processing }
  }
  return { status: 'unavailable', transcript: transcripts[0] || null }
}

function extractMeetingCodeFromSpace(spaceData, spaceName) {
  if (spaceData?.meetingCode) return spaceData.meetingCode
  if (typeof spaceData?.meetingUri === 'string') {
    const match = spaceData.meetingUri.match(/meet\.google\.com\/([a-z0-9-]+)/i)
    if (match) return match[1]
  }
  if (typeof spaceName === 'string' && spaceName.startsWith('spaces/')) {
    return spaceName.slice('spaces/'.length)
  }
  return null
}

export async function listCompletedConferences({
  fetchImpl = fetch,
  accessToken,
  pageToken = '',
  pageSize = 15,
}) {
  const boundedPageSize = Math.min(25, Math.max(1, Number(pageSize) || 15))
  const params = new URLSearchParams({ pageSize: String(boundedPageSize) })
  if (pageToken) params.set('pageToken', pageToken)

  const listData = await meetFetchJson({
    fetchImpl,
    accessToken,
    path: `conferenceRecords?${params.toString()}`,
  })

  const records = Array.isArray(listData.conferenceRecords) ? listData.conferenceRecords : []
  const completed = records.filter((rec) => rec && CONFERENCE_NAME_RE.test(rec.name || '') && Boolean(rec.endTime))

  const enriched = await Promise.all(
    completed.map(async (rec) => {
      let transcripts = []
      try {
        const tData = await meetFetchJson({
          fetchImpl,
          accessToken,
          path: `${rec.name}/transcripts`,
        })
        transcripts = Array.isArray(tData.transcripts) ? tData.transcripts : []
      } catch (err) {
        if (err instanceof GoogleMeetError && err.status === 404) {
          transcripts = []
        } else {
          throw err
        }
      }

      let spaceData = null
      if (rec.space && /^spaces\/[A-Za-z0-9._-]+$/.test(rec.space)) {
        try {
          spaceData = await meetFetchJson({
            fetchImpl,
            accessToken,
            path: rec.space,
          })
        } catch (err) {
          if (err instanceof GoogleMeetError && err.status === 404) {
            spaceData = null
          } else {
            throw err
          }
        }
      }

      const { status: transcriptStatus, transcript } = deriveTranscriptAvailability(transcripts)
      const meetingCode = extractMeetingCodeFromSpace(spaceData, rec.space)

      return {
        conferenceRecordName: rec.name,
        spaceName: rec.space || null,
        meetingCode,
        meetingUri: spaceData?.meetingUri || (meetingCode ? `https://meet.google.com/${meetingCode}` : null),
        startTime: rec.startTime || null,
        endTime: rec.endTime || null,
        transcriptStatus,
        transcriptName: transcript?.name || null,
        transcriptState: transcript?.state || null,
      }
    })
  )

  return {
    conferences: enriched,
    nextPageToken: listData.nextPageToken || null,
  }
}

async function listAllParticipants({ fetchImpl, accessToken, conferenceRecordName }) {
  const speakerMap = new Map()
  let pageToken = ''
  for (let page = 0; page < MAX_PAGINATION_PAGES; page += 1) {
    const params = new URLSearchParams({ pageSize: '100' })
    if (pageToken) params.set('pageToken', pageToken)
    const data = await meetFetchJson({
      fetchImpl,
      accessToken,
      path: `${conferenceRecordName}/participants?${params.toString()}`,
    })
    const participants = Array.isArray(data.participants) ? data.participants : []
    for (const p of participants) {
      if (!p?.name) continue
      const displayName =
        p.signedinUser?.displayName ||
        p.anonymousUser?.displayName ||
        p.phoneUser?.displayName ||
        null
      if (displayName && String(displayName).trim()) {
        speakerMap.set(p.name, String(displayName).trim())
      }
    }
    if (!data.nextPageToken) break
    pageToken = data.nextPageToken
  }
  return speakerMap
}

function formatEntryTime(isoString) {
  if (!isoString || typeof isoString !== 'string') return '00:00:00'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return '00:00:00'
  return date.toISOString().slice(11, 19)
}

export function formatTranscriptEntries(entries = [], maxChars = MAX_MEET_TRANSCRIPT_CHARS) {
  const lines = []
  let totalLength = 0
  let truncated = false

  for (const entry of entries) {
    const line = `[${formatEntryTime(entry.startTime)}] ${entry.speakerName}: ${entry.text}`
    const nextLength = totalLength + (lines.length > 0 ? 1 : 0) + line.length
    if (nextLength > maxChars) {
      truncated = true
      break
    }
    lines.push(line)
    totalLength = nextLength
  }

  return {
    formattedTranscript: lines.join('\n'),
    truncated,
  }
}

export async function fetchFullTranscript({
  fetchImpl = fetch,
  accessToken,
  transcriptName,
}) {
  const match = String(transcriptName || '').match(TRANSCRIPT_NAME_RE)
  if (!match) {
    throw new GoogleMeetError('Invalid Google Meet transcript identifier.', 400, 'INVALID_TRANSCRIPT_NAME')
  }
  const conferenceRecordName = match[1]

  const transcriptMeta = await meetFetchJson({
    fetchImpl,
    accessToken,
    path: transcriptName,
  })

  if (transcriptMeta.state === 'STARTED' || transcriptMeta.state === 'ENDED') {
    throw new GoogleMeetError(
      'Transcript is still being generated by Google Meet. Please check again in a few minutes.',
      409,
      'TRANSCRIPT_NOT_READY'
    )
  }
  if (transcriptMeta.state !== 'FILE_GENERATED') {
    throw new GoogleMeetError(
      'Transcript file is unavailable for this meeting.',
      404,
      'TRANSCRIPT_UNAVAILABLE'
    )
  }

  const [speakerMap, entriesResult] = await Promise.all([
    listAllParticipants({ fetchImpl, accessToken, conferenceRecordName }).catch((err) => {
      if (err instanceof GoogleMeetError && err.status === 404) return new Map()
      throw err
    }),
    (async () => {
      const all = []
      let pageToken = ''
      let paginationTruncated = false
      for (let page = 0; page < MAX_PAGINATION_PAGES; page += 1) {
        const params = new URLSearchParams({ pageSize: '100' })
        if (pageToken) params.set('pageToken', pageToken)
        const data = await meetFetchJson({
          fetchImpl,
          accessToken,
          path: `${transcriptName}/entries?${params.toString()}`,
        })
        const items = Array.isArray(data.transcriptEntries) ? data.transcriptEntries : []
        all.push(...items)
        if (!data.nextPageToken) break
        pageToken = data.nextPageToken
        if (page === MAX_PAGINATION_PAGES - 1) {
          paginationTruncated = true
        }
      }
      return { all, paginationTruncated }
    })(),
  ])
  const { all: rawEntries, paginationTruncated } = entriesResult

  const normalized = rawEntries
    .map((entry, index) => {
      const startMs = entry.startTime ? Date.parse(entry.startTime) : NaN
      const participantRef = typeof entry.participant === 'string' ? entry.participant : null
      const speakerName = (participantRef && speakerMap.get(participantRef)) || 'Unknown speaker'
      const text = String(entry.text || '').replace(/\s+/g, ' ').trim()
      return {
        index,
        startMs: Number.isNaN(startMs) ? index : startMs,
        name: entry.name || null,
        participant: participantRef,
        speakerName,
        text,
        languageCode: entry.languageCode || null,
        startTime: entry.startTime || null,
        endTime: entry.endTime || null,
      }
    })
    .filter((entry) => entry.text.length > 0)
    .sort((a, b) => (a.startMs !== b.startMs ? a.startMs - b.startMs : a.index - b.index))
    .map((entry) => ({
      name: entry.name,
      participant: entry.participant,
      speakerName: entry.speakerName,
      text: entry.text,
      languageCode: entry.languageCode,
      startTime: entry.startTime,
      endTime: entry.endTime,
    }))

  const languageCode = normalized.find((e) => e.languageCode)?.languageCode || null
  const { formattedTranscript, truncated: charTruncated } = formatTranscriptEntries(normalized)
  const truncated = paginationTruncated || charTruncated
  const truncationReason = paginationTruncated
    ? 'PAGINATION_LIMIT'
    : (charTruncated ? 'MAX_CHARS_LIMIT' : null)

  return {
    conferenceRecordName,
    transcriptName: transcriptMeta.name || transcriptName,
    startTime: transcriptMeta.startTime || null,
    endTime: transcriptMeta.endTime || null,
    languageCode,
    entryCount: normalized.length,
    entries: normalized,
    formattedTranscript,
    truncated,
    truncationReason,
  }
}
