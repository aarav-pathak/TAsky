import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { doc } from 'firebase/firestore'
import { Check, CircleAlert, FileText, Pencil, RefreshCw, UserRound, X } from 'lucide-react'
import { db } from '../lib/firebase'
import { useUserProfiles } from '../hooks/useUserProfiles'
import { buildProjectMembers } from '../lib/commitments'
import { hashSourceText, resolveOwnerForCommitment } from '../lib/meetingOutcomeExtraction'
import {
  approveProposedCommitment,
  fetchLatestMeetingExtraction,
  runMeetingExtraction,
  saveMeetingNotes,
  updateExtractionItemReview,
} from '../lib/meetingOutcomeWrites'
import ConfirmModal from './ui/ConfirmModal'
import { Select } from './ui/select'

const SECTIONS = [
  { key: 'decisions', label: 'Decisions', empty: 'No confirmed decisions extracted.' },
  { key: 'proposedCommitments', label: 'Proposed Commitments', empty: 'No explicit commitments extracted.' },
  { key: 'openQuestions', label: 'Open Questions', empty: 'No unresolved questions extracted.' },
  { key: 'followUps', label: 'Follow-ups', empty: 'No follow-up items extracted.' },
]

const STATUS_BADGE = {
  pending: 'bg-black/5 text-[#525252] dark:bg-white/10 dark:text-[#A1A19A]',
  approved: 'bg-green-500/10 text-green-700 dark:text-green-300',
  rejected: 'bg-black/5 text-[#737373] line-through dark:bg-white/10 dark:text-[#85858b]',
  edited: 'bg-[#5E3A5C]/10 text-[#5E3A5C] dark:bg-[#A1A19A]/15 dark:text-[#F3F3EE]',
  needs_clarification: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
}

const STATUS_LABEL = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
  edited: 'Edited',
  needs_clarification: 'Needs clarification',
}

const STATUS_DOT = {
  pending: 'bg-[#737373]',
  approved: 'bg-green-600 dark:bg-green-400',
  rejected: 'bg-[#737373]',
  edited: 'bg-[#5E3A5C] dark:bg-[#A1A19A]',
  needs_clarification: 'bg-amber-600 dark:bg-amber-400',
}

const fieldClass =
  'h-9 w-full rounded-lg border border-[#30242F]/12 bg-[#F7F7F4] px-3 text-[13px] text-[#20201F] outline-none focus-visible:border-[#5E3A5C] focus-visible:ring-2 focus-visible:ring-[#5E3A5C]/20 dark:border-[#A1A19A]/15 dark:bg-[#292926] dark:text-[#F3F3EE] dark:focus-visible:border-[#A1A19A] dark:focus-visible:ring-[#A1A19A]/25'

/** Render a compact, colour-coded owner state pill. */
function OwnerStatePill({ ownerState, ownerName, profilesLoading }) {
  const { status } = ownerState
  if (profilesLoading && (ownerState.uid || ownerState.extractedName) && status !== 'matched') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-black/5 px-2 py-0.5 text-[11px] text-[#686861] dark:bg-white/10 dark:text-[#9A9A93]">
        Resolving member…
      </span>
    )
  }
  if (status === 'matched') {
    const displayName = ownerName || ownerState.uid
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-green-500/10 px-2 py-0.5 text-[11px] font-medium text-green-700 dark:text-green-300">
        <UserRound size={10} aria-hidden="true" />
        {displayName}
      </span>
    )
  }
  if (status === 'ambiguous') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
        <CircleAlert size={10} aria-hidden="true" />
        Ambiguous — select owner
      </span>
    )
  }
  if (status === 'unresolved') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
        <CircleAlert size={10} aria-hidden="true" />
        Needs selection — from: &ldquo;{ownerState.extractedName || '?'}&rdquo;
      </span>
    )
  }
  if (status === 'invalid') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
        <CircleAlert size={10} aria-hidden="true" />
        Member unavailable
      </span>
    )
  }
  if (status === 'unassigned') {
    return (
      <span className="rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-medium text-[#525252] dark:bg-white/10 dark:text-[#A1A19A]">
        Explicitly unassigned
      </span>
    )
  }
  // 'none'
  return (
    <span className="rounded-full bg-black/5 px-2 py-0.5 text-[11px] text-[#686861] dark:bg-white/10 dark:text-[#9A9A93]">
      No owner stated
    </span>
  )
}

export default function MeetingOutcomeReviewDrawer({ meeting, project, user, onClose }) {
  const [notes, setNotes] = useState(meeting?.notes || '')
  const [notesVersion, setNotesVersion] = useState(meeting?.notesVersion || 0)
  const [savingNotes, setSavingNotes] = useState(false)
  const [extraction, setExtraction] = useState(null)
  const [loadingExtraction, setLoadingExtraction] = useState(true)
  const [extracting, setExtracting] = useState(false)
  const [busyItemId, setBusyItemId] = useState(null)
  const [editingItem, setEditingItem] = useState(null)
  // quickOwner: { itemId, selectedUid } — inline owner picker without full edit mode
  const [quickOwner, setQuickOwner] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmReextract, setConfirmReextract] = useState(false)

  const memberIds = useMemo(() => {
    const ids = [project?.leaderId, ...(project?.memberIds || [])]
    return [...new Set(ids.filter((id) => id && !id.startsWith('pending_')))]
  }, [project])
  const { byUid, loading: profilesLoading } = useUserProfiles(memberIds, Boolean(project))
  const members = useMemo(() => buildProjectMembers(project, byUid), [project, byUid])

  useEffect(() => {
    if (!meeting?.id) return
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !confirmReextract) {
        onClose?.()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [meeting?.id, confirmReextract, onClose])

  /**
   * Resolve owner state for an item and attach the display name.
   * Returns the resolveOwnerForCommitment result extended with:
   *   .displayName  — human-readable name for a matched or invalid owner
   *   .extractedName — the raw ownerName from the transcript (for unresolved/ambiguous)
   */
  const ownerState = (item) => {
    const state = resolveOwnerForCommitment(item, members)
    const displayName = state.uid ? members.find((m) => m.id === state.uid)?.name || state.uid : null
    return { ...state, displayName, extractedName: item.ownerName || null }
  }

  useEffect(() => {
    if (!meeting?.id) return
    let cancelled = false
    setNotes(meeting.notes || '')
    setNotesVersion(meeting.notesVersion || 0)
    setLoadingExtraction(true)
    setError('')
    setNotice('')
    setEditingItem(null)
    fetchLatestMeetingExtraction(db, meeting.id)
      .then((docData) => {
        if (!cancelled) setExtraction(docData)
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Could not load meeting extraction.')
      })
      .finally(() => {
        if (!cancelled) setLoadingExtraction(false)
      })
    return () => { cancelled = true }
    // Reset editor and reload extraction only when switching to a different meeting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meeting?.id])

  if (!meeting) return null

  const currentHash = hashSourceText(notes)
  const isOutdated = Boolean(extraction && extraction.sourceTextHash !== currentHash)
  const totalOutcomes = extraction
    ? SECTIONS.reduce((sum, sec) => sum + (extraction[sec.key]?.length || 0), 0)
    : 0
  const hasReviewedItems = Boolean(
    extraction &&
    SECTIONS.some((sec) =>
      (extraction[sec.key] || []).some((item) => item.reviewStatus === 'approved' || item.reviewStatus === 'edited' || item.reviewStatus === 'rejected')
    )
  )

  const handleSaveNotes = async () => {
    if (savingNotes) return
    setSavingNotes(true)
    setError('')
    setNotice('')
    try {
      await saveMeetingNotes(db, {
        meetingRef: doc(db, 'meetings', meeting.id),
        notes,
        notesVersion,
        userId: user.uid,
      })
      setNotesVersion((v) => v + 1)
      setNotice('Meeting notes saved.')
    } catch (err) {
      setError(err?.message || 'Could not save meeting notes.')
    } finally {
      setSavingNotes(false)
    }
  }

  const performExtract = async (force = false) => {
    if (extracting) return
    if (!notes.trim()) {
      setError('Add meeting notes or transcript text before extracting outcomes.')
      return
    }
    setExtracting(true)
    setError('')
    setNotice('')
    try {
      const meetingRef = doc(db, 'meetings', meeting.id)
      if (notes !== (meeting.notes || '')) {
        await saveMeetingNotes(db, { meetingRef, notes, notesVersion, userId: user.uid })
        setNotesVersion((v) => v + 1)
      }
      const next = await runMeetingExtraction(db, {
        meetingRef,
        meeting: { ...meeting, notesVersion: notesVersion + 1 },
        sourceText: notes,
        userId: user.uid,
        members,
        force,
      })
      setExtraction(next)
      setNotice(next.reused ? 'Loaded existing extraction for these notes.' : 'Outcome extraction complete.')
    } catch (err) {
      setError(err?.message || 'Outcome extraction failed.')
    } finally {
      setExtracting(false)
      setConfirmReextract(false)
    }
  }

  const handleTriggerExtract = () => {
    if (extraction && hasReviewedItems && !isOutdated) {
      setConfirmReextract(true)
      return
    }
    performExtract(Boolean(extraction && !isOutdated))
  }

  const updateLocalItem = (categoryKey, updatedItem) => {
    setExtraction((prev) => prev ? {
      ...prev,
      [categoryKey]: (prev[categoryKey] || []).map((it) => (it.id === updatedItem.id ? updatedItem : it)),
    } : prev)
  }

  const handleReject = async (categoryKey, item) => {
    if (!extraction || busyItemId) return
    setBusyItemId(item.id)
    setError('')
    try {
      const extractionRef = doc(db, 'meetings', meeting.id, 'extractions', extraction.id)
      const updated = await updateExtractionItemReview(db, {
        extractionRef,
        categoryKey,
        itemId: item.id,
        patch: { reviewStatus: 'rejected' },
        userId: user.uid,
      })
      updateLocalItem(categoryKey, updated)
    } catch (err) {
      setError(err?.message || 'Could not reject item.')
    } finally {
      setBusyItemId(null)
    }
  }

  const handleApprove = async (categoryKey, item) => {
    if (!extraction || busyItemId) return
    setBusyItemId(item.id)
    setError('')
    setNotice('')
    try {
      const extractionRef = doc(db, 'meetings', meeting.id, 'extractions', extraction.id)
      if (categoryKey === 'proposedCommitments') {
        const resolved = ownerState(item)
        const itemToApprove = resolved.status === 'matched' && resolved.uid && item.ownerId !== resolved.uid
          ? { ...item, ownerId: resolved.uid }
          : item
        const res = await approveProposedCommitment(db, {
          projectId: meeting.projectId,
          meeting,
          extractionRef,
          item: itemToApprove,
          members,
          userId: user.uid,
        })
        updateLocalItem(categoryKey, {
          ...itemToApprove,
          reviewStatus: 'approved',
          approvedCommitmentId: res.commitmentId,
        })
        setNotice(res.alreadyApproved ? 'Commitment already in ledger.' : 'Commitment added to project ledger.')
      } else {
        const updated = await updateExtractionItemReview(db, {
          extractionRef,
          categoryKey,
          itemId: item.id,
          patch: { reviewStatus: 'approved' },
          userId: user.uid,
        })
        updateLocalItem(categoryKey, updated)
      }
    } catch (err) {
      setError(err?.message || 'Could not approve item.')
    } finally {
      setBusyItemId(null)
    }
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault()
    if (!extraction || !editingItem || busyItemId) return
    setBusyItemId(editingItem.item.id)
    setError('')
    try {
      const extractionRef = doc(db, 'meetings', meeting.id, 'extractions', extraction.id)
      const dueIso = editingItem.dueAt ? new Date(`${editingItem.dueAt}T17:00:00`).toISOString() : null
      const updated = await updateExtractionItemReview(db, {
        extractionRef,
        categoryKey: editingItem.categoryKey,
        itemId: editingItem.item.id,
        patch: {
          title: editingItem.title.trim(),
          context: editingItem.context.trim(),
          ownerId: editingItem.ownerId || null,
          ownerName: editingItem.ownerId ? editingItem.item.ownerName : null,
          ownerExplicitlyUnassigned: !editingItem.ownerId,
          dueAt: dueIso,
          reviewStatus: 'edited',
        },
        userId: user.uid,
      })
      updateLocalItem(editingItem.categoryKey, updated)
      setEditingItem(null)
    } catch (err) {
      setError(err?.message || 'Could not save edit.')
    } finally {
      setBusyItemId(null)
    }
  }

  /**
   * Save just the owner selection for an unresolved/ambiguous item without
   * entering full edit mode. Persists the chosen UID via updateExtractionItemReview
   * and updates local state so the UI immediately reflects the resolved state.
   */
  const handleSaveQuickOwner = async (categoryKey, item) => {
    if (!extraction || !quickOwner || busyItemId) return
    if (quickOwner.itemId !== item.id) return
    setBusyItemId(item.id)
    setError('')
    try {
      const extractionRef = doc(db, 'meetings', meeting.id, 'extractions', extraction.id)
      // selectedUid === '' means user explicitly chose Unassigned
      const chosenUid = quickOwner.selectedUid || null
      if (chosenUid && !members.some((m) => m.id === chosenUid)) {
        throw new Error('Selected member is not in this project.')
      }
      const updated = await updateExtractionItemReview(db, {
        extractionRef,
        categoryKey,
        itemId: item.id,
        patch: {
          ownerId: chosenUid,
          ownerName: chosenUid ? item.ownerName : null,
          ownerExplicitlyUnassigned: !chosenUid,
          reviewStatus: item.reviewStatus === 'pending' ? 'pending' : item.reviewStatus,
        },
        userId: user.uid,
      })
      updateLocalItem(categoryKey, updated)
      setQuickOwner(null)
    } catch (err) {
      setError(err?.message || 'Could not save owner selection.')
    } finally {
      setBusyItemId(null)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Meeting outcome review"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-2xl flex-col overflow-hidden border-l border-[#30242F]/12 bg-white text-[#20201F] dark:border-[#A1A19A]/16 dark:bg-[#20201F] dark:text-[#F3F3EE]"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[#30242F]/10 px-5 py-4 dark:border-[#A1A19A]/14 sm:px-7">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-[#686861] dark:text-[#9A9A93]">
              {project?.title || project?.name || meeting.projectName || (meeting.visibility === 'project' ? 'Project meeting' : 'Private meeting')} · Local rule-based extraction
            </p>
            <h2 className="mt-1 break-words text-xl font-semibold">{meeting.title}</h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#686861] transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] dark:text-[#9A9A93] dark:hover:bg-white/10 dark:focus-visible:ring-[#A1A19A] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-7">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="meeting-notes-input" className="text-[13px] font-medium">
                Meeting notes / transcript
              </label>
              <span className="font-mono-tabular text-xs text-[#686861] dark:text-[#9A9A93]">
                {notes.length.toLocaleString()} / 50,000 chars
              </span>
            </div>
            <textarea
              id="meeting-notes-input"
              rows={6}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Paste transcript lines or notes (e.g. [10:15] Alice: I will ship the auth module by Friday.)"
              className="mt-1.5 w-full rounded-xl border border-[#30242F]/12 bg-[#F7F7F4] p-3 text-[13px] text-[#20201F] outline-none transition-colors focus-visible:border-[#5E3A5C] focus-visible:ring-2 focus-visible:ring-[#5E3A5C]/20 dark:border-[#A1A19A]/15 dark:bg-[#151514] dark:text-[#F3F3EE] dark:focus-visible:border-[#A1A19A] dark:focus-visible:ring-[#A1A19A]/25"
            />
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={savingNotes}
                onClick={handleSaveNotes}
                className="h-9 rounded-lg border border-[#30242F]/15 px-3.5 text-[13px] font-medium transition-colors hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] disabled:opacity-50 dark:border-[#A1A19A]/20 dark:hover:bg-white/[0.06] dark:focus-visible:ring-[#A1A19A] cursor-pointer"
              >
                {savingNotes ? 'Saving…' : 'Save notes'}
              </button>
              <button
                type="button"
                disabled={extracting || !notes.trim()}
                onClick={handleTriggerExtract}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#5E3A5C] px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-[#7A4D78] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] disabled:opacity-50 dark:focus-visible:ring-[#A1A19A] cursor-pointer"
              >
                <RefreshCw size={14} className={extracting ? 'animate-spin' : ''} />
                {extracting ? 'Extracting…' : extraction ? 'Re-extract outcomes' : 'Extract outcomes'}
              </button>
              {meeting.projectId && (
                <Link
                  to={`/commitments?project=${meeting.projectId}`}
                  className="ml-auto text-[13px] font-medium text-[#5E3A5C] underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] rounded dark:text-[#D2D2CC] dark:focus-visible:ring-[#A1A19A]"
                >
                  Open Commitment Ledger
                </Link>
              )}
            </div>
          </div>

        {isOutdated && (
          <p className="mt-4 flex items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-800 dark:text-amber-200">
            <CircleAlert size={15} className="shrink-0" />
            <span>Notes changed since last extraction. Re-extract to update suggestions.</span>
          </p>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/[0.06] px-3.5 py-2.5 text-[13px] text-red-800 dark:text-red-200">
            {error}
          </p>
        )}
        {notice && (
          <p className="mt-4 rounded-xl border border-[#30242F]/10 bg-[#F7F7F4] px-3.5 py-2.5 text-[13px] dark:border-[#A1A19A]/15 dark:bg-[#151514]">
            {notice}
          </p>
        )}

        <div className="mt-6 space-y-6">
          {loadingExtraction ? (
            <p className="text-sm text-[#686861] dark:text-[#9A9A93]">Loading saved review…</p>
          ) : !extraction ? (
            <div className="rounded-xl border border-[#30242F]/10 bg-[#F7F7F4] p-5 text-center text-sm text-[#686861] dark:border-[#A1A19A]/14 dark:bg-[#151514] dark:text-[#9A9A93]">
              <FileText size={18} className="mx-auto mb-2 opacity-70" />
              Ready to extract. Save notes and click <strong>Extract outcomes</strong>.
            </div>
          ) : extraction.status === 'failed' ? (
            <div className="rounded-xl border border-red-500/20 bg-red-500/[0.06] p-4 text-sm">
              <p className="font-medium text-red-800 dark:text-red-200">Extraction failed</p>
              <p className="mt-1 text-red-700 dark:text-red-300">{extraction.errorMessage}</p>
              <button
                type="button"
                onClick={() => performExtract(true)}
                className="mt-3 h-8 rounded-lg border border-red-500/30 px-3 text-[13px] font-medium"
              >
                Retry extraction
              </button>
            </div>
          ) : totalOutcomes === 0 ? (
            <p className="rounded-xl border border-[#30242F]/10 bg-[#F7F7F4] p-4 text-sm text-[#686861] dark:border-[#A1A19A]/14 dark:bg-[#151514] dark:text-[#9A9A93]">
              No decisions, commitments, open questions, or follow-ups were detected with sufficient evidence.
            </p>
          ) : (
            SECTIONS.map((sec) => {
              const items = extraction[sec.key] || []
              return (
                <section key={sec.key}>
                  <h3 className="text-sm font-semibold">
                    {sec.label} <span className="ml-1 text-xs font-normal text-[#686861] dark:text-[#9A9A93]">({items.length})</span>
                  </h3>
                  {items.length === 0 ? (
                    <p className="mt-2 text-xs text-[#686861] dark:text-[#9A9A93]">{sec.empty}</p>
                  ) : (
                    <div className="mt-2 space-y-2.5">
                      {items.map((item) => {
                        const isEditingThis = editingItem?.item.id === item.id
                        // Compute owner resolution state once per item render
                        const iState = (sec.key === 'proposedCommitments' || sec.key === 'followUps')
                          ? ownerState(item)
                          : null
                        const ownerNeedsAction = iState && (iState.status === 'unresolved' || iState.status === 'ambiguous' || iState.status === 'invalid')
                        const isQuickOwnerOpen = quickOwner?.itemId === item.id
                        return (
                          <div
                            key={item.id}
                            className="rounded-xl border border-[#30242F]/12 bg-[#F7F7F4]/70 p-3.5 dark:border-[#A1A19A]/15 dark:bg-[#151514]"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <p className="min-w-0 flex-1 break-words text-sm font-medium">{item.title}</p>
                              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                <span className="rounded-full bg-black/5 px-2 py-0.5 text-[11px] capitalize dark:bg-white/10">
                                  {item.confidence}
                                </span>
                                <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] ${STATUS_BADGE[item.reviewStatus] || STATUS_BADGE.pending}`}>
                                  <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[item.reviewStatus] || STATUS_DOT.pending}`} aria-hidden="true" />
                                  {STATUS_LABEL[item.reviewStatus] || item.reviewStatus}
                                </span>
                              </div>
                            </div>

                            {item.context && (
                              <p className="mt-1 break-words text-xs text-[#686861] dark:text-[#9A9A93]">{item.context}</p>
                            )}

                            {(sec.key === 'proposedCommitments' || sec.key === 'followUps') && (
                              <div className="mt-1.5 text-xs text-[#525252] dark:text-[#A1A19A]">
                                <span className="flex flex-wrap items-center gap-1.5">
                                  <span>Owner:</span>
                                  <OwnerStatePill ownerState={iState} ownerName={iState?.displayName} profilesLoading={profilesLoading} />
                                  <span>· Due:</span>
                                  <strong>{item.dueAt ? new Date(item.dueAt).toLocaleDateString() : 'None'}</strong>
                                </span>

                                {/* Inline quick-select for unresolved/ambiguous — no full edit mode needed */}
                                {ownerNeedsAction && item.reviewStatus !== 'approved' && item.reviewStatus !== 'rejected' && (
                                  isQuickOwnerOpen ? (
                                    <div className="mt-2 flex flex-wrap items-center gap-2">
                                      <Select
                                        ariaLabel="Select owner"
                                        value={quickOwner.selectedUid}
                                        onChange={(val) => setQuickOwner({ itemId: item.id, selectedUid: val })}
                                        options={[
                                          { value: '', label: 'Unassigned' },
                                          ...members.map((m) => ({ value: m.id, label: m.name })),
                                        ]}
                                        className="h-8 text-[12px]"
                                      />
                                      <button
                                        type="button"
                                        disabled={busyItemId === item.id}
                                        onClick={() => handleSaveQuickOwner(sec.key, item)}
                                        className="h-8 rounded-md bg-[#5E3A5C] px-2.5 text-[12px] font-medium text-white disabled:opacity-50"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setQuickOwner(null)}
                                        className="h-8 rounded-md border border-[#30242F]/15 px-2.5 text-[12px] dark:border-[#A1A19A]/20"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setQuickOwner({ itemId: item.id, selectedUid: item.ownerId || '' })}
                                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#5E3A5C] underline dark:text-[#D2D2CC]"
                                    >
                                      Select owner
                                    </button>
                                  )
                                )}
                              </div>
                            )}

                            {item.evidenceQuote && (
                              <blockquote className="mt-2 break-words border-l-2 border-[#5E3A5C]/40 pl-2.5 text-xs italic text-[#686861] dark:border-[#A1A19A]/40 dark:text-[#9A9A93]">
                                “{item.evidenceQuote}”
                                {item.evidenceTimestamp ? ` (${item.evidenceTimestamp})` : ''}
                              </blockquote>
                            )}

                            {item.uncertaintyReason && (
                              <p className="mt-1.5 break-words text-xs text-amber-700 dark:text-amber-300">
                                {item.uncertaintyReason}
                              </p>
                            )}

                            {isEditingThis ? (
                              <form onSubmit={handleSaveEdit} className="mt-3 space-y-2.5 border-t border-black/10 pt-3 dark:border-white/10">
                                <label className="grid gap-1 text-xs font-medium text-[#525252] dark:text-[#A1A19A]">
                                  <span>Title</span>
                                  <input
                                    required
                                    value={editingItem.title}
                                    onChange={(e) => setEditingItem({ ...editingItem, title: e.target.value })}
                                    className={fieldClass}
                                    placeholder="Title"
                                  />
                                </label>
                                <label className="grid gap-1 text-xs font-medium text-[#525252] dark:text-[#A1A19A]">
                                  <span>Context</span>
                                  <input
                                    value={editingItem.context}
                                    onChange={(e) => setEditingItem({ ...editingItem, context: e.target.value })}
                                    className={fieldClass}
                                    placeholder="Context"
                                  />
                                </label>
                                {(sec.key === 'proposedCommitments' || sec.key === 'followUps') && (
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <div className="grid gap-1 text-xs font-medium text-[#525252] dark:text-[#A1A19A]">
                                      <span>Owner</span>
                                      <Select
                                        ariaLabel="Owner"
                                        value={editingItem.ownerId}
                                        onChange={(val) => setEditingItem({ ...editingItem, ownerId: val })}
                                        options={[
                                          { value: '', label: 'Unassigned' },
                                          ...members.map((m) => ({ value: m.id, label: m.name })),
                                        ]}
                                        className="h-9 w-full"
                                      />
                                    </div>
                                    <label className="grid gap-1 text-xs font-medium text-[#525252] dark:text-[#A1A19A]">
                                      <span>Due date</span>
                                      <input
                                        type="date"
                                        value={editingItem.dueAt}
                                        onChange={(e) => setEditingItem({ ...editingItem, dueAt: e.target.value })}
                                        className={fieldClass}
                                      />
                                    </label>
                                  </div>
                                )}
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingItem(null)}
                                    className="h-8 rounded-lg border border-[#30242F]/15 px-3 text-xs font-medium hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] dark:border-[#A1A19A]/20 dark:hover:bg-white/10 dark:focus-visible:ring-[#A1A19A] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={busyItemId === item.id || !editingItem.title.trim()}
                                    className="h-8 rounded-lg bg-[#5E3A5C] px-3 text-xs font-medium text-white hover:bg-[#7A4D78] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] disabled:opacity-50 dark:focus-visible:ring-[#A1A19A] cursor-pointer"
                                  >
                                    Save edit
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <div className="mt-3 flex flex-wrap items-center gap-2">
                                {item.reviewStatus !== 'approved' && item.reviewStatus !== 'rejected' && (
                                  <button
                                    type="button"
                                    disabled={
                                      busyItemId === item.id ||
                                      (sec.key === 'proposedCommitments' && !meeting.projectId) ||
                                      (sec.key === 'proposedCommitments' && ownerNeedsAction)
                                    }
                                    onClick={() => handleApprove(sec.key, item)}
                                    className="inline-flex h-7 items-center gap-1 rounded-md bg-[#5E3A5C] px-2.5 text-xs font-medium text-white hover:bg-[#7A4D78] disabled:opacity-50"
                                  >
                                    <Check size={12} /> Approve
                                  </button>
                                )}
                                {item.reviewStatus !== 'approved' && (
                                  <button
                                    type="button"
                                    disabled={busyItemId === item.id}
                                    onClick={() =>
                                      setEditingItem({
                                        categoryKey: sec.key,
                                        item,
                                        title: item.title,
                                        context: item.context || '',
                                        ownerId: item.ownerId || '',
                                        dueAt: item.dueAt ? item.dueAt.slice(0, 10) : '',
                                      })
                                    }
                                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[#30242F]/15 px-2.5 text-xs font-medium hover:bg-black/5 dark:border-[#A1A19A]/20 dark:hover:bg-white/10"
                                  >
                                    <Pencil size={12} /> Edit
                                  </button>
                                )}
                                {item.reviewStatus !== 'rejected' && item.reviewStatus !== 'approved' && (
                                  <button
                                    type="button"
                                    disabled={busyItemId === item.id}
                                    onClick={() => handleReject(sec.key, item)}
                                    className="h-7 rounded-md border border-[#30242F]/15 px-2.5 text-xs text-[#686861] hover:bg-black/5 dark:border-[#A1A19A]/20 dark:text-[#9A9A93] dark:hover:bg-white/10"
                                  >
                                    Reject
                                  </button>
                                )}
                                {sec.key === 'proposedCommitments' && item.reviewStatus === 'approved' && item.approvedCommitmentId && meeting.projectId && (
                                  <Link
                                    to={`/commitments?project=${meeting.projectId}&commitment=${item.approvedCommitmentId}`}
                                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[#30242F]/15 px-2.5 text-xs font-medium text-[#5E3A5C] hover:bg-black/5 dark:border-[#A1A19A]/20 dark:text-[#D2D2CC] dark:hover:bg-white/10"
                                  >
                                    View in Ledger
                                  </Link>
                                )}
                                {sec.key === 'proposedCommitments' && !meeting.projectId && (
                                  <span className="text-[11px] text-[#686861] dark:text-[#9A9A93]">
                                    Project required to approve into ledger
                                  </span>
                                )}
                                {sec.key === 'proposedCommitments' && meeting.projectId && ownerNeedsAction && item.reviewStatus !== 'approved' && item.reviewStatus !== 'rejected' && (
                                  <span className="text-[11px] text-amber-700 dark:text-amber-300">
                                    Select an owner or choose Unassigned before approving.
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>
              )
            })
          )}
        </div>

        </div>
        <ConfirmModal
          isOpen={confirmReextract}
          onClose={() => setConfirmReextract(false)}
          onConfirm={() => performExtract(true)}
          title="Re-extract outcomes?"
          message="Your approved, edited, and rejected review decisions will be preserved."
          confirmText="Re-extract"
        />
      </section>
    </div>
  )
}
