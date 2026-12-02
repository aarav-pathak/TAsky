import { collection, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { commitmentEventId } from './commitments.js'
import { saveCommitmentAtomically } from './commitmentWrites.js'
import {
  EXTRACTION_SCHEMA_VERSION,
  extractMeetingOutcomes,
  extractionDocId,
  hashSourceText,
} from './meetingOutcomeExtraction.js'

const CATEGORY_KEYS = ['decisions', 'proposedCommitments', 'openQuestions', 'followUps']

function mergePreservedReviews(freshList, existingList = []) {
  const existingById = new Map(existingList.map((item) => [item.id, item]))
  return freshList.map((item) => {
    const prev = existingById.get(item.id)
    if (!prev) return item
    if (prev.reviewStatus === 'approved' || prev.reviewStatus === 'rejected' || prev.reviewStatus === 'edited') {
      return prev
    }
    if (prev.reviewedBy && (prev.ownerId || prev.ownerExplicitlyUnassigned)) {
      return {
        ...item,
        ownerId: prev.ownerId || null,
        ownerName: prev.ownerName ?? item.ownerName,
        ownerExplicitlyUnassigned: Boolean(prev.ownerExplicitlyUnassigned),
        reviewedBy: prev.reviewedBy,
        reviewedAt: prev.reviewedAt || null,
      }
    }
    return item
  })
}

export function saveMeetingNotes(db, { meetingRef, notes, notesVersion = 0, userId }) {
  const cleanNotes = String(notes || '')
  return updateDoc(meetingRef, {
    notes: cleanNotes,
    notesHash: hashSourceText(cleanNotes),
    notesVersion: (Number.isInteger(notesVersion) ? notesVersion : 0) + 1,
    notesUpdatedAt: serverTimestamp(),
    notesUpdatedBy: userId,
  })
}

export async function fetchLatestMeetingExtraction(db, meetingId) {
  const q = query(
    collection(db, 'meetings', meetingId, 'extractions'),
    orderBy('updatedAt', 'desc'),
    limit(1)
  )
  const snap = await getDocs(q)
  if (snap.empty) return null
  const first = snap.docs[0]
  return { id: first.id, ...first.data() }
}

export async function runMeetingExtraction(db, {
  meetingRef,
  meeting,
  sourceText,
  userId,
  members = [],
  adapter,
  force = false,
}) {
  const cleanText = String(sourceText || '').trim()
  const sourceTextHash = hashSourceText(cleanText)
  const extractionId = extractionDocId(sourceTextHash)
  const extractionRef = doc(meetingRef, 'extractions', extractionId)

  const existingSnap = await getDoc(extractionRef)
  const existing = existingSnap.exists() ? existingSnap.data() : null
  if (existing?.status === 'processing') {
    throw new Error('Outcome extraction is already running for these notes.')
  }
  if (existing?.status === 'completed' && !force) {
    return { id: extractionRef.id, ...existing, reused: true }
  }

  const baseDoc = {
    projectId: meeting.projectId || null,
    meetingReviewId: meeting.id,
    sourceTextHash,
    sourceTextVersion: meeting.notesVersion || 1,
    status: 'processing',
    modelProvider: adapter?.provider || 'local-deterministic',
    modelVersion: adapter?.modelVersion || '1.0.0',
    promptVersion: adapter?.promptVersion || '2.0.0',
    errorMessage: null,
    decisions: existing?.decisions || [],
    proposedCommitments: existing?.proposedCommitments || [],
    openQuestions: existing?.openQuestions || [],
    followUps: existing?.followUps || [],
    createdBy: existing?.createdBy || userId,
    createdAt: existing?.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
    schemaVersion: EXTRACTION_SCHEMA_VERSION,
  }
  await setDoc(extractionRef, baseDoc)

  try {
    const result = await extractMeetingOutcomes(cleanText, {
      adapter,
      meetingDate: meeting.dateTime || null,
      members,
    })

    const merged = {
      decisions: force && existing ? mergePreservedReviews(result.decisions, existing.decisions) : result.decisions,
      proposedCommitments: force && existing ? mergePreservedReviews(result.proposedCommitments, existing.proposedCommitments) : result.proposedCommitments,
      openQuestions: force && existing ? mergePreservedReviews(result.openQuestions, existing.openQuestions) : result.openQuestions,
      followUps: force && existing ? mergePreservedReviews(result.followUps, existing.followUps) : result.followUps,
    }

    const completedPatch = {
      ...merged,
      status: 'completed',
      modelProvider: result.modelProvider,
      modelVersion: result.modelVersion,
      promptVersion: result.promptVersion,
      updatedAt: serverTimestamp(),
    }
    await updateDoc(extractionRef, completedPatch)
    return { id: extractionRef.id, ...baseDoc, ...completedPatch, reused: false }
  } catch (err) {
    await updateDoc(extractionRef, {
      status: 'failed',
      errorMessage: err?.message || 'Outcome extraction failed.',
      updatedAt: serverTimestamp(),
    }).catch(() => {})
    throw err
  }
}

export function updateExtractionItemReview(db, {
  extractionRef,
  categoryKey,
  itemId,
  patch,
  userId,
}) {
  if (!CATEGORY_KEYS.includes(categoryKey)) {
    throw new Error(`Invalid extraction category: ${categoryKey}`)
  }
  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(extractionRef)
    if (!snap.exists()) throw new Error('Extraction record no longer exists.')
    const data = snap.data()
    const list = Array.isArray(data[categoryKey]) ? data[categoryKey] : []
    const index = list.findIndex((item) => item.id === itemId)
    if (index === -1) throw new Error('Outcome item not found.')

    const nowIso = new Date().toISOString()
    const nextList = [...list]
    nextList[index] = {
      ...list[index],
      ...patch,
      reviewedBy: userId,
      reviewedAt: nowIso,
      ...(patch.reviewStatus === 'edited' ? { editedBy: userId, editedAt: nowIso } : {}),
    }

    transaction.update(extractionRef, {
      [categoryKey]: nextList,
      updatedAt: serverTimestamp(),
    })
    return nextList[index]
  })
}

export async function approveProposedCommitment(db, {
  projectId,
  meeting,
  extractionRef,
  item,
  members = [],
  userId,
}) {
  if (!projectId) {
    throw new Error('Link this meeting to a project before approving commitments.')
  }
  if (item.reviewStatus === 'rejected') {
    throw new Error('Rejected suggestions cannot be approved into the Commitment Ledger.')
  }
  if (item.reviewStatus === 'approved' && item.approvedCommitmentId) {
    return { commitmentId: item.approvedCommitmentId, alreadyApproved: true }
  }

  const title = String(item.title || '').trim()
  if (!title) {
    throw new Error('Enter a commitment title before approving.')
  }

  const ownerId = item.ownerId || null
  if (ownerId && !members.some((m) => m.id === ownerId)) {
    throw new Error('Selected owner is not an active member of this project.')
  }
  if (!ownerId && item.ownerName && !item.ownerExplicitlyUnassigned) {
    throw new Error('Resolve or explicitly unassign the proposed owner before approving.')
  }
  if (item.reviewStatus === 'needs_clarification' && !String(item.evidenceQuote || '').trim()) {
    throw new Error('Verify or edit supporting evidence before approving this commitment.')
  }

  const dueAt = item.dueAt ? new Date(item.dueAt) : null
  if (dueAt && Number.isNaN(dueAt.getTime())) {
    throw new Error('Invalid due date on proposed commitment.')
  }

  const operationId = item.approvalOperationId || hashSourceText(`${meeting.id}:${extractionRef.id}:${item.id}`)
  const commitmentId = item.approvedCommitmentId || `mtg_${operationId}`
  const commitmentRef = doc(db, 'projects', projectId, 'commitments', commitmentId)
  const eventRef = doc(db, 'projects', projectId, 'commitments', commitmentId, 'events', commitmentEventId(operationId))

  await saveCommitmentAtomically(db, {
    commitmentRef,
    eventRef,
    commitmentData: {
      projectId,
      title,
      description: String(item.context || '').trim(),
      status: 'active',
      ownerId,
      originalDueAt: dueAt,
      currentDueAt: dueAt,
      linkedTaskId: null,
      sourceMeetingTitle: meeting.visibility === 'project' ? meeting.title || null : null,
      sourceMeetingId: meeting.id,
      evidenceQuote: meeting.visibility === 'project' ? item.evidenceQuote || null : null,
      evidenceTimestamp: meeting.visibility === 'project' ? item.evidenceTimestamp || null : null,
      reviewRequired: item.reviewStatus === 'needs_clarification' || !ownerId || !dueAt,
      createdBy: userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      schemaVersion: 1,
      revision: 1,
      isArchived: false,
      deletedAt: null,
      deletedBy: null,
      lastEventId: eventRef.id,
    },
    eventData: {
      commitmentId,
      projectId,
      type: 'created',
      actorId: userId,
      createdAt: serverTimestamp(),
      changeSetId: eventRef.id,
    },
    expectedRevision: null,
  })

  await updateExtractionItemReview(db, {
    extractionRef,
    categoryKey: 'proposedCommitments',
    itemId: item.id,
    patch: {
      reviewStatus: 'approved',
      approvedCommitmentId: commitmentId,
      approvalOperationId: operationId,
    },
    userId,
  })

  return { commitmentId, alreadyApproved: false }
}
