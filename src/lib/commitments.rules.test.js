import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore'
import { commitmentEventId, commitmentTransitionEventId } from './commitments.js'
import { fetchArchivedCommitmentsPage, fetchCommitmentEventsPage, fetchTaskCommitment, mergeUniqueById, saveCommitmentAtomically, transitionCommitmentArchiveAtomically } from './commitmentWrites.js'

const projectId = 'evolvm-commitment-rules-test'
const testEnv = await initializeTestEnvironment({
  projectId,
  firestore: { rules: await readFile('firestore.rules', 'utf8') },
})

before(async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await setDoc(doc(db, 'projects', 'project-a'), { leaderId: 'leader', memberIds: ['member', 'member-two'] })
    await setDoc(doc(db, 'projects', 'project-b'), { leaderId: 'other-leader', memberIds: ['other-member'] })
    await setDoc(doc(db, 'tasks', 'task-a'), { projectId: 'project-a', userId: 'leader' })
    await setDoc(doc(db, 'tasks', 'task-b'), { projectId: 'project-b', userId: 'other-member' })
  })
})

after(async () => testEnv.cleanup())

function createBatch(db, { project = 'project-a', id, actor = 'member', ownerId = 'member', taskId = null, createTask = false, noDueDate = false }) {
  const commitmentRef = doc(db, 'projects', project, 'commitments', id)
  const eventRef = doc(collection(db, 'projects', project, 'commitments', id, 'events'))
  const batch = writeBatch(db)
  if (createTask) batch.set(doc(db, 'tasks', taskId), { title: 'Deliver project brief', description: '', completed: false, userId: actor, createdBy: actor, projectId: project, createdAt: serverTimestamp() })
  batch.set(commitmentRef, {
    projectId: project,
    title: 'Deliver project brief',
    description: '',
    status: 'active',
    ownerId,
    originalDueAt: noDueDate ? null : Timestamp.fromDate(new Date('2026-12-10T10:00:00Z')),
    currentDueAt: noDueDate ? null : Timestamp.fromDate(new Date('2026-12-10T10:00:00Z')),
    linkedTaskId: taskId,
    sourceMeetingTitle: null,
    evidenceQuote: null,
    evidenceTimestamp: null,
    reviewRequired: false,
    createdBy: actor,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
    revision: 1,
    isArchived: false,
    deletedAt: null,
    deletedBy: null,
    lastEventId: eventRef.id,
  })
  batch.set(eventRef, {
    commitmentId: id,
    projectId: project,
    type: 'created',
    actorId: actor,
    createdAt: serverTimestamp(),
    changeSetId: eventRef.id,
  })
  return { batch, commitmentRef, eventRef }
}

test('project member can create commitment, history, and linked task atomically', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  const commitmentRef = doc(db, 'projects', 'project-a', 'commitments', 'member-create')
  const eventRef = doc(collection(db, 'projects', 'project-a', 'commitments', 'member-create', 'events'))
  const taskRef = doc(db, 'tasks', 'created-task')
  await assertSucceeds(saveCommitmentAtomically(db, {
    commitmentRef,
    eventRef,
    taskRef,
    taskData: { title: 'Deliver project brief', description: '', completed: false, userId: 'member', createdBy: 'member', projectId: 'project-a', createdAt: serverTimestamp() },
    commitmentData: {
      projectId: 'project-a', title: 'Deliver project brief', description: '', status: 'active', ownerId: 'member',
      originalDueAt: Timestamp.fromDate(new Date('2026-12-10T10:00:00Z')),
      currentDueAt: Timestamp.fromDate(new Date('2026-12-10T10:00:00Z')),
      linkedTaskId: taskRef.id, sourceMeetingTitle: null, evidenceQuote: null, evidenceTimestamp: null,
      reviewRequired: false, createdBy: 'member', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      schemaVersion: 1, revision: 1, isArchived: false, deletedAt: null, deletedBy: null, lastEventId: eventRef.id,
    },
    eventData: { commitmentId: 'member-create', projectId: 'project-a', type: 'created', actorId: 'member', createdAt: serverTimestamp(), changeSetId: eventRef.id },
  }))
  assert.equal((await getDoc(commitmentRef)).data().linkedTaskId, 'created-task')
  assert.equal((await getDoc(eventRef)).data().type, 'created')
  assert.equal((await getDoc(taskRef)).exists(), true)
  const commitment = (await getDoc(commitmentRef)).data()
  assert.equal(commitment.ownerId, 'member')
  assert.equal(commitment.currentDueAt.toMillis(), commitment.originalDueAt.toMillis())
})

test('retry reuses operation event and task IDs without duplicate writes', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  const { batch, commitmentRef } = createBatch(db, { id: 'retry-safe' })
  await assertSucceeds(batch.commit())
  const operationId = 'retry-operation-1'
  const eventRef = doc(db, 'projects', 'project-a', 'commitments', 'retry-safe', 'events', commitmentEventId(operationId))
  const taskRef = doc(db, 'tasks', `task_${operationId}`)
  const expectedRevision = (await getDoc(commitmentRef)).data().revision
  const operation = () => saveCommitmentAtomically(db, {
    commitmentRef,
    eventRef,
    taskRef,
    taskData: { title: 'Retry-safe task', description: '', completed: false, userId: 'member', createdBy: 'member', projectId: 'project-a', createdAt: serverTimestamp() },
    commitmentData: { linkedTaskId: taskRef.id, revision: expectedRevision + 1, updatedAt: serverTimestamp(), lastEventId: eventRef.id },
    eventData: { commitmentId: 'retry-safe', projectId: 'project-a', type: 'task_linked', actorId: 'member', createdAt: serverTimestamp(), changeSetId: eventRef.id },
    expectedRevision,
  })
  await assertSucceeds(operation())
  await assertSucceeds(operation())
  assert.equal((await getDocs(collection(db, 'projects', 'project-a', 'commitments', 'retry-safe', 'events'))).size, 2)
  assert.equal((await getDocs(query(collection(db, 'tasks'), where('projectId', '==', 'project-a')))).size, 3)
})

test('stale editor transaction rejects after another editor saves', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  const { batch, commitmentRef } = createBatch(db, { id: 'concurrent-edit' })
  await assertSucceeds(batch.commit())
  const expectedRevision = (await getDoc(commitmentRef)).data().revision
  const winnerEvent = doc(collection(db, 'projects', 'project-a', 'commitments', 'concurrent-edit', 'events'))
  const winner = writeBatch(db)
  winner.update(commitmentRef, { status: 'at_risk', revision: expectedRevision + 1, updatedAt: serverTimestamp(), lastEventId: winnerEvent.id })
  winner.set(winnerEvent, { commitmentId: 'concurrent-edit', projectId: 'project-a', type: 'status_changed', actorId: 'member', createdAt: serverTimestamp(), changeSetId: winnerEvent.id })
  await assertSucceeds(winner.commit())
  const staleEvent = doc(collection(db, 'projects', 'project-a', 'commitments', 'concurrent-edit', 'events'))
  await assert.rejects(saveCommitmentAtomically(db, {
    commitmentRef,
    eventRef: staleEvent,
    commitmentData: { status: 'blocked', revision: expectedRevision + 1, updatedAt: serverTimestamp(), lastEventId: staleEvent.id },
    eventData: { commitmentId: 'concurrent-edit', projectId: 'project-a', type: 'status_changed', actorId: 'member', createdAt: serverTimestamp(), changeSetId: staleEvent.id },
    expectedRevision,
  }), /changed since you opened it/)
  assert.equal((await getDoc(commitmentRef)).data().status, 'at_risk')
  assert.equal((await getDocs(collection(db, 'projects', 'project-a', 'commitments', 'concurrent-edit', 'events'))).size, 2)
})

test('commitment created without a deadline keeps original due date null when deadline is added', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  const { batch, commitmentRef } = createBatch(db, { id: 'no-deadline', noDueDate: true })
  await assertSucceeds(batch.commit())
  const before = (await getDoc(commitmentRef)).data()
  assert.equal(before.originalDueAt, null)
  const eventRef = doc(collection(db, 'projects', 'project-a', 'commitments', 'no-deadline', 'events'))
  const updateBatch = writeBatch(db)
  updateBatch.update(commitmentRef, { currentDueAt: Timestamp.fromDate(new Date('2026-12-20T10:00:00Z')), updatedAt: serverTimestamp(), lastEventId: eventRef.id, revision: before.revision + 1 })
  updateBatch.set(eventRef, { commitmentId: 'no-deadline', projectId: 'project-a', type: 'due_date_changed', actorId: 'member', field: 'currentDueAt', previousValue: null, newValue: '2026-12-20T10:00:00.000Z', createdAt: serverTimestamp(), changeSetId: eventRef.id })
  await assertSucceeds(updateBatch.commit())
  assert.equal((await getDoc(commitmentRef)).data().originalDueAt, null)
})

test('non-member cannot read or create project commitments and events', async () => {
  const db = testEnv.authenticatedContext('stranger').firestore()
  const commitmentRef = doc(db, 'projects', 'project-a', 'commitments', 'member-create')
  await assertFails(getDoc(commitmentRef))
  await assertFails(getDocs(collection(db, 'projects', 'project-a', 'commitments', 'member-create', 'events')))
  await assertFails(updateDoc(commitmentRef, { title: 'Unauthorized edit' }))
  const { batch } = createBatch(db, { id: 'stranger-create', actor: 'stranger' })
  await assertFails(batch.commit())
})

test('project member can read the same commitment and task collections used by the page', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  await assertSucceeds(getDocs(collection(db, 'projects', 'project-a', 'commitments')))
  await assertSucceeds(getDocs(query(collection(db, 'tasks'), where('projectId', '==', 'project-a'))))
})

test('task commitment lookup uses the existing commitment pointer and leaves unlinked task schema unchanged', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  const taskRef = doc(db, 'tasks', 'reverse-link-task')
  await assertSucceeds(setDoc(taskRef, {
    title: 'Review the release plan',
    description: '',
    completed: false,
    userId: 'member',
    createdBy: 'member',
    projectId: 'project-a',
    createdAt: serverTimestamp(),
  }))

  const task = { id: taskRef.id, projectId: 'project-a' }
  assert.deepEqual(await fetchTaskCommitment(db, task), { status: 'unlinked' })

  const { batch, commitmentRef } = createBatch(db, { id: 'reverse-link-commitment' })
  await assertSucceeds(batch.commit())
  const before = (await getDoc(commitmentRef)).data()
  const eventRef = doc(collection(db, 'projects', 'project-a', 'commitments', commitmentRef.id, 'events'))
  await assertSucceeds(saveCommitmentAtomically(db, {
    commitmentRef,
    eventRef,
    linkedTaskRef: taskRef,
    commitmentData: {
      projectId: 'project-a',
      linkedTaskId: taskRef.id,
      revision: before.revision + 1,
      updatedAt: serverTimestamp(),
      lastEventId: eventRef.id,
    },
    eventData: {
      commitmentId: commitmentRef.id,
      projectId: 'project-a',
      type: 'task_linked',
      actorId: 'member',
      field: 'linkedTaskId',
      previousValue: null,
      newValue: taskRef.id,
      createdAt: serverTimestamp(),
      changeSetId: eventRef.id,
    },
    expectedRevision: before.revision,
  }))

  const result = await fetchTaskCommitment(db, task)
  assert.equal(result.status, 'linked')
  assert.equal(result.commitment.id, commitmentRef.id)
  assert.equal(result.commitment.linkedTaskId, taskRef.id)
  assert.equal((await getDoc(taskRef)).data().commitmentId, undefined)
  assert.equal((await getDoc(taskRef)).data().userId, 'member')
  assert.equal((await getDoc(taskRef)).data().createdBy, 'member')

  const { batch: crossBatch, commitmentRef: crossCommitmentRef } = createBatch(db, { id: 'transaction-cross-project' })
  await assertSucceeds(crossBatch.commit())
  const crossBefore = (await getDoc(crossCommitmentRef)).data()
  const crossEventRef = doc(collection(db, 'projects', 'project-a', 'commitments', crossCommitmentRef.id, 'events'))
  await assert.rejects(saveCommitmentAtomically(db, {
    commitmentRef: crossCommitmentRef,
    eventRef: crossEventRef,
    linkedTaskRef: doc(db, 'tasks', 'task-b'),
    commitmentData: {
      projectId: 'project-a',
      linkedTaskId: 'task-b',
      revision: crossBefore.revision + 1,
      updatedAt: serverTimestamp(),
      lastEventId: crossEventRef.id,
    },
    eventData: {
      commitmentId: crossCommitmentRef.id,
      projectId: 'project-a',
      type: 'task_linked',
      actorId: 'member',
      createdAt: serverTimestamp(),
      changeSetId: crossEventRef.id,
    },
    expectedRevision: crossBefore.revision,
  }), /Linked task must belong to this project/)
  assert.equal((await getDoc(crossCommitmentRef)).data().linkedTaskId, null)

  const missingTaskEventRef = doc(collection(db, 'projects', 'project-a', 'commitments', crossCommitmentRef.id, 'events'))
  await assert.rejects(saveCommitmentAtomically(db, {
    commitmentRef: crossCommitmentRef,
    eventRef: missingTaskEventRef,
    linkedTaskRef: doc(db, 'tasks', 'deleted-task'),
    commitmentData: {
      projectId: 'project-a',
      linkedTaskId: 'deleted-task',
      revision: crossBefore.revision + 1,
      updatedAt: serverTimestamp(),
      lastEventId: missingTaskEventRef.id,
    },
    eventData: {
      commitmentId: crossCommitmentRef.id,
      projectId: 'project-a',
      type: 'task_linked',
      actorId: 'member',
      createdAt: serverTimestamp(),
      changeSetId: missingTaskEventRef.id,
    },
    expectedRevision: crossBefore.revision,
  }), /Linked task no longer exists/)
  assert.equal((await getDoc(crossCommitmentRef)).data().linkedTaskId, null)
})

test('task commitment lookup fails safely for inaccessible or ambiguous records', async () => {
  const strangerDb = testEnv.authenticatedContext('stranger').firestore()
  await assert.rejects(fetchTaskCommitment(strangerDb, { id: 'task-a', projectId: 'project-a' }))

  const memberDb = testEnv.authenticatedContext('member').firestore()
  const { batch: firstBatch } = createBatch(memberDb, { id: 'duplicate-task-link-a', taskId: 'task-a' })
  const { batch: secondBatch } = createBatch(memberDb, { id: 'duplicate-task-link-b', taskId: 'task-a' })
  await assertSucceeds(firstBatch.commit())
  await assertSucceeds(secondBatch.commit())
  assert.deepEqual(await fetchTaskCommitment(memberDb, { id: 'task-a', projectId: 'project-a' }), { status: 'unavailable' })
})

test('member can update commitment with linked event and preserved original due date', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  const commitmentRef = doc(db, 'projects', 'project-a', 'commitments', 'member-create')
  const before = (await getDoc(commitmentRef)).data()
  const eventRef = doc(collection(db, 'projects', 'project-a', 'commitments', 'member-create', 'events'))
  const batch = writeBatch(db)
  batch.update(commitmentRef, {
    title: 'Deliver revised project brief',
    status: 'fulfilled',
    ownerId: 'member-two',
    currentDueAt: Timestamp.fromDate(new Date('2026-12-11T10:00:00Z')),
    updatedAt: serverTimestamp(),
    lastEventId: eventRef.id,
    revision: before.revision + 1,
  })
  batch.set(eventRef, {
    commitmentId: 'member-create', projectId: 'project-a', type: 'edited', actorId: 'member',
    field: 'multiple', reason: 'Updated: title, status, currentDueAt', createdAt: serverTimestamp(), changeSetId: eventRef.id,
  })
  await assertSucceeds(batch.commit())
  const after = (await getDoc(commitmentRef)).data()
  assert.deepEqual(after.originalDueAt, before.originalDueAt)
  assert.equal(after.ownerId, 'member-two')
  assert.equal(after.status, 'fulfilled')
  assert.equal((await getDoc(eventRef)).data().type, 'edited')
})

test('rules reject cross-project tasks and changes to original due date', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  const crossProject = createBatch(db, { id: 'cross-project-task', taskId: 'task-b' })
  await assertFails(crossProject.batch.commit())
  const crossProjectOwner = createBatch(db, { id: 'cross-project-owner', ownerId: 'other-member' })
  await assertFails(crossProjectOwner.batch.commit())

  const commitmentRef = doc(db, 'projects', 'project-a', 'commitments', 'member-create')
  const before = (await getDoc(commitmentRef)).data()
  const eventRef = doc(collection(db, 'projects', 'project-a', 'commitments', 'member-create', 'events'))
  const batch = writeBatch(db)
  batch.update(commitmentRef, { originalDueAt: Timestamp.fromDate(new Date('2026-12-12T10:00:00Z')), updatedAt: serverTimestamp(), lastEventId: eventRef.id, revision: before.revision + 1 })
  batch.set(eventRef, { commitmentId: 'member-create', projectId: 'project-a', type: 'edited', actorId: 'member', createdAt: serverTimestamp(), changeSetId: eventRef.id })
  await assertFails(batch.commit())
  assert.deepEqual((await getDoc(commitmentRef)).data().originalDueAt, before.originalDueAt)

  const badDateEvent = doc(collection(db, 'projects', 'project-a', 'commitments', 'member-create', 'events'))
  const dateBatch = writeBatch(db)
  dateBatch.update(commitmentRef, { currentDueAt: Timestamp.fromDate(new Date('2026-12-13T10:00:00Z')), updatedAt: serverTimestamp(), lastEventId: badDateEvent.id, revision: before.revision + 1 })
  dateBatch.set(badDateEvent, { commitmentId: 'member-create', projectId: 'project-a', type: 'due_date_changed', actorId: 'member', field: 'currentDueAt', previousValue: before.currentDueAt, newValue: Timestamp.fromDate(new Date('2026-12-13T10:00:00Z')), createdAt: serverTimestamp(), changeSetId: badDateEvent.id })
  await assertFails(dateBatch.commit())
  assert.equal((await getDoc(commitmentRef)).data().currentDueAt.toMillis(), before.currentDueAt.toMillis())
})

test('archived commitment can be restored without losing its history', async () => {
  const strangerDb = testEnv.authenticatedContext('stranger').firestore()
  const memberDb = testEnv.authenticatedContext('member').firestore()
  const commitmentRef = doc(memberDb, 'projects', 'project-a', 'commitments', 'member-create')
  const lastEventId = (await getDoc(commitmentRef)).data().lastEventId
  const eventRef = doc(memberDb, 'projects', 'project-a', 'commitments', 'member-create', 'events', lastEventId)
  await assertFails(deleteDoc(doc(strangerDb, 'projects', 'project-a', 'commitments', 'member-create')))
  await assertFails(updateDoc(eventRef, { type: 'edited' }))
  await assertFails(deleteDoc(eventRef))
  await assertFails(deleteDoc(commitmentRef))
  const archiveEvent = doc(collection(memberDb, 'projects', 'project-a', 'commitments', 'member-create', 'events'))
  const archiveBatch = writeBatch(memberDb)
  archiveBatch.update(commitmentRef, { isArchived: true, deletedAt: serverTimestamp(), deletedBy: 'member', revision: (await getDoc(commitmentRef)).data().revision + 1, updatedAt: serverTimestamp(), lastEventId: archiveEvent.id })
  archiveBatch.set(archiveEvent, { commitmentId: 'member-create', projectId: 'project-a', type: 'archived', actorId: 'member', createdAt: serverTimestamp(), changeSetId: archiveEvent.id })
  await assertSucceeds(archiveBatch.commit())
  assert.equal((await getDocs(collection(memberDb, 'projects', 'project-a', 'commitments', 'member-create', 'events'))).size, 3)
  assert.equal((await getDoc(doc(memberDb, 'tasks', 'created-task'))).exists(), true)

  const archived = (await getDoc(commitmentRef)).data()
  const restoreEvent = doc(collection(memberDb, 'projects', 'project-a', 'commitments', 'member-create', 'events'))
  const restoreBatch = writeBatch(memberDb)
  restoreBatch.update(commitmentRef, { isArchived: false, deletedAt: null, deletedBy: null, revision: archived.revision + 1, updatedAt: serverTimestamp(), lastEventId: restoreEvent.id })
  restoreBatch.set(restoreEvent, { commitmentId: 'member-create', projectId: 'project-a', type: 'restored', actorId: 'member', createdAt: serverTimestamp(), changeSetId: restoreEvent.id })
  await assertSucceeds(restoreBatch.commit())
  assert.equal((await getDoc(commitmentRef)).data().isArchived, false)
  assert.equal((await getDoc(commitmentRef)).data().deletedAt, null)
  assert.equal((await getDocs(collection(memberDb, 'projects', 'project-a', 'commitments', 'member-create', 'events'))).size, 4)
})

test('rules reject missing isArchived on create, arbitrary isArchived toggles, and mismatched archive/restore events', async () => {
  const memberDb = testEnv.authenticatedContext('member').firestore()
  const missingFlagRef = doc(memberDb, 'projects', 'project-a', 'commitments', 'missing-is-archived')
  const missingFlagEvent = doc(collection(memberDb, 'projects', 'project-a', 'commitments', 'missing-is-archived', 'events'))
  const missingBatch = writeBatch(memberDb)
  missingBatch.set(missingFlagRef, {
    projectId: 'project-a', title: 'Missing flag', description: '', status: 'active', ownerId: 'member',
    originalDueAt: null, currentDueAt: null, linkedTaskId: null, sourceMeetingTitle: null,
    evidenceQuote: null, evidenceTimestamp: null, reviewRequired: false, createdBy: 'member',
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), schemaVersion: 1, revision: 1,
    deletedAt: null, deletedBy: null, lastEventId: missingFlagEvent.id,
  })
  missingBatch.set(missingFlagEvent, {
    commitmentId: 'missing-is-archived', projectId: 'project-a', type: 'created', actorId: 'member',
    createdAt: serverTimestamp(), changeSetId: missingFlagEvent.id,
  })
  await assertFails(missingBatch.commit())

  const { batch, commitmentRef } = createBatch(memberDb, { id: 'rule-guard' })
  await assertSucceeds(batch.commit())
  const rev = (await getDoc(commitmentRef)).data().revision

  const badToggleEvent = doc(collection(memberDb, 'projects', 'project-a', 'commitments', 'rule-guard', 'events'))
  const badToggleBatch = writeBatch(memberDb)
  badToggleBatch.update(commitmentRef, { isArchived: true, deletedAt: serverTimestamp(), deletedBy: 'member', revision: rev + 1, updatedAt: serverTimestamp(), lastEventId: badToggleEvent.id })
  badToggleBatch.set(badToggleEvent, { commitmentId: 'rule-guard', projectId: 'project-a', type: 'edited', actorId: 'member', createdAt: serverTimestamp(), changeSetId: badToggleEvent.id })
  await assertFails(badToggleBatch.commit())

  const badArchiveEvent = doc(collection(memberDb, 'projects', 'project-a', 'commitments', 'rule-guard', 'events'))
  const badArchiveBatch = writeBatch(memberDb)
  badArchiveBatch.update(commitmentRef, { title: 'Still active', revision: rev + 1, updatedAt: serverTimestamp(), lastEventId: badArchiveEvent.id })
  badArchiveBatch.set(badArchiveEvent, { commitmentId: 'rule-guard', projectId: 'project-a', type: 'archived', actorId: 'member', createdAt: serverTimestamp(), changeSetId: badArchiveEvent.id })
  await assertFails(badArchiveBatch.commit())

  const badRestoreEvent = doc(collection(memberDb, 'projects', 'project-a', 'commitments', 'rule-guard', 'events'))
  const badRestoreBatch = writeBatch(memberDb)
  badRestoreBatch.update(commitmentRef, { isArchived: false, deletedAt: null, deletedBy: null, revision: rev + 1, updatedAt: serverTimestamp(), lastEventId: badRestoreEvent.id })
  badRestoreBatch.set(badRestoreEvent, { commitmentId: 'rule-guard', projectId: 'project-a', type: 'restored', actorId: 'member', createdAt: serverTimestamp(), changeSetId: badRestoreEvent.id })
  await assertFails(badRestoreBatch.commit())
})

test('archive and restore transactions are idempotent on retry and reject stale/concurrent transitions', async () => {
  const memberDb = testEnv.authenticatedContext('member').firestore()
  const memberTwoDb = testEnv.authenticatedContext('member-two').firestore()
  const { batch, commitmentRef } = createBatch(memberDb, { id: 'idempotent-archive', taskId: 'task-a' })
  await assertSucceeds(batch.commit())

  const archiveCall = (db) => transitionCommitmentArchiveAtomically(db, {
    commitmentRef: doc(db, 'projects', 'project-a', 'commitments', 'idempotent-archive'),
    actorId: db === memberDb ? 'member' : 'member-two',
    expectedRevision: 1,
    targetArchived: true,
  })

  const first = await assertSucceeds(archiveCall(memberDb))
  assert.equal(first.idempotent, false)
  assert.equal(first.eventId, commitmentTransitionEventId('idempotent-archive', 'archived', 1))

  const retry = await assertSucceeds(archiveCall(memberDb))
  assert.equal(retry.idempotent, true)
  const concurrentSameAction = await assertSucceeds(archiveCall(memberTwoDb))
  assert.equal(concurrentSameAction.idempotent, true)

  const afterArchive = (await getDoc(commitmentRef)).data()
  assert.equal(afterArchive.isArchived, true)
  assert.equal(afterArchive.revision, 2)
  assert.equal(afterArchive.status, 'active')
  assert.equal(afterArchive.linkedTaskId, 'task-a')
  assert.equal((await getDocs(collection(memberDb, 'projects', 'project-a', 'commitments', 'idempotent-archive', 'events'))).size, 2)

  // Archived records cannot be modified via normal edits or deleted
  const editArchivedEvent = doc(collection(memberDb, 'projects', 'project-a', 'commitments', 'idempotent-archive', 'events'))
  const editArchivedBatch = writeBatch(memberDb)
  editArchivedBatch.update(commitmentRef, { title: 'Tampered while archived', revision: 3, updatedAt: serverTimestamp(), lastEventId: editArchivedEvent.id })
  editArchivedBatch.set(editArchivedEvent, { commitmentId: 'idempotent-archive', projectId: 'project-a', type: 'edited', actorId: 'member', createdAt: serverTimestamp(), changeSetId: editArchivedEvent.id })
  await assertFails(editArchivedBatch.commit())
  await assertFails(deleteDoc(commitmentRef))

  await assert.rejects(transitionCommitmentArchiveAtomically(memberDb, {
    commitmentRef,
    actorId: 'member',
    expectedRevision: 1,
    targetArchived: false,
  }), /changed since you opened it/)

  const restoreCall = () => transitionCommitmentArchiveAtomically(memberDb, {
    commitmentRef,
    actorId: 'member',
    expectedRevision: 2,
    targetArchived: false,
  })
  const firstRestore = await assertSucceeds(restoreCall())
  assert.equal(firstRestore.idempotent, false)
  const retryRestore = await assertSucceeds(restoreCall())
  assert.equal(retryRestore.idempotent, true)

  const afterRestore = (await getDoc(commitmentRef)).data()
  assert.equal(afterRestore.isArchived, false)
  assert.equal(afterRestore.deletedAt, null)
  assert.equal(afterRestore.revision, 3)
  assert.equal(afterRestore.linkedTaskId, 'task-a')
  assert.equal((await getDocs(collection(memberDb, 'projects', 'project-a', 'commitments', 'idempotent-archive', 'events'))).size, 3)

  await assert.rejects(archiveCall(memberDb), /changed since you opened it/)
})

test('active and archived queries partition commitments and event history paginates with cursor', async () => {
  const memberDb = testEnv.authenticatedContext('member').firestore()
  const activeSnap = await assertSucceeds(getDocs(query(collection(memberDb, 'projects', 'project-a', 'commitments'), where('isArchived', '==', false))))
  assert.ok(activeSnap.docs.length > 0)
  assert.ok(activeSnap.docs.every((d) => d.data().isArchived === false))

  const { batch, commitmentRef } = createBatch(memberDb, { id: 'paged-history' })
  await assertSucceeds(batch.commit())
  await assertSucceeds(transitionCommitmentArchiveAtomically(memberDb, {
    commitmentRef,
    actorId: 'member',
    expectedRevision: 1,
    targetArchived: true,
  }))

  const archivedPage = await assertSucceeds(fetchArchivedCommitmentsPage(collection(memberDb, 'projects', 'project-a', 'commitments'), { pageSize: 20 }))
  assert.ok(archivedPage.items.some((item) => item.id === 'paged-history'))
  assert.ok(archivedPage.items.every((item) => item.isArchived === true))

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore()
    const batchWrites = writeBatch(adminDb)
    for (let i = 0; i < 55; i++) {
      const evRef = doc(adminDb, 'projects', 'project-a', 'commitments', 'paged-history', 'events', `bulk_${String(i).padStart(3, '0')}`)
      batchWrites.set(evRef, {
        commitmentId: 'paged-history',
        projectId: 'project-a',
        type: 'edited',
        actorId: 'member',
        createdAt: Timestamp.fromMillis(1_700_000_000_000 + i * 1000),
        changeSetId: evRef.id,
      })
    }
    await batchWrites.commit()
  })

  const eventsCol = collection(memberDb, 'projects', 'project-a', 'commitments', 'paged-history', 'events')
  const page1 = await assertSucceeds(fetchCommitmentEventsPage(eventsCol, { pageSize: 50 }))
  assert.equal(page1.items.length, 50)
  assert.equal(page1.hasMore, true)

  const page2 = await assertSucceeds(fetchCommitmentEventsPage(eventsCol, { pageSize: 50, cursor: page1.lastDoc }))
  assert.equal(page2.items.length, 7)
  assert.equal(page2.hasMore, false)

  const merged = mergeUniqueById(page1.items, page2.items)
  assert.equal(merged.length, 57)
})
