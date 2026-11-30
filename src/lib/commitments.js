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

export function getCommitmentPulse(commitments, now = Date.now()) {
  return commitments.reduce((pulse, commitment) => {
    if (commitment.deletedAt) return pulse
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
      if (filter === 'archived') return Boolean(commitment.deletedAt)
      if (commitment.deletedAt) return false
      if (filter === 'active' && commitment.status !== 'active') return false
      if (filter === 'dueSoon' && !isCommitmentDueSoon(commitment, now)) return false
      if (filter === 'overdue' && !isCommitmentOverdue(commitment, now)) return false
      if (filter === 'blocked' && commitment.status !== 'blocked') return false
      if (filter === 'completed' && !terminalStatuses.has(commitment.status)) return false
      if (!normalizedSearch) return true
      return [commitment.title, commitment.description, commitment.sourceMeetingTitle, commitment.evidenceQuote]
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
