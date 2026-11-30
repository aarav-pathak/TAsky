import { runTransaction } from 'firebase/firestore'
import { assertCommitmentRevision } from './commitments.js'

export function saveCommitmentAtomically(db, {
  commitmentRef,
  eventRef,
  taskRef,
  taskData,
  commitmentData,
  eventData,
  expectedRevision = null,
}) {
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

    if (taskData) transaction.set(taskRef, taskData)
    transaction.set(commitmentRef, commitmentData, { merge: isUpdate })
    transaction.set(eventRef, eventData)
  })
}
