import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { ENTRIES_PER_CHUNK, googleMeetImportDocId, importGoogleMeetTranscript, loadFullMeetingTranscript } from './googleMeetImport.js'
import { approveProposedCommitment, runMeetingExtraction } from './meetingOutcomeWrites.js'

const projectId = 'evolvm-google-meet-import-test'
const testEnv = await initializeTestEnvironment({
  projectId,
  firestore: { rules: await readFile('firestore.rules', 'utf8') },
})

const project = {
  id: 'proj-alpha',
  title: 'Alpha Launch',
  leaderId: 'leader',
  memberIds: ['member'],
}

const members = [
  { id: 'leader', name: 'Leader' },
  { id: 'member', name: 'Alice' },
]

before(async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await setDoc(doc(db, 'projects', 'proj-alpha'), {
      title: 'Alpha Launch',
      leaderId: 'leader',
      memberIds: ['member'],
    })
    await setDoc(doc(db, 'projects', 'proj-beta'), {
      title: 'Beta Secret',
      leaderId: 'other-leader',
      memberIds: ['other-member'],
    })
  })
})

after(async () => testEnv.cleanup())

test('project member can import Google Meet transcript, prevents duplicate overwrites, and runs extraction + commitment approval', async () => {
  const db = testEnv.authenticatedContext('member').firestore()
  const user = { uid: 'member', email: 'alice@evolvm.tech', displayName: 'Alice' }
  const conference = {
    conferenceRecordName: 'conferenceRecords/cr-100',
    meetingCode: 'abc-defg-hij',
    meetingUri: 'https://meet.google.com/abc-defg-hij',
    startTime: '2026-12-01T10:00:00Z',
  }
  const transcript = {
    conferenceRecordName: 'conferenceRecords/cr-100',
    transcriptName: 'conferenceRecords/cr-100/transcripts/tr-100',
    languageCode: 'en-US',
    formattedTranscript: '[10:01:00] Alice: I will publish the launch checklist by Friday.',
    entries: [
      {
        speakerName: 'Alice',
        startTime: '2026-12-01T10:01:00Z',
        endTime: '2026-12-01T10:01:12Z',
        text: 'I will publish the launch checklist by Friday.',
      },
    ],
  }

  // First import creates deterministic meeting document
  const created = await assertSucceeds(
    importGoogleMeetTranscript(db, {
      project,
      user,
      userName: 'Alice',
      conference,
      transcript,
      customTitle: 'Alpha Weekly Sync',
    })
  )
  assert.equal(created.status, 'created')
  const expectedId = googleMeetImportDocId(project.id, transcript.transcriptName)
  assert.equal(created.meetingId, expectedId)

  // Duplicate import without overwrite returns duplicate without modifying doc
  const dup = await importGoogleMeetTranscript(db, {
    project,
    user,
    userName: 'Alice',
    conference,
    transcript,
    customTitle: 'Changed Title Ignored',
  })
  assert.equal(dup.status, 'duplicate')
  const snapAfterDup = await getDoc(doc(db, 'meetings', expectedId))
  assert.equal(snapAfterDup.data().title, 'Alpha Weekly Sync')

  // Existing extraction + commitment approval workflow works on imported meeting
  const meetingRef = doc(db, 'meetings', expectedId)
  const meeting = { id: expectedId, ...snapAfterDup.data() }
  const extraction = await assertSucceeds(
    runMeetingExtraction(db, {
      meetingRef,
      meeting,
      sourceText: meeting.notes,
      userId: 'member',
      members,
    })
  )
  assert.equal(extraction.proposedCommitments.length, 1)

  const extractionRef = doc(meetingRef, 'extractions', extraction.id)
  const approval = await assertSucceeds(
    approveProposedCommitment(db, {
      projectId: project.id,
      meeting,
      extractionRef,
      item: extraction.proposedCommitments[0],
      members,
      userId: 'member',
    })
  )
  assert.ok(approval.commitmentId)
})

test('Firestore rules reject non-member Google Meet import and invalid private/spoofed imports', async () => {
  const outsiderDb = testEnv.authenticatedContext('outsider').firestore()
  const memberDb = testEnv.authenticatedContext('member').firestore()

  // Non-member cannot import into proj-alpha
  await assertFails(
    setDoc(doc(outsiderDb, 'meetings', 'gmeet_outsider'), {
      title: 'Sneaky Import',
      dateTime: '2026-12-01T10:00:00Z',
      link: 'https://meet.google.com/abc-defg-hij',
      userId: 'outsider',
      projectId: 'proj-alpha',
      visibility: 'project',
      sourceProvider: 'google_meet',
      sourceConferenceRecord: 'conferenceRecords/cr-999',
      sourceTranscriptName: 'conferenceRecords/cr-999/transcripts/tr-999',
      importedBy: 'outsider',
      importedAt: serverTimestamp(),
      notes: '[10:00:00] Outsider: test',
      createdAt: serverTimestamp(),
    })
  )

  // Private google_meet import rejected by rules (must belong to authorized project)
  await assertFails(
    setDoc(doc(memberDb, 'meetings', 'gmeet_private_forbidden'), {
      title: 'Private Meet',
      dateTime: '2026-12-01T10:00:00Z',
      link: 'https://meet.google.com/abc-defg-hij',
      userId: 'member',
      projectId: 'proj-alpha',
      visibility: 'private',
      sourceProvider: 'google_meet',
      sourceConferenceRecord: 'conferenceRecords/cr-998',
      sourceTranscriptName: 'conferenceRecords/cr-998/transcripts/tr-998',
      importedBy: 'member',
      importedAt: serverTimestamp(),
      notes: '[10:00:00] Alice: test',
      createdAt: serverTimestamp(),
    })
  )
})

test('concurrent duplicate Google Meet imports are atomic and preserve existing meeting data', async () => {
  const leaderDb = testEnv.authenticatedContext('leader').firestore()
  const memberDb = testEnv.authenticatedContext('member').firestore()
  const leaderUser = { uid: 'leader', email: 'leader@evolvm.tech', displayName: 'Leader' }
  const memberUser = { uid: 'member', email: 'alice@evolvm.tech', displayName: 'Alice' }
  const conference = {
    conferenceRecordName: 'conferenceRecords/cr-race',
    meetingCode: 'race-cond-001',
    meetingUri: 'https://meet.google.com/race-cond-001',
    startTime: '2026-12-02T10:00:00Z',
  }
  const transcript = {
    conferenceRecordName: 'conferenceRecords/cr-race',
    transcriptName: 'conferenceRecords/cr-race/transcripts/tr-race',
    languageCode: 'en-US',
    formattedTranscript: '[10:01:00] Leader: First concurrent import.',
    entries: [
      {
        speakerName: 'Leader',
        startTime: '2026-12-02T10:01:00Z',
        endTime: '2026-12-02T10:01:10Z',
        text: 'First concurrent import.',
      },
    ],
  }

  const [resA, resB] = await Promise.all([
    importGoogleMeetTranscript(leaderDb, {
      project,
      user: leaderUser,
      userName: 'Leader',
      conference,
      transcript,
      customTitle: 'Concurrent Title A',
    }),
    importGoogleMeetTranscript(memberDb, {
      project,
      user: memberUser,
      userName: 'Alice',
      conference,
      transcript,
      customTitle: 'Concurrent Title B',
    }),
  ])

  const statuses = [resA.status, resB.status].sort()
  assert.deepEqual(statuses, ['created', 'duplicate'])
  const dupResult = resA.status === 'duplicate' ? resA : resB
  const winnerTitle = resA.status === 'created' ? 'Concurrent Title A' : 'Concurrent Title B'
  assert.equal(dupResult.existingMeeting.title, winnerTitle)

  const meetingId = googleMeetImportDocId(project.id, transcript.transcriptName)
  const stored = await getDoc(doc(leaderDb, 'meetings', meetingId))
  assert.equal(stored.data().title, winnerTitle)
})

test('long transcript (>50k chars and >400 entries) stores all chunks in order and retrieves complete text', async () => {
  const memberDb = testEnv.authenticatedContext('member').firestore()
  const memberUser = { uid: 'member', email: 'alice@evolvm.tech', displayName: 'Alice' }
  const conference = {
    conferenceRecordName: 'conferenceRecords/cr-long',
    meetingCode: 'long-meet-001',
    meetingUri: 'https://meet.google.com/long-meet-001',
    startTime: '2026-12-02T12:00:00Z',
  }

  const entries = Array.from({ length: 450 }, (_, idx) => {
    const minute = String(Math.floor(idx / 60)).padStart(2, '0')
    const second = String(idx % 60).padStart(2, '0')
    const speaker = idx % 2 === 0 ? 'Alice' : 'Leader'
    return {
      speakerName: speaker,
      startTime: `2026-12-02T12:${minute}:${second}Z`,
      endTime: `2026-12-02T12:${minute}:${second}Z`,
      text: `Entry ${idx + 1}: ` + 'x'.repeat(110),
    }
  })
  const fullFormatted = entries
    .map((e) => `[${e.startTime.slice(11, 19)}] ${e.speakerName}: ${e.text}`)
    .join('\n')
  assert.ok(fullFormatted.length > 50_000, 'test fixture must exceed 50,000 chars')

  const transcript = {
    conferenceRecordName: 'conferenceRecords/cr-long',
    transcriptName: 'conferenceRecords/cr-long/transcripts/tr-long',
    languageCode: 'en-US',
    formattedTranscript: fullFormatted,
    entries,
    truncated: false,
    truncationReason: null,
  }

  const imported = await assertSucceeds(
    importGoogleMeetTranscript(memberDb, {
      project,
      user: memberUser,
      userName: 'Alice',
      conference,
      transcript,
      customTitle: 'Long Architecture Review',
    })
  )
  assert.equal(imported.status, 'created')
  assert.equal(imported.transcriptComplete, true)
  assert.equal(imported.transcriptTruncated, false)
  assert.equal(imported.transcriptChunkCount, 3)
  assert.equal(imported.transcriptEntryCount, 450)

  const meetingRef = doc(memberDb, 'meetings', imported.meetingId)
  const meetingSnap = await getDoc(meetingRef)
  const meetingData = { id: meetingSnap.id, ...meetingSnap.data() }
  assert.equal(meetingData.notes.length, 50_000)
  assert.equal(meetingData.transcriptCharCount, fullFormatted.length)
  assert.equal(meetingData.transcriptComplete, true)

  const chunksSnap = await getDocs(
    query(collection(memberDb, 'meetings', imported.meetingId, 'transcriptChunks'), orderBy('chunkIndex', 'asc'))
  )
  assert.equal(chunksSnap.size, 3)

  const reconstructed = await loadFullMeetingTranscript(memberDb, meetingData)
  assert.equal(reconstructed.length, fullFormatted.length)
  assert.equal(reconstructed, fullFormatted)
})

test('overwrite with fewer chunks deletes stale chunks and failed overwrite preserves existing data', async () => {
  const memberDb = testEnv.authenticatedContext('member').firestore()
  const outsiderDb = testEnv.authenticatedContext('outsider').firestore()
  const memberUser = { uid: 'member', email: 'alice@evolvm.tech', displayName: 'Alice' }
  const outsiderUser = { uid: 'outsider', email: 'outsider@evolvm.tech', displayName: 'Outsider' }

  const makeEntries = (count, tag) =>
    Array.from({ length: count }, (_, idx) => ({
      speakerName: 'Alice',
      startTime: '2026-12-02T14:00:00Z',
      endTime: '2026-12-02T14:00:05Z',
      text: `${tag}-${idx + 1}`,
    }))

  const conference = {
    conferenceRecordName: 'conferenceRecords/cr-overwrite',
    meetingCode: 'ovr-test-001',
    meetingUri: 'https://meet.google.com/ovr-test-001',
    startTime: '2026-12-02T14:00:00Z',
  }

  // 1. Import 15 chunks (14 * 200 + 50 = 2850 entries)
  const initialEntries = makeEntries(14 * ENTRIES_PER_CHUNK + 50, 'old')
  const initialFormatted = initialEntries.map((e) => `[14:00:00] ${e.speakerName}: ${e.text}`).join('\n')
  const first = await assertSucceeds(
    importGoogleMeetTranscript(memberDb, {
      project,
      user: memberUser,
      userName: 'Alice',
      conference,
      transcript: {
        conferenceRecordName: 'conferenceRecords/cr-overwrite',
        transcriptName: 'conferenceRecords/cr-overwrite/transcripts/tr-overwrite',
        languageCode: 'en-US',
        formattedTranscript: initialFormatted,
        entries: initialEntries,
      },
      customTitle: 'Initial 15-Chunk Import',
    })
  )
  assert.equal(first.status, 'created')
  assert.equal(first.transcriptChunkCount, 15)

  // 2. Overwrite with 8 chunks (7 * 200 + 25 = 1425 entries)
  const nextEntries = makeEntries(7 * ENTRIES_PER_CHUNK + 25, 'new')
  const nextFormatted = nextEntries.map((e) => `[14:00:00] ${e.speakerName}: ${e.text}`).join('\n')
  const overwritten = await assertSucceeds(
    importGoogleMeetTranscript(memberDb, {
      project,
      user: memberUser,
      userName: 'Alice',
      conference,
      transcript: {
        conferenceRecordName: 'conferenceRecords/cr-overwrite',
        transcriptName: 'conferenceRecords/cr-overwrite/transcripts/tr-overwrite',
        languageCode: 'en-US',
        formattedTranscript: nextFormatted,
        entries: nextEntries,
      },
      customTitle: 'Overwritten 8-Chunk Import',
      overwrite: true,
    })
  )
  assert.equal(overwritten.status, 'overwritten')
  assert.equal(overwritten.transcriptChunkCount, 8)

  // 3. Verify chunks 9-15 (0-indexed 8..14) are deleted and loadFullMeetingTranscript matches new transcript
  const chunksSnap = await getDocs(
    query(collection(memberDb, 'meetings', first.meetingId, 'transcriptChunks'), orderBy('chunkIndex', 'asc'))
  )
  assert.equal(chunksSnap.size, 8)
  assert.deepEqual(
    chunksSnap.docs.map((d) => d.id),
    ['chunk_0000', 'chunk_0001', 'chunk_0002', 'chunk_0003', 'chunk_0004', 'chunk_0005', 'chunk_0006', 'chunk_0007']
  )

  const meetingData = { id: first.meetingId, ...(await getDoc(doc(memberDb, 'meetings', first.meetingId))).data() }
  assert.equal(meetingData.transcriptChunkCount, 8)
  const loaded = await loadFullMeetingTranscript(memberDb, meetingData)
  assert.equal(loaded, nextFormatted)

  // 4. Failed overwrite (unauthorized outsider) leaves existing 8-chunk meeting & chunks untouched
  await assertFails(
    setDoc(doc(outsiderDb, 'meetings', first.meetingId), {
      ...meetingData,
      title: 'Hijacked Title',
    })
  )
  const outsiderClientErr = await importGoogleMeetTranscript(outsiderDb, {
    project,
    user: outsiderUser,
    userName: 'Outsider',
    conference,
    transcript: {
      conferenceRecordName: 'conferenceRecords/cr-overwrite',
      transcriptName: 'conferenceRecords/cr-overwrite/transcripts/tr-overwrite',
      languageCode: 'en-US',
      formattedTranscript: '[14:00:00] Outsider: hijack',
      entries: makeEntries(1, 'hijack'),
    },
    overwrite: true,
  }).catch((err) => err)
  assert.ok(outsiderClientErr instanceof Error)

  const afterFailed = await getDoc(doc(memberDb, 'meetings', first.meetingId))
  assert.equal(afterFailed.data().title, 'Overwritten 8-Chunk Import')
  assert.equal(afterFailed.data().transcriptChunkCount, 8)
})

test('Firestore rules isolate transcriptChunks by parent meeting privacy and project membership', async () => {
  const leaderDb = testEnv.authenticatedContext('leader').firestore()
  const memberDb = testEnv.authenticatedContext('member').firestore()
  const outsiderDb = testEnv.authenticatedContext('outsider').firestore()
  const unauthDb = testEnv.unauthenticatedContext().firestore()

  // Seed a private meeting owned by leader in proj-alpha with one chunk
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore()
    await setDoc(doc(adminDb, 'meetings', 'mtg-private-chunks'), {
      title: 'Leader Private Notes',
      userId: 'leader',
      projectId: 'proj-alpha',
      visibility: 'private',
      createdAt: serverTimestamp(),
    })
    await setDoc(doc(adminDb, 'meetings', 'mtg-private-chunks', 'transcriptChunks', 'chunk_0000'), {
      meetingId: 'mtg-private-chunks',
      projectId: 'proj-alpha',
      chunkIndex: 0,
      entries: [{ speakerName: 'Leader', startTime: null, endTime: null, text: 'Secret' }],
      entryCount: 1,
      createdBy: 'leader',
      createdAt: serverTimestamp(),
    })
  })

  // Leader can read own private chunk; same-project member and outsider cannot read or write
  await assertSucceeds(getDoc(doc(leaderDb, 'meetings', 'mtg-private-chunks', 'transcriptChunks', 'chunk_0000')))
  await assertFails(getDoc(doc(memberDb, 'meetings', 'mtg-private-chunks', 'transcriptChunks', 'chunk_0000')))
  await assertFails(getDocs(collection(memberDb, 'meetings', 'mtg-private-chunks', 'transcriptChunks')))
  await assertFails(getDoc(doc(outsiderDb, 'meetings', 'mtg-private-chunks', 'transcriptChunks', 'chunk_0000')))
  await assertFails(
    setDoc(doc(memberDb, 'meetings', 'mtg-private-chunks', 'transcriptChunks', 'chunk_0001'), {
      meetingId: 'mtg-private-chunks',
      projectId: 'proj-alpha',
      chunkIndex: 1,
      entries: [],
      entryCount: 0,
      createdBy: 'member',
      createdAt: serverTimestamp(),
    })
  )
  await assertFails(deleteDoc(doc(memberDb, 'meetings', 'mtg-private-chunks', 'transcriptChunks', 'chunk_0000')))

  // Nonexistent meeting read: unauthenticated fails, signed-in returns exists()=false, existing private still fails for non-owner
  await assertFails(getDoc(doc(unauthDb, 'meetings', 'nonexistent-mtg-id')))
  const nonExistSnap = await assertSucceeds(getDoc(doc(outsiderDb, 'meetings', 'nonexistent-mtg-id')))
  assert.equal(nonExistSnap.exists(), false)
  await assertFails(getDoc(doc(outsiderDb, 'meetings', 'mtg-private-chunks')))

  // Outsider cannot read, write, update, or delete chunks on a project meeting
  const projectMeetingId = googleMeetImportDocId(project.id, 'conferenceRecords/cr-100/transcripts/tr-100')
  await assertFails(getDocs(collection(outsiderDb, 'meetings', projectMeetingId, 'transcriptChunks')))
  await assertFails(
    setDoc(doc(outsiderDb, 'meetings', projectMeetingId, 'transcriptChunks', 'chunk_0099'), {
      meetingId: projectMeetingId,
      projectId: project.id,
      chunkIndex: 99,
      entries: [],
      entryCount: 0,
      createdBy: 'outsider',
      createdAt: serverTimestamp(),
    })
  )
  await assertFails(
    updateDoc(doc(outsiderDb, 'meetings', projectMeetingId, 'transcriptChunks', 'chunk_0000'), {
      entryCount: 0,
    })
  )
  await assertFails(deleteDoc(doc(outsiderDb, 'meetings', projectMeetingId, 'transcriptChunks', 'chunk_0000')))
})
