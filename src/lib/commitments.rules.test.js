import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore'

const projectId = 'evolvm-commitment-rules-test'
const testEnv = await initializeTestEnvironment({
  projectId,
  firestore: { rules: await readFile('firestore.rules', 'utf8') },
})

before(async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await setDoc(doc(db, 'projects', 'project-a'), { leaderId: 'leader', memberIds: ['member'] })
    await setDoc(doc(db, 'projects', 'project-b'), { leaderId: 'other-leader', memberIds: ['other-member'] })
    await setDoc(doc(db, 'tasks', 'task-a'), { projectId: 'project-a', userId: 'leader' })
    await setDoc(doc(db, 'tasks', 'task-b'), { projectId: 'project-b', userId: 'other-member' })
  })
})

after(async () => testEnv.cleanup())

function createBatch(db, { project = 'project-a', id, actor = 'member', taskId = null, createTask = false, noDueDate = false }) {
  const commitmentRef = doc(db, 'projects', project, 'commitments', id)
  const eventRef = doc(collection(db, 'projects', project, 'commitments', id, 'events'))
  const batch = writeBatch(db)
  if (createTask) batch.set(doc(db, 'tasks', taskId), { title: 'Deliver project brief', description: '', completed: false, userId: actor, createdBy: actor, projectId: project, createdAt: serverTimestamp() })
  batch.set(commitmentRef, {
    projectId: project,
    title: 'Deliver project brief',
    description: '',
    status: 'active',
    ownerId: 'member',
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
  const { batch, commitmentRef, eventRef } = createBatch(db, { id: 'member-create', taskId: 'created-task', createTask: true })
  await assertSucceeds(batch.commit())
  assert.equal((await getDoc(commitmentRef)).data().linkedTaskId, 'created-task')
  assert.equal((await getDoc(eventRef)).data().type, 'created')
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
  await assertFails(getDoc(doc(db, 'projects', 'project-a', 'commitments', 'member-create')))
  const { batch } = createBatch(db, { id: 'stranger-create', actor: 'stranger' })
  await assertFails(batch.commit())
})

test('project member can read the same commitment and task collections used by the page', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  await assertSucceeds(getDocs(collection(db, 'projects', 'project-a', 'commitments')))
  await assertSucceeds(getDocs(query(collection(db, 'tasks'), where('projectId', '==', 'project-a'))))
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
  assert.deepEqual((await getDoc(commitmentRef)).data().originalDueAt, before.originalDueAt)
})

test('rules reject cross-project tasks and changes to original due date', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  const crossProject = createBatch(db, { id: 'cross-project-task', taskId: 'task-b' })
  await assertFails(crossProject.batch.commit())

  const commitmentRef = doc(db, 'projects', 'project-a', 'commitments', 'member-create')
  const before = (await getDoc(commitmentRef)).data()
  const eventRef = doc(collection(db, 'projects', 'project-a', 'commitments', 'member-create', 'events'))
  const batch = writeBatch(db)
  batch.update(commitmentRef, { originalDueAt: Timestamp.fromDate(new Date('2026-12-12T10:00:00Z')), updatedAt: serverTimestamp(), lastEventId: eventRef.id, revision: before.revision + 1 })
  batch.set(eventRef, { commitmentId: 'member-create', projectId: 'project-a', type: 'edited', actorId: 'member', createdAt: serverTimestamp(), changeSetId: eventRef.id })
  await assertFails(batch.commit())
  assert.deepEqual((await getDoc(commitmentRef)).data().originalDueAt, before.originalDueAt)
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
  archiveBatch.update(commitmentRef, { deletedAt: serverTimestamp(), deletedBy: 'member', revision: (await getDoc(commitmentRef)).data().revision + 1, updatedAt: serverTimestamp(), lastEventId: archiveEvent.id })
  archiveBatch.set(archiveEvent, { commitmentId: 'member-create', projectId: 'project-a', type: 'archived', actorId: 'member', createdAt: serverTimestamp(), changeSetId: archiveEvent.id })
  await assertSucceeds(archiveBatch.commit())
  assert.equal((await getDocs(collection(memberDb, 'projects', 'project-a', 'commitments', 'member-create', 'events'))).size, 3)

  const archived = (await getDoc(commitmentRef)).data()
  const restoreEvent = doc(collection(memberDb, 'projects', 'project-a', 'commitments', 'member-create', 'events'))
  const restoreBatch = writeBatch(memberDb)
  restoreBatch.update(commitmentRef, { deletedAt: null, deletedBy: null, revision: archived.revision + 1, updatedAt: serverTimestamp(), lastEventId: restoreEvent.id })
  restoreBatch.set(restoreEvent, { commitmentId: 'member-create', projectId: 'project-a', type: 'restored', actorId: 'member', createdAt: serverTimestamp(), changeSetId: restoreEvent.id })
  await assertSucceeds(restoreBatch.commit())
  assert.equal((await getDoc(commitmentRef)).data().deletedAt, null)
  assert.equal((await getDocs(collection(memberDb, 'projects', 'project-a', 'commitments', 'member-create', 'events'))).size, 4)
})
