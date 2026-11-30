import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assertCommitmentRevision,
  commitmentEventId,
  dateEventValue,
  filterAndSortCommitments,
  getCommitmentPulse,
  isCommitmentDueSoon,
  isCommitmentOverdue,
  needsCommitmentReview,
} from './commitments.js'

const now = new Date('2026-11-30T12:00:00.000Z').getTime()
const record = (overrides = {}) => ({
  status: 'active',
  ownerId: 'member-1',
  currentDueAt: new Date(now + 60_000),
  updatedAt: new Date(now),
  ...overrides,
})

test('operation retries reuse deterministic event IDs', () => {
  assert.equal(commitmentEventId('save-123'), commitmentEventId('save-123'))
  assert.notEqual(commitmentEventId('save-123'), commitmentEventId('save-456'))
})

test('stale revisions reject and date event values serialize as ISO strings', () => {
  assert.throws(() => assertCommitmentRevision(3, 2), /changed since you opened it/)
  assert.doesNotThrow(() => assertCommitmentRevision(2, 2))
  assert.equal(dateEventValue(new Date(now)), '2026-11-30T12:00:00.000Z')
  assert.equal(dateEventValue(null), null)
})

test('due-soon window includes exactly three days and excludes dates beyond it', () => {
  assert.equal(isCommitmentDueSoon(record({ currentDueAt: new Date(now + 3 * 24 * 60 * 60 * 1000) }), now), true)
  assert.equal(isCommitmentDueSoon(record({ currentDueAt: new Date(now + 3 * 24 * 60 * 60 * 1000 + 1) }), now), false)
  assert.equal(isCommitmentDueSoon(record({ currentDueAt: new Date(now) }), now), true)
  for (const status of ['active', 'at_risk', 'blocked']) {
    assert.equal(isCommitmentDueSoon(record({ status }), now), true)
  }
})

test('overdue ignores fulfilled, cancelled, and superseded commitments', () => {
  for (const status of ['active', 'at_risk', 'blocked']) {
    assert.equal(isCommitmentOverdue(record({ status, currentDueAt: new Date(now - 1) }), now), true)
  }
  for (const status of ['fulfilled', 'cancelled', 'superseded']) {
    assert.equal(isCommitmentOverdue(record({ status, currentDueAt: new Date(now - 1) }), now), false)
    assert.equal(isCommitmentDueSoon(record({ status }), now), false)
  }
  assert.equal(isCommitmentOverdue(record({ currentDueAt: new Date(now) }), now), false)
})

test('pulse categories can overlap and review flags missing owner or date', () => {
  const pulse = getCommitmentPulse([
    record({ status: 'blocked', currentDueAt: new Date(now - 1) }),
    record({ status: 'at_risk' }),
    record({ status: 'active', ownerId: null, currentDueAt: null }),
    record({ status: 'fulfilled', currentDueAt: new Date(now - 1) }),
  ], now)
  assert.deepEqual(pulse, { active: 1, atRisk: 1, dueSoon: 1, overdue: 1, blocked: 1, reviewNeeded: 1 })
  assert.equal(needsCommitmentReview(record({ ownerId: null })), true)
})

test('archived commitments are excluded from pulse and normal filters', () => {
  const archived = record({ deletedAt: new Date(now) })
  assert.deepEqual(getCommitmentPulse([archived], now), { active: 0, atRisk: 0, dueSoon: 0, overdue: 0, blocked: 0, reviewNeeded: 0 })
  assert.deepEqual(filterAndSortCommitments([archived], 'all', '', now), [])
  assert.deepEqual(filterAndSortCommitments([archived], 'archived', '', now), [archived])
})

test('completed filter includes fulfilled, cancelled, and superseded; missing due dates sort last', () => {
  const list = [
    record({ title: 'No date', currentDueAt: null, updatedAt: new Date(now + 5) }),
    record({ title: 'Later', currentDueAt: new Date(now + 200), updatedAt: new Date(now) }),
    record({ title: 'Soon', currentDueAt: new Date(now + 100), updatedAt: new Date(now) }),
    record({ title: 'Fulfilled', status: 'fulfilled' }),
    record({ title: 'Cancelled', status: 'cancelled' }),
    record({ title: 'Superseded', status: 'superseded' }),
  ]
  assert.equal(filterAndSortCommitments(list, 'all', '', now).at(-1).title, 'No date')
  assert.deepEqual(filterAndSortCommitments(list, 'completed', '', now).map((item) => item.title), ['Fulfilled', 'Cancelled', 'Superseded'])
})
