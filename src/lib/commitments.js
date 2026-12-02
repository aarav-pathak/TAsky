export const COMMITMENT_STATUSES = [
  'active',
  'at_risk',
  'blocked',
  'fulfilled',
  'cancelled',
  'superseded',
]

const terminalStatuses = new Set(['fulfilled', 'cancelled', 'superseded'])
const dueSoonStatuses = new Set(['active', 'at_risk', 'blocked'])
const dueSoonWindowMs = 3 * 24 * 60 * 60 * 1000

export function dateMillis(value) {
  if (!value) return null
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (value instanceof Date) return value.getTime()
  const parsed = new Date(value).getTime()
  return Number.isNaN(parsed) ? null : parsed
}

export function commitmentEventId(operationId) {
  return `op_${operationId}`
}

function stableHash64(input) {
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b) >>> 0
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`
}

export function commitmentTransitionEventId(commitmentId, action, expectedRevision) {
  if (action !== 'archived' && action !== 'restored') {
    throw new Error(`Unsupported transition action: ${action}`)
  }
  const rev = Number.isInteger(expectedRevision) ? expectedRevision : 0
  return `op_${action}_r${rev}_${stableHash64(`${commitmentId}\0${action}\0${rev}`)}`
}

export function buildProjectMembers(project, profilesByUid = {}) {
  const profiles = new Map((project?.members || []).filter((m) => m.uid).map((m) => [m.uid, m]))
  const ids = [project?.leaderId, ...(project?.memberIds || [])]
  return [...new Set(ids.filter((id) => id && !id.startsWith('pending_')))].map((id) => {
    const member = profiles.get(id)
    const pub = profilesByUid[id]
    const displayName = pub?.displayName || member?.displayName || member?.name || null
    const email = member?.email || pub?.email || null
    return {
      id,
      name: displayName || email || id,
      displayName,
      email,
    }
  })
}

export function isCommitmentArchived(commitment) {
  return commitment?.isArchived === true || Boolean(commitment?.deletedAt)
}

export function planCommitmentArchiveMigration(data) {
  const archived = Boolean(data?.deletedAt)
  if (data?.isArchived === archived) {
    return { action: 'skip', isArchived: archived }
  }
  return { action: 'update', isArchived: archived }
}

export function dateEventValue(value) {
  const millis = dateMillis(value)
  return millis === null ? null : new Date(millis).toISOString()
}

export function assertCommitmentRevision(actual, expected) {
  if (actual !== expected) throw new Error('This commitment changed since you opened it. Reload it and try again.')
}

export function isCommitmentOverdue(commitment, now = Date.now()) {
  const dueAt = dateMillis(commitment.currentDueAt)
  return dueAt !== null && dueAt < now && !terminalStatuses.has(commitment.status)
}

export function isCommitmentDueSoon(commitment, now = Date.now()) {
  const dueAt = dateMillis(commitment.currentDueAt)
  return dueAt !== null && dueAt >= now && dueAt <= now + dueSoonWindowMs && dueSoonStatuses.has(commitment.status)
}

export function needsCommitmentReview(commitment) {
  return commitment.reviewRequired === true || !commitment.ownerId || dateMillis(commitment.currentDueAt) === null
}

export function isTaskCommitmentLinkValid(task, commitment) {
  return Boolean(
    task?.id &&
    task.projectId &&
    commitment?.id &&
    task.projectId === commitment.projectId &&
    commitment.linkedTaskId === task.id
  )
}

export function getCommitmentPulse(commitments, now = Date.now()) {
  return commitments.reduce((pulse, commitment) => {
    if (isCommitmentArchived(commitment)) return pulse
    if (commitment.status === 'active') pulse.active++
    if (commitment.status === 'at_risk') pulse.atRisk++
    if (isCommitmentDueSoon(commitment, now)) pulse.dueSoon++
    if (isCommitmentOverdue(commitment, now)) pulse.overdue++
    if (commitment.status === 'blocked') pulse.blocked++
    if (needsCommitmentReview(commitment)) pulse.reviewNeeded++
    return pulse
  }, { active: 0, atRisk: 0, dueSoon: 0, overdue: 0, blocked: 0, reviewNeeded: 0 })
}

export function filterAndSortCommitments(commitments, filter, search, now = Date.now()) {
  const normalizedSearch = search.trim().toLowerCase()
  return commitments
    .filter((commitment) => {
      const archived = isCommitmentArchived(commitment)
      if (filter === 'archived') return archived
      if (archived) return false
      if (filter === 'active' && commitment.status !== 'active') return false
      if (filter === 'dueSoon' && !isCommitmentDueSoon(commitment, now)) return false
      if (filter === 'overdue' && !isCommitmentOverdue(commitment, now)) return false
      if (filter === 'blocked' && commitment.status !== 'blocked') return false
      if (filter === 'completed' && !terminalStatuses.has(commitment.status)) return false
      if (!normalizedSearch) return true
      return [
        commitment.title,
        commitment.description,
        commitment.sourceMeetingId ? null : commitment.sourceMeetingTitle,
        commitment.sourceMeetingId ? null : commitment.evidenceQuote,
      ]
        .some((value) => String(value || '').toLowerCase().includes(normalizedSearch))
    })
    .sort((a, b) => {
      const dueA = dateMillis(a.currentDueAt) ?? Number.POSITIVE_INFINITY
      const dueB = dateMillis(b.currentDueAt) ?? Number.POSITIVE_INFINITY
      return dueA - dueB || (dateMillis(b.updatedAt) ?? 0) - (dateMillis(a.updatedAt) ?? 0)
    })
}

export function commitmentEventType(changes, previousStatus, nextStatus) {
  if (changes.length !== 1) return 'edited'
  const field = changes[0].field
  if (field === 'ownerId') return 'owner_changed'
  if (field === 'currentDueAt') return 'due_date_changed'
  if (field === 'linkedTaskId') return 'task_linked'
  if (field === 'status') {
    if (nextStatus === 'fulfilled') return 'fulfilled'
    if (nextStatus === 'cancelled') return 'cancelled'
    if (nextStatus === 'superseded') return 'superseded'
    if (terminalStatuses.has(previousStatus)) return 'reopened'
    return 'status_changed'
  }
  return 'edited'
}
