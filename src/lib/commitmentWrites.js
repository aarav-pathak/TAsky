import { collection, doc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, startAfter, where } from 'firebase/firestore'
import { assertCommitmentRevision, commitmentTransitionEventId, isCommitmentArchived, isTaskCommitmentLinkValid } from './commitments.js'

export function saveCommitmentAtomically(db, {
  commitmentRef,
  eventRef,
  taskRef,
  taskData,
  linkedTaskRef = null,
  commitmentData,
  eventData,
  expectedRevision = null,
}) {
  if (linkedTaskRef && commitmentData.linkedTaskId !== linkedTaskRef.id) {
    throw new Error('Commitment task link does not match the selected task.')
  }
  if (taskData && (!taskRef || commitmentData.linkedTaskId !== taskRef.id)) {
    throw new Error('New task link does not match the task being created.')
  }

  return runTransaction(db, async (transaction) => {
    if ((await transaction.get(eventRef)).exists()) return

    const current = await transaction.get(commitmentRef)
    const isUpdate = expectedRevision !== null
    if (isUpdate) {
      if (!current.exists()) throw new Error('This commitment no longer exists.')
      assertCommitmentRevision(current.data().revision || 0, expectedRevision)
    } else if (current.exists()) {
      throw new Error('Commitment already exists.')
    }

    const linkedTaskSnapshot = linkedTaskRef ? await transaction.get(linkedTaskRef) : null
    const projectId = commitmentData.projectId || (current.exists() ? current.data().projectId : null)
    if (linkedTaskRef && !linkedTaskSnapshot.exists()) {
      throw new Error('Linked task no longer exists.')
    }
    if (linkedTaskSnapshot && linkedTaskSnapshot.data().projectId !== projectId) {
      throw new Error('Linked task must belong to this project.')
    }
    if (taskData && taskData.projectId !== projectId) {
      throw new Error('New task must belong to this project.')
    }

    if (taskData) transaction.set(taskRef, taskData)
    transaction.set(commitmentRef, commitmentData, { merge: isUpdate })
    transaction.set(eventRef, eventData)
  })
}

export async function fetchTaskCommitment(db, task) {
  if (!task?.id || !task.projectId) return { status: 'unavailable' }

  const taskLinks = await getDocs(query(
    collection(db, 'projects', task.projectId, 'commitments'),
    where('linkedTaskId', '==', task.id),
    limit(2)
  ))
  if (taskLinks.empty) return { status: 'unlinked' }
  if (taskLinks.size !== 1) return { status: 'unavailable' }

  const linkedDoc = taskLinks.docs[0]
  const commitment = { id: linkedDoc.id, ...linkedDoc.data() }
  return isTaskCommitmentLinkValid(task, commitment)
    ? { status: 'linked', commitment }
    : { status: 'unavailable' }
}

export function transitionCommitmentArchiveAtomically(db, {
  commitmentRef,
  eventRef: providedEventRef = null,
  actorId,
  expectedRevision,
  targetArchived,
}) {
  const action = targetArchived ? 'archived' : 'restored'
  const eventRef = providedEventRef || doc(commitmentRef, 'events', commitmentTransitionEventId(commitmentRef.id, action, expectedRevision))

  return runTransaction(db, async (transaction) => {
    const [current, existingEvent] = await Promise.all([
      transaction.get(commitmentRef),
      transaction.get(eventRef),
    ])

    if (!current.exists()) throw new Error('This commitment no longer exists.')

    const data = current.data()
    const actualRevision = data.revision || 0
    const currentlyArchived = isCommitmentArchived(data)

    if (existingEvent.exists()) {
      const ev = existingEvent.data()
      if (
        ev.commitmentId === commitmentRef.id &&
        ev.type === action &&
        currentlyArchived === targetArchived &&
        actualRevision === expectedRevision + 1
      ) {
        return { idempotent: true, eventId: eventRef.id }
      }
      throw new Error('This commitment changed since you opened it. Reload it and try again.')
    }

    assertCommitmentRevision(actualRevision, expectedRevision)
    if (targetArchived && currentlyArchived) {
      throw new Error('This commitment is already archived.')
    }
    if (!targetArchived && !currentlyArchived) {
      throw new Error('This commitment is not archived.')
    }

    transaction.update(commitmentRef, {
      isArchived: targetArchived,
      deletedAt: targetArchived ? serverTimestamp() : null,
      deletedBy: targetArchived ? actorId : null,
      revision: actualRevision + 1,
      updatedAt: serverTimestamp(),
      lastEventId: eventRef.id,
    })
    transaction.set(eventRef, {
      commitmentId: commitmentRef.id,
      projectId: data.projectId,
      type: action,
      actorId,
      createdAt: serverTimestamp(),
      changeSetId: eventRef.id,
    })
    return { idempotent: false, eventId: eventRef.id }
  })
}

export async function fetchCommitmentEventsPage(eventsCollectionRef, { pageSize = 50, cursor = null } = {}) {
  const constraints = [orderBy('createdAt', 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(pageSize)]
  const snap = await getDocs(query(eventsCollectionRef, ...constraints))
  return {
    items: snap.docs.map((item) => ({ id: item.id, ...item.data() })),
    lastDoc: snap.docs.at(-1) || null,
    hasMore: snap.docs.length === pageSize,
  }
}

export async function fetchArchivedCommitmentsPage(commitmentsCollectionRef, { pageSize = 20, cursor = null } = {}) {
  const constraints = [
    where('isArchived', '==', true),
    orderBy('deletedAt', 'desc'),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(pageSize),
  ]
  const snap = await getDocs(query(commitmentsCollectionRef, ...constraints))
  return {
    items: snap.docs.map((item) => ({ id: item.id, ...item.data() })),
    lastDoc: snap.docs.at(-1) || null,
    hasMore: snap.docs.length === pageSize,
  }
}

export function mergeUniqueById(existing, incoming) {
  const seen = new Set(existing.map((item) => item.id))
  const next = [...existing]
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id)
      next.push(item)
    }
  }
  return next
}
