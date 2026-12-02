import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveOwnerForCommitment } from './meetingOutcomeExtraction.js'
import {
  assertCommitmentRevision,
  buildProjectMembers,
  commitmentEventId,
  commitmentTransitionEventId,
  dateEventValue,
  filterAndSortCommitments,
  getCommitmentPulse,
  isTaskCommitmentLinkValid,
  isCommitmentArchived,
  isCommitmentDueSoon,
  isCommitmentOverdue,
  needsCommitmentReview,
  planCommitmentArchiveMigration,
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

test('transition event IDs are deterministic, bounded, and valid Firestore IDs', () => {
  const id1 = commitmentTransitionEventId('commit-1', 'archived', 3)
  const id2 = commitmentTransitionEventId('commit-1', 'archived', 3)
  const restored = commitmentTransitionEventId('commit-1', 'restored', 3)
  const nextRev = commitmentTransitionEventId('commit-1', 'archived', 4)
  const longId = commitmentTransitionEventId('x'.repeat(2000), 'archived', 1)

  assert.equal(id1, id2)
  assert.notEqual(id1, restored)
  assert.notEqual(id1, nextRev)
  assert.ok(!id1.includes('/'))
  assert.ok(longId.length < 100)
})

test('archive migration plan handles legacy active, legacy archived, and already-migrated records idempotently', () => {
  assert.deepEqual(planCommitmentArchiveMigration({ title: 'Legacy active' }), { action: 'update', isArchived: false })
  assert.deepEqual(planCommitmentArchiveMigration({ title: 'Legacy archived', deletedAt: new Date(now), deletedBy: 'u1' }), { action: 'update', isArchived: true })
  assert.deepEqual(planCommitmentArchiveMigration({ isArchived: false, deletedAt: null }), { action: 'skip', isArchived: false })
  assert.deepEqual(planCommitmentArchiveMigration({ isArchived: true, deletedAt: new Date(now) }), { action: 'skip', isArchived: true })
})

test('isCommitmentArchived respects canonical isArchived field and legacy deletedAt', () => {
  assert.equal(isCommitmentArchived({ isArchived: true, deletedAt: null }), true)
  assert.equal(isCommitmentArchived({ isArchived: false, deletedAt: null }), false)
  assert.equal(isCommitmentArchived({ deletedAt: new Date(now) }), true)
  assert.equal(isCommitmentArchived({}), false)
})


// --- Phase B: Owner resolution unit tests ---
const projectMembers = [
  { id: 'uid-alice', name: 'Alice', displayName: 'Alice Smith' },
  { id: 'uid-bob',   name: 'Bob',   displayName: 'Bob Jones' },
]

test('resolves exact display-name match to member UID', () => {
  const result = resolveOwnerForCommitment({ ownerName: 'Alice' }, projectMembers)
  assert.deepEqual(result, { status: 'matched', uid: 'uid-alice' })
})

test('resolution is case-insensitive and trims whitespace', () => {
  assert.deepEqual(resolveOwnerForCommitment({ ownerName: '  alice  ' }, projectMembers), { status: 'matched', uid: 'uid-alice' })
  assert.deepEqual(resolveOwnerForCommitment({ ownerName: 'ALICE' },     projectMembers), { status: 'matched', uid: 'uid-alice' })
})

test('returns unresolved when name is not in members list', () => {
  const result = resolveOwnerForCommitment({ ownerName: 'Priya' }, projectMembers)
  assert.deepEqual(result, { status: 'unresolved', uid: null })
})

test('returns ambiguous when two members share the same first name', () => {
  const ambiguous = [
    { id: 'uid-alice-a', name: 'Alice' },
    { id: 'uid-alice-b', name: 'Alice' },
  ]
  const result = resolveOwnerForCommitment({ ownerName: 'Alice' }, ambiguous)
  assert.deepEqual(result, { status: 'ambiguous', uid: null })
})

test('returns none when item has no ownerName and no ownerId', () => {
  assert.deepEqual(resolveOwnerForCommitment({},                        projectMembers), { status: 'none', uid: null })
  assert.deepEqual(resolveOwnerForCommitment({ ownerName: '' },         projectMembers), { status: 'none', uid: null })
  assert.deepEqual(resolveOwnerForCommitment({ ownerName: null },       projectMembers), { status: 'none', uid: null })
})

test('returns matched directly when ownerId is already set and member exists', () => {
  const result = resolveOwnerForCommitment({ ownerId: 'uid-bob', ownerName: 'Bob' }, projectMembers)
  assert.deepEqual(result, { status: 'matched', uid: 'uid-bob' })
})

test('returns invalid when stored ownerId is not in the members array', () => {
  const result = resolveOwnerForCommitment({ ownerId: 'uid-removed' }, projectMembers)
  assert.deepEqual(result, { status: 'invalid', uid: 'uid-removed' })
})

test('wrong-project member (empty members list) returns unresolved, never matched', () => {
  const result = resolveOwnerForCommitment({ ownerName: 'Alice' }, [])
  assert.deepEqual(result, { status: 'unresolved', uid: null })
})

test('resolution does not mutate the extraction item', () => {
  const item = { ownerName: 'Alice', ownerId: null }
  resolveOwnerForCommitment(item, projectMembers)
  assert.equal(item.ownerId, null)  // unchanged
})

// --- Explicitly unassigned state ---
test('returns unassigned when ownerExplicitlyUnassigned is true and ownerId is null', () => {
  const result = resolveOwnerForCommitment({ ownerExplicitlyUnassigned: true }, projectMembers)
  assert.deepEqual(result, { status: 'unassigned', uid: null })
})

test('explicitly unassigned is distinct from no owner stated (none)', () => {
  const none = resolveOwnerForCommitment({}, projectMembers)
  const unassigned = resolveOwnerForCommitment({ ownerExplicitlyUnassigned: true }, projectMembers)
  assert.notEqual(none.status, unassigned.status)
  assert.equal(none.status, 'none')
  assert.equal(unassigned.status, 'unassigned')
})

test('stored ownerId wins over ownerExplicitlyUnassigned when uid is in members', () => {
  const result = resolveOwnerForCommitment({ ownerId: 'uid-alice', ownerExplicitlyUnassigned: true }, projectMembers)
  assert.deepEqual(result, { status: 'matched', uid: 'uid-alice' })
})

test('buildProjectMembers hydrates displayName from public profiles map', () => {
  const proj = { leaderId: 'uid-lead', memberIds: ['uid-alice'], members: [{ uid: 'uid-alice', email: 'alice@e.com' }] }
  const byUid = { 'uid-alice': { displayName: 'Alice Smith' }, 'uid-lead': { displayName: 'Lead User' } }
  const result = buildProjectMembers(proj, byUid)
  assert.equal(result.find((m) => m.id === 'uid-alice')?.name, 'Alice Smith')
  assert.equal(result.find((m) => m.id === 'uid-alice')?.email, 'alice@e.com')
  assert.equal(result.find((m) => m.id === 'uid-lead')?.name, 'Lead User')
})

test('resolves first-name and email-prefix matches when unambiguous and rejects duplicates/admin', () => {
  const hydrated = buildProjectMembers(
    {
      leaderId: 'uid-alice',
      memberIds: ['uid-bob', 'uid-no-profile'],
      members: [
        { uid: 'uid-alice', email: 'alice@evolvm.tech' },
        { uid: 'uid-bob', email: 'bob@evolvm.tech' },
        { uid: 'uid-no-profile', email: 'zack@evolvm.tech' },
      ],
    },
    {
      'uid-alice': { displayName: 'Alice Chen' },
      'uid-bob': { displayName: 'Bob Patel' },
    }
  )
  assert.deepEqual(resolveOwnerForCommitment({ ownerName: 'bob' }, hydrated), { status: 'matched', uid: 'uid-bob' })
  assert.deepEqual(resolveOwnerForCommitment({ ownerName: 'ALICE' }, hydrated), { status: 'matched', uid: 'uid-alice' })
  assert.deepEqual(resolveOwnerForCommitment({ ownerName: 'Zack' }, hydrated), { status: 'matched', uid: 'uid-no-profile' })
  assert.deepEqual(resolveOwnerForCommitment({ ownerId: 'admin', ownerName: 'admin' }, hydrated), { status: 'invalid', uid: 'admin' })

  const dupes = [
    { id: 'uid-a1', name: 'Alice Chen' },
    { id: 'uid-a2', name: 'Alice Wong' },
  ]
  assert.deepEqual(resolveOwnerForCommitment({ ownerName: 'Alice' }, dupes), { status: 'ambiguous', uid: null })
})

test('task-to-commitment lookup requires matching stable IDs and project IDs', () => {
  const task = { id: 'task-1', projectId: 'project-a' }
  const commitment = { id: 'commitment-1', projectId: 'project-a', linkedTaskId: 'task-1' }

  assert.equal(isTaskCommitmentLinkValid(task, commitment), true)
  assert.equal(isTaskCommitmentLinkValid({ ...task, projectId: 'project-b' }, commitment), false)
  assert.equal(isTaskCommitmentLinkValid(task, { ...commitment, linkedTaskId: 'task-2' }), false)
  assert.equal(isTaskCommitmentLinkValid(task, { ...commitment, id: '' }), false)
})
