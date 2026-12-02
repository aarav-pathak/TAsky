import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { extractionDocId, hashSourceText } from './meetingOutcomeExtraction.js'
import {
  approveProposedCommitment,
  fetchLatestMeetingExtraction,
  runMeetingExtraction,
  saveMeetingNotes,
  updateExtractionItemReview,
} from './meetingOutcomeWrites.js'

const projectId = 'evolvm-meeting-outcomes-test'
const testEnv = await initializeTestEnvironment({
  projectId,
  firestore: { rules: await readFile('firestore.rules', 'utf8') },
})

const members = [
  { id: 'leader', name: 'Leader' },
  { id: 'member', name: 'Alice' },
]

before(async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await setDoc(doc(db, 'projects', 'project-a'), { leaderId: 'leader', memberIds: ['member'] })
    await setDoc(doc(db, 'projects', 'project-b'), { leaderId: 'other-leader', memberIds: ['other-member'] })
    await setDoc(doc(db, 'meetings', 'mtg-1'), {
      title: 'Architecture Sync',
      dateTime: '2026-12-01T10:00',
      link: 'https://meet.google.com/abc-defg-hij',
      userId: 'leader',
      projectId: 'project-a',
      visibility: 'project',
      createdAt: serverTimestamp(),
    })
    await setDoc(doc(db, 'meetings', 'mtg-private'), {
      title: 'Private planning session',
      dateTime: '2026-12-01T10:00',
      link: 'https://meet.google.com/private-room',
      userId: 'leader',
      projectId: 'project-a',
      visibility: 'private',
      createdAt: serverTimestamp(),
    })
    await setDoc(doc(db, 'meetings', 'mtg-member-private'), {
      title: 'Member private planning session',
      dateTime: '2026-12-01T10:00',
      link: 'https://meet.google.com/private-member-room',
      userId: 'member',
      projectId: 'project-a',
      visibility: 'private',
      createdAt: serverTimestamp(),
    })
    await setDoc(doc(db, 'meetings', 'mtg-project-delete'), {
      title: 'Project meeting to delete',
      dateTime: '2026-12-01T10:00',
      link: 'https://meet.google.com/project-room',
      userId: 'member',
      projectId: 'project-a',
      visibility: 'project',
      createdAt: serverTimestamp(),
    })
  })
})

after(async () => testEnv.cleanup())

test('project member can save notes, extract outcomes, edit, reject, approve into ledger without duplicates, and detect outdated notes', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  const meetingRef = doc(db, 'meetings', 'mtg-1')
  const notes = [
    '[10:01] Alice: We will use Firebase Authentication.',
    '[10:02] Alice: I will complete the auth module by Friday.',
    '[10:03] Leader: I will send the invalid proposal.',
  ].join('\n')

  await assertSucceeds(saveMeetingNotes(db, { meetingRef, notes, notesVersion: 0, userId: 'member' }))
  const meeting = { id: 'mtg-1', ...(await getDoc(meetingRef)).data() }

  const extraction = await assertSucceeds(runMeetingExtraction(db, {
    meetingRef,
    meeting,
    sourceText: notes,
    userId: 'member',
    members,
  }))
  assert.equal(extraction.status, 'completed')
  assert.equal(extraction.decisions.length, 1)
  assert.equal(extraction.proposedCommitments.length, 2)

  // Reload persistence
  const loaded = await assertSucceeds(fetchLatestMeetingExtraction(db, 'mtg-1'))
  assert.equal(loaded.id, extraction.id)
  assert.equal(loaded.proposedCommitments.length, 2)

  const extractionRef = doc(db, 'meetings', 'mtg-1', 'extractions', extraction.id)
  const [validItem, rejectedItem] = loaded.proposedCommitments

  // Edit before approving
  const edited = await assertSucceeds(updateExtractionItemReview(db, {
    extractionRef,
    categoryKey: 'proposedCommitments',
    itemId: validItem.id,
    patch: { title: 'Ship Firebase Auth module', reviewStatus: 'edited' },
    userId: 'member',
  }))
  assert.equal(edited.title, 'Ship Firebase Auth module')

  // Reject second item -> cannot be approved into ledger
  const rejected = await assertSucceeds(updateExtractionItemReview(db, {
    extractionRef,
    categoryKey: 'proposedCommitments',
    itemId: rejectedItem.id,
    patch: { reviewStatus: 'rejected' },
    userId: 'member',
  }))
  await assert.rejects(approveProposedCommitment(db, {
    projectId: 'project-a',
    meeting,
    extractionRef,
    item: rejected,
    members,
    userId: 'member',
  }), /Rejected suggestions cannot be approved/)

  // Unresolved owner guard: ownerName present but no ownerId and not explicitly unassigned
  await assert.rejects(approveProposedCommitment(db, {
    projectId: 'project-a',
    meeting,
    extractionRef,
    item: { ...validItem, ownerName: 'Unknown Person', ownerId: null, ownerExplicitlyUnassigned: false },
    members,
    userId: 'member',
  }), /Resolve or explicitly unassign/)

  // Approve edited commitment -> creates commitment atomically with sourceMeetingId & evidenceQuote
  const firstApproval = await assertSucceeds(approveProposedCommitment(db, {
    projectId: 'project-a',
    meeting,
    extractionRef,
    item: edited,
    members,
    userId: 'member',
  }))
  assert.equal(firstApproval.alreadyApproved, false)

  const createdCommitment = (await getDoc(doc(db, 'projects', 'project-a', 'commitments', firstApproval.commitmentId))).data()
  assert.equal(createdCommitment.title, 'Ship Firebase Auth module')
  assert.equal(createdCommitment.sourceMeetingId, 'mtg-1')
  assert.equal(createdCommitment.sourceMeetingTitle, 'Architecture Sync')
  assert.equal(createdCommitment.evidenceQuote, '[10:02] Alice: I will complete the auth module by Friday.')
  assert.equal(createdCommitment.ownerId, 'member')

  // Repeat approval -> idempotent, no duplicate commitment
  const reloadedAfterApprove = await fetchLatestMeetingExtraction(db, 'mtg-1')
  const approvedItem = reloadedAfterApprove.proposedCommitments.find((i) => i.id === validItem.id)
  const secondApproval = await assertSucceeds(approveProposedCommitment(db, {
    projectId: 'project-a',
    meeting,
    extractionRef,
    item: approvedItem,
    members,
    userId: 'member',
  }))
  assert.equal(secondApproval.alreadyApproved, true)
  assert.equal((await getDocs(collection(db, 'projects', 'project-a', 'commitments'))).size, 1)

  // Changing transcript marks extraction outdated via hash mismatch
  const updatedNotes = `${notes}\n[10:05] Alice: Follow up on staging URL.`
  await assertSucceeds(saveMeetingNotes(db, { meetingRef, notes: updatedNotes, notesVersion: 1, userId: 'member' }))
  assert.notEqual(hashSourceText(updatedNotes), reloadedAfterApprove.sourceTextHash)
})

test('unauthenticated and cross-project users are denied extraction access and approval tampering', async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore()
  await assertFails(getDocs(collection(unauthDb, 'meetings', 'mtg-1', 'extractions')))

  const strangerDb = testEnv.authenticatedContext('other-member').firestore()
  await assertFails(getDocs(collection(strangerDb, 'meetings', 'mtg-1', 'extractions')))
  await assertFails(updateDoc(doc(strangerDb, 'meetings', 'mtg-1'), { notes: 'Tampered' }))
  await assertFails(setDoc(doc(strangerDb, 'meetings', 'mtg-1', 'extractions', 'ext_fake'), {
    projectId: 'project-a',
    meetingReviewId: 'mtg-1',
    sourceTextHash: 'abc',
    status: 'completed',
    decisions: [],
    proposedCommitments: [],
    openQuestions: [],
    followUps: [],
    createdBy: 'other-member',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  }))
})

test('private project meetings and their extractions remain visible only to the creator', async () => {
  const leaderDb = testEnv.authenticatedContext('leader').firestore()
  const memberDb = testEnv.authenticatedContext('member').firestore()
  const strangerDb = testEnv.authenticatedContext('stranger').firestore()

  await assertSucceeds(getDoc(doc(leaderDb, 'meetings', 'mtg-private')))
  await assertFails(getDoc(doc(memberDb, 'meetings', 'mtg-private')))
  await assertFails(getDoc(doc(strangerDb, 'meetings', 'mtg-1')))

  const extractionRef = doc(leaderDb, 'meetings', 'mtg-private', 'extractions', 'private-extraction')
  await assertSucceeds(setDoc(extractionRef, {
    projectId: 'project-a',
    meetingReviewId: 'mtg-private',
    sourceTextHash: 'private-hash',
    status: 'completed',
    decisions: [],
    proposedCommitments: [],
    openQuestions: [],
    followUps: [],
    createdBy: 'leader',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  }))
  await assertFails(getDoc(doc(memberDb, 'meetings', 'mtg-private', 'extractions', 'private-extraction')))
})

test('project leaders cannot delete another member’s private meeting', async () => {
  const leaderDb = testEnv.authenticatedContext('leader').firestore()
  const memberDb = testEnv.authenticatedContext('member').firestore()

  await assertFails(deleteDoc(doc(leaderDb, 'meetings', 'mtg-member-private')))
  await assertSucceeds(deleteDoc(doc(memberDb, 'meetings', 'mtg-member-private')))
  await assertSucceeds(deleteDoc(doc(leaderDb, 'meetings', 'mtg-project-delete')))
})

test('approving a private meeting outcome does not copy meeting title or evidence into the shared commitment', async () => {
  const db = testEnv.authenticatedContext('leader').firestore()
  const meetingRef = doc(db, 'meetings', 'mtg-private')
  const meeting = { id: 'mtg-private', ...(await getDoc(meetingRef)).data() }
  const extractionRef = doc(db, 'meetings', 'mtg-private', 'extractions', 'private-approval')
  const item = {
    id: 'private-proposal',
    title: 'Prepare the release checklist',
    context: 'Prepare the checklist before release.',
    ownerName: null,
    ownerId: null,
    deadline: null,
    evidenceQuote: 'Private notes that should not be copied',
    evidenceTimestamp: '10:14',
    reviewStatus: 'pending',
  }
  await assertSucceeds(setDoc(extractionRef, {
    projectId: 'project-a',
    meetingReviewId: meeting.id,
    sourceTextHash: 'private-approval-hash',
    status: 'completed',
    decisions: [],
    proposedCommitments: [item],
    openQuestions: [],
    followUps: [],
    createdBy: 'leader',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: 1,
  }))

  const { commitmentId } = await assertSucceeds(approveProposedCommitment(db, {
    projectId: 'project-a',
    meeting,
    extractionRef,
    item,
    members,
    userId: 'leader',
  }))
  const commitment = (await getDoc(doc(db, 'projects', 'project-a', 'commitments', commitmentId))).data()
  assert.equal(commitment.sourceMeetingId, 'mtg-private')
  assert.equal(commitment.sourceMeetingTitle, null)
  assert.equal(commitment.evidenceQuote, null)
  assert.equal(commitment.evidenceTimestamp, null)
})

test('runMeetingExtraction preserves prior completed outcomes on adapter failure and supports Gemini provider switch without auto-approval', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  const meetingRef = doc(db, 'meetings', 'mtg-1')
  const meeting = { id: 'mtg-1', ...(await getDoc(meetingRef)).data() }
  const notes = '[10:10] Alice: I will publish the API docs by Friday.'

  // Initial local extraction
  const localDoc = await assertSucceeds(runMeetingExtraction(db, {
    meetingRef,
    meeting,
    sourceText: notes,
    userId: 'member',
    members,
  }))
  assert.equal(localDoc.modelProvider, 'local-deterministic')

  // Failing Gemini extraction does NOT clobber prior completed doc
  await assert.rejects(
    runMeetingExtraction(db, {
      meetingRef,
      meeting,
      sourceText: notes,
      userId: 'member',
      members,
      adapter: {
        provider: 'gemini',
        modelVersion: 'gemini-3.5-flash-lite',
        promptVersion: 'gemini-1.0.0',
        async extract() {
          throw new Error('Quota reached')
        },
      },
    }),
    /Quota reached/
  )
  const stillCompleted = await fetchLatestMeetingExtraction(db, 'mtg-1')
  assert.equal(stillCompleted.status, 'completed')
  assert.equal(stillCompleted.modelProvider, 'local-deterministic')

  // Successful Gemini extraction replaces provider on same notes without auto-approving commitments
  const beforeCommitments = (await getDocs(collection(db, 'projects', 'project-a', 'commitments'))).size
  const geminiDoc = await assertSucceeds(runMeetingExtraction(db, {
    meetingRef,
    meeting,
    sourceText: notes,
    userId: 'member',
    members,
    adapter: {
      provider: 'gemini',
      modelVersion: 'gemini-3.5-flash-lite',
      promptVersion: 'gemini-1.0.0',
      async extract() {
        return {
          modelProvider: 'gemini',
          modelVersion: 'gemini-3.5-flash-lite',
          promptVersion: 'gemini-1.0.0',
          decisions: [],
          proposedCommitments: [
            {
              title: 'Publish API documentation',
              context: 'Agreed during sync.',
              ownerName: 'Alice',
              ownerId: 'member',
              dueAt: '2026-12-04',
              evidenceQuote: '[10:10] Alice: I will publish the API docs by Friday.',
              evidenceTimestamp: '10:10',
              confidence: 'high',
              uncertaintyReason: null,
            },
          ],
          openQuestions: [],
          followUps: [],
        }
      },
    },
  }))
  assert.equal(geminiDoc.modelProvider, 'gemini')
  assert.equal(geminiDoc.reused, false)
  assert.equal((await getDocs(collection(db, 'projects', 'project-a', 'commitments'))).size, beforeCommitments)
})

test('REGRESSION: aborting a first-time extraction transitions doc out of processing so retry is not locked', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  const meetingRef = doc(db, 'meetings', 'mtg-1')
  const meeting = { id: 'mtg-1', ...(await getDoc(meetingRef)).data() }
  const notes = '[10:15] Alice: I will verify abort cleanup by Friday.'
  const extId = extractionDocId(hashSourceText(notes))
  const extractionRef = doc(db, 'meetings', 'mtg-1', 'extractions', extId)

  await assert.rejects(
    runMeetingExtraction(db, {
      meetingRef,
      meeting,
      sourceText: notes,
      userId: 'member',
      members,
      adapter: {
        provider: 'gemini',
        modelVersion: 'gemini-3.5-flash-lite',
        promptVersion: 'gemini-1.0.0',
        async extract() {
          const err = new Error('Request aborted')
          err.name = 'AbortError'
          throw err
        },
      },
    }),
    (err) => err?.name === 'AbortError'
  )

  const afterAbort = (await getDoc(extractionRef)).data()
  assert.equal(afterAbort.status, 'failed')
  assert.equal(afterAbort.errorMessage, 'Extraction cancelled before completion.')

  const retried = await assertSucceeds(runMeetingExtraction(db, {
    meetingRef,
    meeting,
    sourceText: notes,
    userId: 'member',
    members,
  }))
  assert.equal(retried.status, 'completed')
  assert.equal(retried.proposedCommitments.length, 1)
})
