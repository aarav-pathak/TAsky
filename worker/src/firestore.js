const FIRESTORE_BASE = 'https://firestore.googleapis.com/v1'
const FIRESTORE_TIMEOUT_MS = 10_000

export class AuthorizationError extends Error {
  constructor(message, status = 403, code = 'FORBIDDEN') {
    super(message)
    this.name = 'AuthorizationError'
    this.status = status
    this.code = code
  }
}

export function decodeFirestoreValue(value) {
  if (!value || typeof value !== 'object') return undefined
  if ('nullValue' in value) return null
  if ('stringValue' in value) return value.stringValue
  if ('booleanValue' in value) return value.booleanValue
  if ('integerValue' in value) return Number(value.integerValue)
  if ('doubleValue' in value) return value.doubleValue
  if ('timestampValue' in value) return value.timestampValue
  if ('referenceValue' in value) return value.referenceValue
  if ('arrayValue' in value) {
    const items = Array.isArray(value.arrayValue?.values) ? value.arrayValue.values : []
    return items.map(decodeFirestoreValue)
  }
  if ('mapValue' in value) {
    return decodeFirestoreFields(value.mapValue?.fields)
  }
  return undefined
}

export function decodeFirestoreFields(fields = {}) {
  const result = {}
  if (!fields || typeof fields !== 'object') return result
  for (const [key, val] of Object.entries(fields)) {
    result[key] = decodeFirestoreValue(val)
  }
  return result
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs = FIRESTORE_TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal })
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new AuthorizationError('Authorization check timed out.', 504, 'UPSTREAM_TIMEOUT')
    }
    throw new AuthorizationError('Could not verify meeting access.', 502, 'UPSTREAM_ERROR')
  } finally {
    clearTimeout(timer)
  }
}

function getFirestoreBaseUrl(env = {}) {
  if (env.ALLOW_FIREBASE_EMULATOR === 'true' && env.ENVIRONMENT !== 'production' && env.FIRESTORE_EMULATOR_HOST) {
    const host = String(env.FIRESTORE_EMULATOR_HOST).replace(/\/+$/, '')
    return `${host.startsWith('http') ? host : `http://${host}`}/v1`
  }
  return FIRESTORE_BASE
}

async function readDocument({ fetchImpl, baseUrl, firebaseProjectId, docPath, idToken }) {
  const url = `${baseUrl}/projects/${encodeURIComponent(firebaseProjectId)}/databases/(default)/documents/${docPath}`
  const response = await fetchWithTimeout(fetchImpl, url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  })

  if (response.status === 401) {
    throw new AuthorizationError('Authentication rejected by Firestore.', 401, 'UNAUTHORIZED')
  }
  if (response.status === 403 || response.status === 404) {
    return null
  }
  if (!response.ok) {
    throw new AuthorizationError('Could not verify meeting access.', 502, 'UPSTREAM_ERROR')
  }

  const doc = await response.json().catch(() => null)
  if (!doc || !doc.fields) return null
  return decodeFirestoreFields(doc.fields)
}

async function readProfileDisplayNames({ fetchImpl, baseUrl, firebaseProjectId, uids, idToken }) {
  const names = new Map()
  if (!uids.length) return names

  const url = `${baseUrl}/projects/${encodeURIComponent(firebaseProjectId)}/databases/(default)/documents:batchGet`
  for (let i = 0; i < uids.length; i += 30) {
    const chunk = uids.slice(i, i + 30)
    const documents = chunk.map(
      (uid) => `projects/${firebaseProjectId}/databases/(default)/documents/public_profiles/${uid}`
    )
    const response = await fetchWithTimeout(fetchImpl, url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ documents }),
    })
    if (!response.ok) continue
    const entries = await response.json().catch(() => [])
    if (!Array.isArray(entries)) continue
    for (const entry of entries) {
      const found = entry?.found
      if (!found?.name || !found?.fields) continue
      const uid = found.name.split('/').pop()
      const data = decodeFirestoreFields(found.fields)
      if (uid && typeof data.displayName === 'string' && data.displayName.trim()) {
        names.set(uid, data.displayName.trim())
      }
    }
  }
  return names
}

function buildAuthoritativeMembers(project, profileNames) {
  if (!project) return []
  const rawMemberProfiles = new Map(
    (Array.isArray(project.members) ? project.members : [])
      .filter((m) => m && typeof m.uid === 'string')
      .map((m) => [m.uid, m])
  )
  const ids = [
    project.leaderId,
    ...(Array.isArray(project.memberIds) ? project.memberIds : []),
  ]
  const uniqueIds = [...new Set(ids.filter((id) => typeof id === 'string' && id && !id.startsWith('pending_')))]
  return uniqueIds.map((id) => {
    const profile = rawMemberProfiles.get(id)
    const publicName = profileNames.get(id)
    const displayName = publicName || profile?.displayName || profile?.name || null
    const email = typeof profile?.email === 'string' && profile.email.trim() ? profile.email.trim() : null
    return {
      id,
      name: displayName || email || id,
      displayName,
      email,
    }
  })
}

function validateMeetingDateTime(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 64) return null
  const parsed = new Date(trimmed)
  return Number.isNaN(parsed.getTime()) ? null : trimmed
}

export async function authorizeMeetingAccess({
  fetchImpl = fetch,
  env = {},
  firebaseProjectId,
  meetingId,
  claimedProjectId = null,
  uid,
  idToken,
}) {
  const baseUrl = getFirestoreBaseUrl(env)
  const meeting = await readDocument({
    fetchImpl,
    baseUrl,
    firebaseProjectId,
    docPath: `meetings/${encodeURIComponent(meetingId)}`,
    idToken,
  })

  if (!meeting) {
    throw new AuthorizationError('Meeting is unavailable or you do not have access.')
  }

  const visibility = meeting.visibility
  const projectId = typeof meeting.projectId === 'string' && meeting.projectId ? meeting.projectId : null

  if (claimedProjectId && projectId !== claimedProjectId) {
    throw new AuthorizationError('Meeting is unavailable or you do not have access.')
  }

  if (visibility === 'private') {
    if (meeting.userId !== uid) {
      throw new AuthorizationError('Meeting is unavailable or you do not have access.')
    }
  } else if (visibility === 'project') {
    if (!projectId) {
      throw new AuthorizationError('Meeting is unavailable or you do not have access.')
    }
  } else {
    throw new AuthorizationError('Meeting is unavailable or you do not have access.')
  }

  let members = []
  if (projectId) {
    const project = await readDocument({
      fetchImpl,
      baseUrl,
      firebaseProjectId,
      docPath: `projects/${encodeURIComponent(projectId)}`,
      idToken,
    })

    if (!project) {
      if (visibility === 'project') {
        throw new AuthorizationError('Meeting is unavailable or you do not have access.')
      }
      return {
        meeting: {
          id: meetingId,
          projectId,
          visibility,
          userId: meeting.userId || null,
          dateTime: validateMeetingDateTime(meeting.dateTime),
        },
        members: [],
      }
    }

    const memberIds = Array.isArray(project.memberIds) ? project.memberIds : []
    const isProjectMember = project.leaderId === uid || memberIds.includes(uid)
    if (visibility === 'project' && !isProjectMember) {
      throw new AuthorizationError('Meeting is unavailable or you do not have access.')
    }

    if (isProjectMember) {
      const uidList = [...new Set([project.leaderId, ...memberIds].filter((id) => typeof id === 'string' && id && !id.startsWith('pending_')))]
      const profileNames = await readProfileDisplayNames({
        fetchImpl,
        baseUrl,
        firebaseProjectId,
        uids: uidList,
        idToken,
      })
      members = buildAuthoritativeMembers(project, profileNames)
    }
  }

  return {
    meeting: {
      id: meetingId,
      projectId,
      visibility,
      userId: meeting.userId || null,
      dateTime: validateMeetingDateTime(meeting.dateTime),
    },
    members,
  }
}
