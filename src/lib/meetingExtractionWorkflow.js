import {
  hashSourceText,
  localDeterministicAdapter,
  MAX_TRANSCRIPT_CHARS,
} from './meetingOutcomeExtraction.js'

export function validateNotesForExtraction(notes) {
  const raw = String(notes || '')
  if (!raw.trim()) {
    return {
      valid: false,
      cleanNotes: '',
      error: 'Add meeting notes or transcript text before extracting outcomes.',
    }
  }
  if (raw.length > MAX_TRANSCRIPT_CHARS) {
    return {
      valid: false,
      cleanNotes: raw,
      error: `Meeting notes exceed ${MAX_TRANSCRIPT_CHARS.toLocaleString()} characters. Trim notes before saving or extracting.`,
    }
  }
  return { valid: true, cleanNotes: raw, error: '' }
}

export function isExtractionOutdated(extraction, notes) {
  if (!extraction) return false
  return extraction.sourceTextHash !== hashSourceText(notes)
}

export function getExtractionProviderMeta(extraction, workerConfigured = false) {
  const provider = extraction?.modelProvider
  if (provider === 'gemini') {
    const model = extraction?.modelVersion ? ` (${extraction.modelVersion})` : ''
    return {
      isGemini: true,
      isFallback: false,
      label: `Gemini AI extraction${model}`,
      shortLabel: 'Gemini AI',
    }
  }
  if (provider === 'local-deterministic') {
    return {
      isGemini: false,
      isFallback: true,
      label: 'Local deterministic extraction',
      shortLabel: 'Local extraction',
    }
  }
  return {
    isGemini: false,
    isFallback: false,
    label: workerConfigured ? 'Gemini AI extraction ready' : 'Local deterministic extraction',
    shortLabel: workerConfigured ? 'Gemini AI ready' : 'Local extraction',
  }
}

export async function executeExtractionWorkflow({
  db,
  meetingRef,
  meeting,
  notes,
  persistedNotes = null,
  notesVersion = 0,
  userId,
  members = [],
  mode = 'gemini',
  geminiAdapter = null,
  force = false,
  signal = undefined,
  saveMeetingNotesFn,
  runMeetingExtractionFn,
  isStale = () => false,
}) {
  const check = validateNotesForExtraction(notes)
  if (!check.valid) {
    return { status: 'validation_error', error: check.error, canFallback: false }
  }

  const useFallback = mode === 'local-fallback'
  if (!useFallback && !geminiAdapter) {
    return {
      status: 'error',
      error: 'AI extraction service is not configured. You can run the local deterministic fallback instead.',
      canFallback: true,
      retryable: false,
    }
  }

  const adapter = useFallback ? localDeterministicAdapter : geminiAdapter
  let nextNotesVersion = notesVersion
  let notesSaved = false

  const baselineNotes = persistedNotes !== null ? persistedNotes : (meeting.notes || '')
  if (notes !== baselineNotes) {
    if (notes.length > 50_000) {
      return {
        status: 'validation_error',
        error: 'Edited meeting notes exceed 50,000 characters. Trim notes before saving.',
        canFallback: false,
      }
    }
    await saveMeetingNotesFn(db, {
      meetingRef,
      notes,
      notesVersion,
      userId,
    })
    nextNotesVersion = (Number.isInteger(notesVersion) ? notesVersion : 0) + 1
    notesSaved = true
  }

  if (isStale() || signal?.aborted) {
    return { status: 'aborted', notesSaved, nextNotesVersion }
  }

  try {
    const extraction = await runMeetingExtractionFn(db, {
      meetingRef,
      meeting: { ...meeting, notesVersion: nextNotesVersion },
      sourceText: notes,
      userId,
      members,
      adapter,
      force,
      signal,
    })

    if (isStale() || signal?.aborted) {
      return { status: 'aborted', notesSaved, nextNotesVersion }
    }

    return {
      status: 'success',
      extraction,
      notesSaved,
      nextNotesVersion,
      notice: extraction.reused
        ? `Loaded existing ${useFallback ? 'local fallback' : 'Gemini AI'} extraction for these notes.`
        : (useFallback ? 'Local deterministic fallback complete.' : 'Gemini AI extraction complete.'),
    }
  } catch (err) {
    if (err?.name === 'AbortError' || isStale() || signal?.aborted) {
      return { status: 'aborted', notesSaved, nextNotesVersion }
    }
    return {
      status: 'error',
      error: err?.message || 'Outcome extraction failed.',
      errorCode: err?.code || 'EXTRACTION_ERROR',
      canFallback: !useFallback,
      retryable: err?.retryable !== false,
      notesSaved,
      nextNotesVersion,
    }
  }
}
