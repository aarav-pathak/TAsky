import { collection, doc, getDocs, orderBy, query, runTransaction, serverTimestamp } from 'firebase/firestore'
import { hashSourceText } from './meetingOutcomeExtraction.js'

export const MAX_NOTES_PREVIEW_CHARS = 50_000
export const ENTRIES_PER_CHUNK = 200
export const MAX_TRANSCRIPT_CHUNKS = 200
const MAX_INLINE_ENTRIES = 200

export function googleMeetImportDocId(projectId, transcriptName) {
  return `gmeet_${hashSourceText(`${projectId}:${transcriptName}`)}`
}

export function isAuthorizedProjectMember(project, uid) {
  if (!project?.id || !uid) return false
  if (project.leaderId === uid) return true
  return Array.isArray(project.memberIds) && project.memberIds.includes(uid)
}

export function defaultMeetTitle(conference) {
  if (conference?.meetingCode) {
    return `Google Meet (${conference.meetingCode})`
  }
  if (conference?.startTime) {
    const parsed = new Date(conference.startTime)
    if (!Number.isNaN(parsed.getTime())) {
      return `Google Meet (${parsed.toLocaleDateString([], { month: 'short', day: 'numeric' })})`
    }
  }
  return 'Imported Google Meet'
}

function formatEntryTimeUtc(isoString) {
  if (!isoString || typeof isoString !== 'string') return '00:00:00'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return '00:00:00'
  return date.toISOString().slice(11, 19)
}

export function formatTranscriptEntryLine(entry) {
  const speaker = String(entry?.speakerName || 'Unknown speaker').slice(0, 120)
  const text = String(entry?.text || '').slice(0, 2000)
  return `[${formatEntryTimeUtc(entry?.startTime)}] ${speaker}: ${text}`
}

function transcriptChunkDocId(index) {
  return `chunk_${String(index).padStart(4, '0')}`
}

function normalizeTranscriptEntries(entries = []) {
  if (!Array.isArray(entries)) return []
  return entries
    .map((entry) => ({
      speakerName: String(entry?.speakerName || 'Unknown speaker').slice(0, 120),
      startTime: entry?.startTime || null,
      endTime: entry?.endTime || null,
      text: String(entry?.text || '').slice(0, 2000),
    }))
    .filter((entry) => entry.text.length > 0)
}

function chunkTranscriptEntries(entries) {
  const maxEntries = ENTRIES_PER_CHUNK * MAX_TRANSCRIPT_CHUNKS
  const storageTruncated = entries.length > maxEntries
  const bounded = storageTruncated ? entries.slice(0, maxEntries) : entries
  const chunks = []
  for (let i = 0; i < bounded.length; i += ENTRIES_PER_CHUNK) {
    chunks.push(bounded.slice(i, i + ENTRIES_PER_CHUNK))
  }
  return {
    chunks,
    storedEntryCount: bounded.length,
    storageTruncated,
  }
}

export async function loadFullMeetingTranscript(db, meeting) {
  if (!meeting?.id) return ''
  if (!meeting.transcriptChunkCount || meeting.transcriptChunkCount <= 0) {
    return String(meeting.notes || '')
  }

  const q = query(
    collection(db, 'meetings', meeting.id, 'transcriptChunks'),
    orderBy('chunkIndex', 'asc')
  )
  const snap = await getDocs(q)
  if (snap.empty) {
    return String(meeting.notes || '')
  }

  const lines = []
  for (const chunkDoc of snap.docs) {
    const data = chunkDoc.data()
    const entries = Array.isArray(data?.entries) ? data.entries : []
    for (const entry of entries) {
      lines.push(formatTranscriptEntryLine(entry))
    }
  }
  return lines.length > 0 ? lines.join('\n') : String(meeting.notes || '')
}

export async function importGoogleMeetTranscript(
  db,
  {
    project,
    user,
    userName,
    conference,
    transcript,
    customTitle = '',
    overwrite = false,
  }
) {
  if (!user?.uid) {
    throw new Error('You must be signed in to import a meeting.')
  }
  if (!isAuthorizedProjectMember(project, user.uid)) {
    throw new Error('Select an Evolvm project you belong to before importing.')
  }
  if (!transcript?.transcriptName || !transcript?.conferenceRecordName) {
    throw new Error('Transcript metadata is missing.')
  }

  const normalizedEntries = normalizeTranscriptEntries(transcript.entries)
  const rawNotes = String(
    transcript.formattedTranscript ||
      normalizedEntries.map(formatTranscriptEntryLine).join('\n')
  ).trim()

  if (!rawNotes) {
    throw new Error('This Google Meet transcript has no spoken entries to import.')
  }

  const { chunks, storedEntryCount, storageTruncated } = chunkTranscriptEntries(normalizedEntries)
  const notes = rawNotes.slice(0, MAX_NOTES_PREVIEW_CHARS)
  const notesHash = hashSourceText(notes)
  const fullTranscriptHash = hashSourceText(rawNotes)
  const upstreamTruncated = Boolean(transcript.truncated)
  const transcriptTruncated = upstreamTruncated || storageTruncated
  const transcriptTruncationReason =
    transcript.truncationReason || (storageTruncated ? 'STORAGE_SAFETY_LIMIT' : null)

  const meetingId = googleMeetImportDocId(project.id, transcript.transcriptName)
  const meetingRef = doc(db, 'meetings', meetingId)

  const title = String(customTitle || '').trim().slice(0, 180) || defaultMeetTitle(conference)
  const dateTime = conference?.startTime || transcript.startTime || new Date().toISOString()
  const link = conference?.meetingUri || 'https://meet.google.com'
  const inlineEntries = normalizedEntries.length <= MAX_INLINE_ENTRIES ? normalizedEntries : []

  return runTransaction(db, async (transaction) => {
    const existingSnap = await transaction.get(meetingRef)
    if (existingSnap.exists() && !overwrite) {
      return {
        status: 'duplicate',
        meetingId,
        existingMeeting: { id: existingSnap.id, ...existingSnap.data() },
      }
    }

    const existing = existingSnap.exists() ? existingSnap.data() : null
    const prevChunkCount = Number.isInteger(existing?.transcriptChunkCount)
      ? existing.transcriptChunkCount
      : 0

    if (existingSnap.exists() && overwrite) {
      transaction.update(meetingRef, {
        title,
        dateTime,
        notes,
        notesHash,
        fullTranscriptHash,
        notesVersion: (Number.isInteger(existing?.notesVersion) ? existing.notesVersion : 0) + 1,
        notesUpdatedAt: serverTimestamp(),
        notesUpdatedBy: user.uid,
        importedBy: user.uid,
        importedAt: serverTimestamp(),
        transcriptLanguageCode: transcript.languageCode || null,
        transcriptEntries: inlineEntries,
        transcriptChunkCount: chunks.length,
        transcriptEntryCount: storedEntryCount || Number(transcript.entryCount) || 0,
        transcriptCharCount: rawNotes.length,
        transcriptComplete: !transcriptTruncated,
        transcriptTruncated,
        transcriptTruncationReason,
      })
    } else {
      transaction.set(meetingRef, {
        title,
        dateTime,
        link,
        userId: user.uid,
        userName: userName || user.displayName || user.email?.split('@')[0] || 'Unknown',
        workspaceId: user.uid,
        projectId: project.id,
        projectName: project.title || 'Project',
        visibility: 'project',
        sourceProvider: 'google_meet',
        sourceConferenceRecord: transcript.conferenceRecordName,
        sourceTranscriptName: transcript.transcriptName,
        importedBy: user.uid,
        importedAt: serverTimestamp(),
        notes,
        notesHash,
        fullTranscriptHash,
        notesVersion: 1,
        notesUpdatedAt: serverTimestamp(),
        notesUpdatedBy: user.uid,
        transcriptLanguageCode: transcript.languageCode || null,
        transcriptEntries: inlineEntries,
        transcriptChunkCount: chunks.length,
        transcriptEntryCount: storedEntryCount || Number(transcript.entryCount) || 0,
        transcriptCharCount: rawNotes.length,
        transcriptComplete: !transcriptTruncated,
        transcriptTruncated,
        transcriptTruncationReason,
        createdAt: serverTimestamp(),
      })
    }

    for (let i = 0; i < chunks.length; i += 1) {
      const chunkRef = doc(db, 'meetings', meetingId, 'transcriptChunks', transcriptChunkDocId(i))
      transaction.set(chunkRef, {
        meetingId,
        projectId: project.id,
        chunkIndex: i,
        entries: chunks[i],
        entryCount: chunks[i].length,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      })
    }

    for (let i = chunks.length; i < prevChunkCount; i += 1) {
      const staleChunkRef = doc(db, 'meetings', meetingId, 'transcriptChunks', transcriptChunkDocId(i))
      transaction.delete(staleChunkRef)
    }

    return {
      status: existingSnap.exists() ? 'overwritten' : 'created',
      meetingId,
      transcriptComplete: !transcriptTruncated,
      transcriptTruncated,
      transcriptChunkCount: chunks.length,
      transcriptEntryCount: storedEntryCount || Number(transcript.entryCount) || 0,
    }
  })
}
