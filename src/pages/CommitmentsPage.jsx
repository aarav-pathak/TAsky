import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { collection, doc, getDoc, getDocs, limit, onSnapshot, query, serverTimestamp, where } from 'firebase/firestore'
import { Archive, ArrowLeft, ArrowRight, CalendarClock, CircleAlert, Link2, Plus, Search, Trash2, X } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { db } from '../lib/firebase'
import { useUserProfiles } from '../hooks/useUserProfiles'
import { useAccessibleProjects } from '../lib/firestoreQueries'
import { buildProjectMembers, commitmentEventId, commitmentEventType, COMMITMENT_STATUSES, dateEventValue, filterAndSortCommitments, getCommitmentPulse, isCommitmentArchived, isCommitmentOverdue, needsCommitmentReview } from '../lib/commitments'
import { fetchArchivedCommitmentsPage, fetchCommitmentEventsPage, mergeUniqueById, saveCommitmentAtomically, transitionCommitmentArchiveAtomically } from '../lib/commitmentWrites'
import ConfirmModal from '../components/ui/ConfirmModal'
import { Select } from '../components/ui/select'
import DateTimePicker from '../components/ui/datetime-picker'

const emptyForm = () => ({ title: '', description: '', status: 'active', ownerId: '', currentDueAt: '', linkedTaskId: '', sourceMeetingTitle: '', evidenceQuote: '', evidenceTimestamp: '', reviewRequired: false, createTask: false })
const dateInputValue = (value) => {
  if (!value) return ''
  const date = value?.toDate ? value.toDate() : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}
const statusLabel = (status) => status.replace('_', ' ').replace(/^./, (letter) => letter.toUpperCase())
const statusStyle = (status, overdue) => overdue ? 'bg-red-500/10 text-red-700 dark:text-red-300' : ({
  active: 'bg-[#5E3A5C]/10 text-[#5E3A5C] dark:bg-[#A1A19A]/10 dark:text-[#D2D2CC]',
  at_risk: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  blocked: 'bg-red-500/10 text-red-700 dark:text-red-300',
  fulfilled: 'bg-green-500/10 text-green-700 dark:text-green-300',
  cancelled: 'bg-black/5 text-[#777] dark:bg-white/10',
  superseded: 'bg-black/5 text-[#777] dark:bg-white/10',
})[status] || 'bg-black/5 text-[#777] dark:bg-white/10'
const displayDate = (value) => {
  if (!value) return 'No due date'
  const date = value?.toDate ? value.toDate() : new Date(value)
  return Number.isNaN(date.getTime()) ? 'No due date' : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}
const formatHistoryDate = (value) => {
  if (!value) return 'No date'
  const date = value?.toDate ? value.toDate() : new Date(value)
  return Number.isNaN(date.getTime()) ? 'No date' : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

const statusDot = (status) => ({
  active: 'bg-[#5E3A5C] dark:bg-[#A1A19A]',
  at_risk: 'bg-amber-500',
  blocked: 'bg-red-500',
  fulfilled: 'bg-emerald-500',
  cancelled: 'bg-[#737373]',
  superseded: 'bg-[#737373]',
})[status] || 'bg-[#737373]'

const filterOptions = [
  { value: 'all', label: 'All commitments' },
  { value: 'active', label: 'Active', dot: 'bg-[#5E3A5C] dark:bg-[#A1A19A]' },
  { value: 'dueSoon', label: 'Due soon', dot: 'bg-amber-500' },
  { value: 'overdue', label: 'Overdue', dot: 'bg-red-500' },
  { value: 'blocked', label: 'Blocked', dot: 'bg-red-500' },
  { value: 'completed', label: 'Completed', dot: 'bg-emerald-500' },
]

const labelClass = 'grid min-w-0 gap-1.5 text-[13px] font-medium text-[#20201F] dark:text-[#F3F3EE]'
const fieldClass =
  'h-10 w-full min-w-0 rounded-xl border border-[#30242F]/12 bg-[#F7F7F4]/85 px-3 text-[13px] font-normal text-[#20201F] placeholder:text-[#686861]/70 outline-none transition-colors focus-visible:border-[#5E3A5C] focus-visible:ring-2 focus-visible:ring-[#5E3A5C]/20 dark:border-[#A1A19A]/15 dark:bg-[#292926]/90 dark:text-[#F3F3EE] dark:placeholder:text-[#9A9A93]/70 dark:focus-visible:border-[#A1A19A] dark:focus-visible:ring-[#A1A19A]/25'
const textareaClass =
  'w-full min-w-0 rounded-xl border border-[#30242F]/12 bg-[#F7F7F4]/85 p-3 text-[13px] font-normal text-[#20201F] placeholder:text-[#686861]/70 outline-none transition-colors focus-visible:border-[#5E3A5C] focus-visible:ring-2 focus-visible:ring-[#5E3A5C]/20 dark:border-[#A1A19A]/15 dark:bg-[#292926]/90 dark:text-[#F3F3EE] dark:placeholder:text-[#9A9A93]/70 dark:focus-visible:border-[#A1A19A] dark:focus-visible:ring-[#A1A19A]/25'
export default function CommitmentsPage() {
  const { user } = useAuth()
  const projects = useAccessibleProjects(db, user)
  const [searchParams, setSearchParams] = useSearchParams()
  const projectId = searchParams.get('project')
  const commitmentParam = searchParams.get('commitment')
  const project = projects.find((item) => item.id === projectId)
  const memberIds = useMemo(() => {
    const ids = [project?.leaderId, ...(project?.memberIds || [])]
    return [...new Set(ids.filter((id) => id && !id.startsWith('pending_')))]
  }, [project])
  const { byUid, loading: profilesLoading } = useUserProfiles(memberIds, Boolean(project))
  const members = useMemo(() => buildProjectMembers(project, byUid), [project, byUid])
  const ownerDisplay = (ownerId) => {
    if (!ownerId) return 'Unassigned'
    if (profilesLoading) return 'Loading member…'
    const member = members.find((item) => item.id === ownerId)
    return member ? member.name : 'Member unavailable'
  }
  const [commitments, setCommitments] = useState([])
  const [archivedCommitments, setArchivedCommitments] = useState([])
  const [archivedCursor, setArchivedCursor] = useState(null)
  const [archivedHasMore, setArchivedHasMore] = useState(false)
  const [archivedLoading, setArchivedLoading] = useState(false)
  const [archivedLoadingMore, setArchivedLoadingMore] = useState(false)
  const [archivedError, setArchivedError] = useState('')
  const [tasks, setTasks] = useState([])
  const [tasksLoading, setTasksLoading] = useState(false)
  const [selectedLinkedTaskTitle, setSelectedLinkedTaskTitle] = useState('')
  const [sourceMeetingAccessible, setSourceMeetingAccessible] = useState(null)
  const [events, setEvents] = useState([])
  const [eventsCursor, setEventsCursor] = useState(null)
  const [eventsHasMore, setEventsHasMore] = useState(false)
  const [eventsLoading, setEventsLoading] = useState(false)
  const [eventsLoadingMore, setEventsLoadingMore] = useState(false)
  const [eventsError, setEventsError] = useState('')
  const [loading, setLoading] = useState(true)
  const [readError, setReadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [taskSearch, setTaskSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const operationRefs = useRef(null)
  const savingRef = useRef(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [createTaskConfirm, setCreateTaskConfirm] = useState(false)
  const [notice, setNotice] = useState('')
  const [now, setNow] = useState(Date.now)
  const [accessTimedOut, setAccessTimedOut] = useState(false)
  const [commitmentLinkError, setCommitmentLinkError] = useState('')
  const linkedCommitmentRef = useRef(null)

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    setAccessTimedOut(false)
    if (!projectId || project) return
    const timer = setTimeout(() => setAccessTimedOut(true), 5000)
    return () => clearTimeout(timer)
  }, [projectId, project])

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return
      setFormOpen(false)
      setSelected(null)
      setEditing(null)
      setDeleteTarget(null)
      setCreateTaskConfirm(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [])

  useEffect(() => {
    if (!projectId || !project) return
    setLoading(true)
    setReadError('')
    setArchivedCommitments([])
    setArchivedCursor(null)
    setArchivedHasMore(false)
    setArchivedError('')
    const activeQuery = query(
      collection(db, 'projects', projectId, 'commitments'),
      where('isArchived', '==', false)
    )
    const stopCommitments = onSnapshot(activeQuery, (snapshot) => {
      setCommitments(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })))
      setLoading(false)
    }, (err) => {
      console.error('Commitments listener failed:', err)
      setReadError('Could not load commitments. Check project access and connection.')
      setLoading(false)
    })
    return () => { stopCommitments() }
  }, [projectId, project])

  useEffect(() => {
    if (!projectId || !project || filter !== 'archived') return
    let cancelled = false
    setArchivedLoading(true)
    setArchivedError('')
    fetchArchivedCommitmentsPage(collection(db, 'projects', projectId, 'commitments'), { pageSize: 20 })
      .then((page) => {
        if (cancelled) return
        setArchivedCommitments(page.items)
        setArchivedCursor(page.lastDoc)
        setArchivedHasMore(page.hasMore)
      })
      .catch((err) => {
        if (cancelled) return
        console.error('Archived commitments load failed:', err)
        setArchivedError('Could not load archived commitments. Check project access and connection.')
      })
      .finally(() => {
        if (!cancelled) setArchivedLoading(false)
      })
    return () => { cancelled = true }
  }, [projectId, project, filter])

  const loadMoreArchived = async () => {
    if (!projectId || !archivedCursor || archivedLoadingMore) return
    setArchivedLoadingMore(true)
    setArchivedError('')
    try {
      const page = await fetchArchivedCommitmentsPage(collection(db, 'projects', projectId, 'commitments'), {
        pageSize: 20,
        cursor: archivedCursor,
      })
      setArchivedCommitments((prev) => mergeUniqueById(prev, page.items))
      setArchivedCursor(page.lastDoc)
      setArchivedHasMore(page.hasMore)
    } catch (err) {
      console.error('Archived commitments pagination failed:', err)
      setArchivedError('Could not load more archived commitments.')
    } finally {
      setArchivedLoadingMore(false)
    }
  }

  useEffect(() => {
    if (!projectId || !selected?.id) {
      setEvents([])
      setEventsCursor(null)
      setEventsHasMore(false)
      setEventsLoading(false)
      setEventsError('')
      return
    }
    let cancelled = false
    setEvents([])
    setEventsCursor(null)
    setEventsHasMore(false)
    setEventsLoading(true)
    setEventsError('')
    fetchCommitmentEventsPage(collection(db, 'projects', projectId, 'commitments', selected.id, 'events'), { pageSize: 50 })
      .then((page) => {
        if (cancelled) return
        setEvents(page.items)
        setEventsCursor(page.lastDoc)
        setEventsHasMore(page.hasMore)
      })
      .catch((err) => {
        if (cancelled) return
        console.error('Commitment history load failed:', err)
        setEventsError('Could not load commitment history.')
      })
      .finally(() => {
        if (!cancelled) setEventsLoading(false)
      })
    return () => { cancelled = true }
  }, [projectId, selected?.id])

  const loadMoreEvents = async () => {
    if (!projectId || !selected?.id || !eventsCursor || eventsLoadingMore) return
    setEventsLoadingMore(true)
    setEventsError('')
    try {
      const page = await fetchCommitmentEventsPage(collection(db, 'projects', projectId, 'commitments', selected.id, 'events'), {
        pageSize: 50,
        cursor: eventsCursor,
      })
      setEvents((prev) => mergeUniqueById(prev, page.items))
      setEventsCursor(page.lastDoc)
      setEventsHasMore(page.hasMore)
    } catch (err) {
      console.error('Commitment history pagination failed:', err)
      setEventsError('Could not load older commitment history.')
    } finally {
      setEventsLoadingMore(false)
    }
  }

  useEffect(() => {
    if (!formOpen || !projectId || !project) {
      setTasks([])
      setTasksLoading(false)
      return
    }
    let cancelled = false
    setTasksLoading(true)
    getDocs(query(collection(db, 'tasks'), where('projectId', '==', projectId), limit(50)))
      .then(async (snapshot) => {
        if (cancelled) return
        const loaded = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
        if (editing?.linkedTaskId && !loaded.some((task) => task.id === editing.linkedTaskId)) {
          const linkedSnap = await getDoc(doc(db, 'tasks', editing.linkedTaskId))
          if (!cancelled && linkedSnap.exists() && linkedSnap.data().projectId === projectId) {
            loaded.unshift({ id: linkedSnap.id, ...linkedSnap.data() })
          }
        }
        if (!cancelled) setTasks(loaded)
      })
      .catch((err) => {
        if (cancelled) return
        console.error('Project tasks load failed:', err)
      })
      .finally(() => {
        if (!cancelled) setTasksLoading(false)
      })
    return () => { cancelled = true }
  }, [formOpen, projectId, project, editing?.linkedTaskId])

  useEffect(() => {
    if (!commitmentParam) {
      linkedCommitmentRef.current = null
      return
    }
    if (!projectId || !project) return
    const requestKey = `${projectId}/${commitmentParam}`
    if (linkedCommitmentRef.current === requestKey) return
    linkedCommitmentRef.current = requestKey

    let cancelled = false
    const clearDeepLink = () => {
      const next = new URLSearchParams(searchParams)
      next.delete('commitment')
      setSearchParams(next, { replace: true })
    }
    const match = commitments.find((item) => item.id === commitmentParam)
    if (match) {
      setSelected(match)
      setCommitmentLinkError('')
      clearDeepLink()
      return () => {
      cancelled = true
      linkedCommitmentRef.current = null
    }
    }

    getDoc(doc(db, 'projects', projectId, 'commitments', commitmentParam))
      .then((snapshot) => {
        if (cancelled) return
        if (!snapshot.exists() || snapshot.data().projectId !== projectId) {
          throw new Error('Commitment unavailable.')
        }
        setSelected({ id: snapshot.id, ...snapshot.data() })
        setCommitmentLinkError('')
      })
      .catch((err) => {
        if (cancelled) return
        console.error('Linked commitment load failed:', err)
        setCommitmentLinkError('Commitment unavailable or access denied.')
      })
      .finally(() => {
        if (!cancelled) clearDeepLink()
      })
    return () => {
      cancelled = true
      linkedCommitmentRef.current = null
    }
  }, [commitmentParam, commitments, projectId, project, searchParams, setSearchParams])

  useEffect(() => {
    const linkedTaskId = selected?.linkedTaskId
    if (!linkedTaskId || !projectId) {
      setSelectedLinkedTaskTitle('')
      return
    }
    let cancelled = false
    getDoc(doc(db, 'tasks', linkedTaskId))
      .then((snap) => {
        if (cancelled) return
        if (snap.exists() && snap.data().projectId === projectId) {
          setSelectedLinkedTaskTitle(snap.data().title || 'Untitled task')
        } else {
          setSelectedLinkedTaskTitle('Task unavailable')
        }
      })
      .catch(() => {
        if (!cancelled) setSelectedLinkedTaskTitle('Task unavailable')
      })
    return () => { cancelled = true }
  }, [selected?.linkedTaskId, projectId])

  useEffect(() => {
    const sourceMeetingId = selected?.sourceMeetingId
    if (!sourceMeetingId || !projectId) {
      setSourceMeetingAccessible(null)
      return
    }

    let cancelled = false
    setSourceMeetingAccessible(null)
    getDoc(doc(db, 'meetings', sourceMeetingId))
      .then((snapshot) => {
        if (cancelled) return
        setSourceMeetingAccessible(snapshot.exists() && snapshot.data().projectId === projectId)
      })
      .catch(() => {
        if (!cancelled) setSourceMeetingAccessible(false)
      })
    return () => { cancelled = true }
  }, [selected?.sourceMeetingId, projectId])

  const pulse = useMemo(() => getCommitmentPulse(commitments, now), [commitments, now])
  const visible = useMemo(
    () => filterAndSortCommitments(filter === 'archived' ? archivedCommitments : commitments, filter, search, now),
    [commitments, archivedCommitments, filter, search, now]
  )
  const openNew = () => { operationRefs.current = null; setTaskSearch(''); setEditing(null); setForm(emptyForm()); setNotice(''); setSaveError(''); setFormOpen(true) }
  const openEdit = (item) => {
    operationRefs.current = null
    setSaveError('')
    setTaskSearch(tasks.find((task) => task.id === item.linkedTaskId)?.title || '')
    setFormOpen(true)
    setEditing(item)
    setForm({
      title: item.title || '', description: item.description || '', status: item.status || 'active', ownerId: item.ownerId || '',
      currentDueAt: dateInputValue(item.currentDueAt), linkedTaskId: item.linkedTaskId || '', sourceMeetingTitle: item.sourceMeetingId ? '' : item.sourceMeetingTitle || '',
      evidenceQuote: item.evidenceQuote || '', evidenceTimestamp: item.evidenceTimestamp || '', reviewRequired: item.reviewRequired === true, createTask: false,
    })
    setSelected(null)
    setNotice('')
  }

  const save = async (makeTask = false) => {
    if (savingRef.current || !project) return
    if (!form.title.trim()) { setSaveError('Enter a commitment title.'); return }
    if (form.createTask && !makeTask) { setCreateTaskConfirm(true); return }
    savingRef.current = true
    setSaving(true)
    setSaveError('')
    let saveStep = 'checking commitment history'
    try {
      const operation = operationRefs.current || (operationRefs.current = {
        id: crypto.randomUUID().replaceAll('-', ''),
        commitment: editing ? doc(db, 'projects', projectId, 'commitments', editing.id) : doc(collection(db, 'projects', projectId, 'commitments')),
        task: doc(collection(db, 'tasks')),
      })
      const ref = operation.commitment
      const eventRef = doc(db, 'projects', projectId, 'commitments', ref.id, 'events', commitmentEventId(operation.id))
      const dueAt = form.currentDueAt ? new Date(form.currentDueAt) : null
      const owner = members.find((member) => member.id === form.ownerId)
      const selectedTask = form.linkedTaskId ? tasks.find((task) => task.id === form.linkedTaskId) : null
      if (!makeTask && form.linkedTaskId) {
        if (!selectedTask) throw new Error('Linked task is unavailable. Reload the task list and try again.')
        if (selectedTask.projectId !== projectId) throw new Error('Linked task must belong to this project.')
      }
      const linkedTaskId = makeTask ? operation.task.id : (form.linkedTaskId || null)
      const next = {
        projectId, title: form.title.trim(), description: form.description.trim(), status: form.status,
        ownerId: owner?.id || null,
        originalDueAt: editing ? editing.originalDueAt ?? null : dueAt,
        currentDueAt: dueAt, linkedTaskId,
        sourceMeetingTitle: editing?.sourceMeetingId ? editing.sourceMeetingTitle || null : form.sourceMeetingTitle.trim() || null,
        sourceMeetingId: editing?.sourceMeetingId || null,
        evidenceQuote: form.evidenceQuote.trim() || null,
        evidenceTimestamp: form.evidenceTimestamp.trim() || null,
        reviewRequired: form.reviewRequired, updatedAt: serverTimestamp(),
        ...(editing ? { revision: (editing.revision || 0) + 1, isArchived: isCommitmentArchived(editing) } : { createdBy: user.uid, createdAt: serverTimestamp(), schemaVersion: 1, revision: 1, isArchived: false, deletedAt: null, deletedBy: null }),
      }
      let eventData
      if (!editing) {
        eventData = { commitmentId: ref.id, projectId, type: 'created', actorId: user.uid, createdAt: serverTimestamp() }
      } else {
        const fields = ['title', 'description', 'status', 'ownerId', 'currentDueAt', 'linkedTaskId', 'sourceMeetingTitle', 'evidenceQuote', 'evidenceTimestamp', 'reviewRequired']
        const changed = []
        let singleChange
        for (const field of fields) {
          const before = field === 'currentDueAt' ? editing[field]?.toMillis?.() ?? (editing[field] ? new Date(editing[field]).getTime() : null) : editing[field] ?? null
          const after = field === 'currentDueAt' ? dueAt?.getTime() ?? null : next[field] ?? null
          if (before === after) continue
          changed.push(field)
          singleChange = {
            field,
            previousValue: field === 'currentDueAt' ? dateEventValue(before) : before,
            newValue: field === 'currentDueAt' ? dateEventValue(after) : after,
          }
        }
        if (!changed.length) {
          setNotice('No changes to save.')
          return
        }
        eventData = {
          commitmentId: ref.id, projectId,
          type: changed.length === 1 ? commitmentEventType([{ field: changed[0] }], editing.status, next.status) : 'edited',
          actorId: user.uid, createdAt: serverTimestamp(),
          ...(changed.length === 1 ? singleChange : { field: 'multiple', reason: `Updated: ${changed.join(', ')}` }),
        }
      }
      next.lastEventId = eventRef.id
      saveStep = 'writing commitment, event, and optional linked task'
      await saveCommitmentAtomically(db, {
        commitmentRef: ref,
        eventRef,
        taskRef: makeTask ? operation.task : null,
        taskData: makeTask ? { title: form.title.trim(), description: form.description.trim(), completed: false, userId: user.uid, createdBy: user.uid, projectId, createdAt: serverTimestamp() } : null,
        linkedTaskRef: !makeTask && form.linkedTaskId ? doc(db, 'tasks', form.linkedTaskId) : null,
        commitmentData: next,
        eventData: { ...eventData, changeSetId: eventRef.id },
        expectedRevision: editing ? editing.revision || 0 : null,
      })
      operationRefs.current = null
      setEditing(null)
      setFormOpen(false)
      setSelected(null)
      setNotice(editing ? 'Commitment updated.' : 'Commitment created.')
      setForm(emptyForm())
    } catch (err) {
      console.error(`Commitment save failed while ${saveStep}:`, err)
      setSaveError(err.code === 'permission-denied'
        ? `Firestore denied ${saveStep}. Check project membership and linked task access.`
        : err.message || 'Could not save commitment.')
    } finally {
      savingRef.current = false
      setSaving(false)
      setCreateTaskConfirm(false)
    }
  }

  const removeCommitment = async (item) => {
    if (!item || !project || deleting) return
    setDeleting(true)
    setSaveError('')
    try {
      const commitmentRef = doc(db, 'projects', projectId, 'commitments', item.id)
      await transitionCommitmentArchiveAtomically(db, {
        commitmentRef,
        actorId: user.uid,
        expectedRevision: item.revision || 0,
        targetArchived: true,
      })
      if (selected?.id === item.id) setSelected(null)
      if (editing?.id === item.id) { setEditing(null); setFormOpen(false) }
      setNotice('Commitment archived.')
    } catch (err) {
      console.error('Commitment archive failed:', err)
      setSaveError(err.code === 'permission-denied'
        ? 'Firestore denied archiving this commitment. Check project membership and deployed rules.'
        : err.message || 'Could not archive commitment.')
    } finally {
      setDeleting(false)
      setDeleteTarget(null)
    }
  }

  const restoreCommitment = async (item) => {
    if (!item || !project || deleting) return
    setDeleting(true)
    setSaveError('')
    try {
      const commitmentRef = doc(db, 'projects', projectId, 'commitments', item.id)
      await transitionCommitmentArchiveAtomically(db, {
        commitmentRef,
        actorId: user.uid,
        expectedRevision: item.revision || 0,
        targetArchived: false,
      })
      setArchivedCommitments((prev) => prev.filter((entry) => entry.id !== item.id))
      setSelected(null)
      setFilter('all')
      setNotice('Commitment restored.')
    } catch (err) {
      console.error('Commitment restore failed:', err)
      setSaveError(err.code === 'permission-denied'
        ? 'Firestore denied restoring this commitment. Check project membership and deployed rules.'
        : err.message || 'Could not restore commitment.')
    } finally {
      setDeleting(false)
    }
  }

  if (!projectId) return <main className="p-6 text-[#20201F] dark:text-[#F3F3EE]">Choose a project from the <Link className="underline" to="/dashboard">dashboard</Link>.</main>
  if (!project && projects.length) return <main className="p-6 text-[#20201F] dark:text-[#F3F3EE]">Project unavailable or access denied. <Link className="underline" to="/dashboard">Return to dashboard</Link>.</main>
  if (!project) return <main role={accessTimedOut ? 'alert' : 'status'} className="p-6 text-[#20201F] dark:text-[#F3F3EE]">{accessTimedOut ? 'Project unavailable or access denied.' : 'Loading project access…'} <Link className="underline" to="/dashboard">Return to dashboard</Link></main>

  return (
    <main className="min-h-full px-4 py-5 md:px-7 md:py-7 text-[#20201F] dark:text-[#F3F3EE]">
      <div className="mx-auto max-w-6xl">
        <Link to={`/dashboard?project=${projectId}`} className="inline-flex items-center gap-2 text-[13px] text-[#686861] dark:text-[#A1A19A] hover:text-[#5E3A5C]"><ArrowLeft size={15} /> {project?.title || 'Project'}</Link>
        <header className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-xs text-[#686861] dark:text-[#A1A19A]">{project.title}</p><h1 className="mt-1 text-2xl font-semibold">Commitments</h1><p className="mt-1 text-sm text-[#686861] dark:text-[#A1A19A]">Promises, owners, due dates, and their change history</p></div>
          <button type="button" onClick={openNew} className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#5E3A5C] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#7A4D78] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A1A19A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#141415]"><Plus size={16} /> New commitment</button>
        </header>
        {commitmentLinkError && (
          <p role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/[0.06] px-3.5 py-2.5 text-sm text-red-800 dark:text-red-200">
            {commitmentLinkError}
          </p>
        )}

        <section
          className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[#30242F]/10 bg-[#30242F]/10 sm:grid-cols-5 dark:border-[#A1A19A]/14 dark:bg-[#A1A19A]/14"
          aria-label="Project pulse"
        >
          {[
            ['Active', pulse.active, 'text-[#20201F] dark:text-[#F3F3EE]', 'bg-[#5E3A5C] dark:bg-[#A1A19A]'],
            ['At risk', pulse.atRisk, pulse.atRisk > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-[#20201F] dark:text-[#F3F3EE]', 'bg-amber-500'],
            ['Due soon', pulse.dueSoon, pulse.dueSoon > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-[#20201F] dark:text-[#F3F3EE]', 'bg-amber-500'],
            ['Overdue', pulse.overdue, pulse.overdue > 0 ? 'text-red-600 dark:text-red-400' : 'text-[#20201F] dark:text-[#F3F3EE]', 'bg-red-500'],
            ['Blocked', pulse.blocked, pulse.blocked > 0 ? 'text-red-600 dark:text-red-400' : 'text-[#20201F] dark:text-[#F3F3EE]', 'bg-red-500'],
          ].map(([label, count, color, dot], index) => (
            <div key={label} className={`bg-white px-4 py-3.5 dark:bg-[#20201F] ${index === 4 ? 'col-span-2 sm:col-span-1' : ''}`}>
              <div className="flex items-center gap-2 text-xs text-[#686861] dark:text-[#9A9A93]">
                {count > 0 && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />}
                <span>{label}</span>
              </div>
              <p className={`mt-1 text-2xl font-medium tabular-nums ${color}`}>{count}</p>
            </div>
          ))}
        </section>

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <section className="min-w-0">
            <div className="flex flex-col gap-3 sm:flex-row">
              <label className="flex h-10 flex-1 items-center gap-2 rounded-xl border border-[#30242F]/12 bg-white/85 px-3 dark:border-[#A1A19A]/15 dark:bg-[#20201F]/90">
                <Search size={15} strokeWidth={1.5} className="text-[#686861] dark:text-[#9A9A93]" />
                <input
                  aria-label="Search commitments"
                  className="w-full bg-transparent text-[13px] text-[#20201F] placeholder:text-[#686861]/75 outline-none dark:text-[#F3F3EE] dark:placeholder:text-[#9A9A93]/75"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search commitments"
                />
              </label>
              <Select
                ariaLabel="Filter commitments"
                value={filter}
                onChange={setFilter}
                options={filterOptions}
                className="h-10 min-w-[180px]"
              />
              <button
                type="button"
                aria-pressed={filter === 'archived'}
                onClick={() => setFilter(filter === 'archived' ? 'all' : 'archived')}
                className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border px-3 text-[13px] font-medium transition-colors ${filter === 'archived' ? 'border-[#5E3A5C]/35 bg-[#5E3A5C]/10 text-[#5E3A5C] dark:border-[#A1A19A]/30 dark:bg-[#A1A19A]/10 dark:text-[#F3F3EE]' : 'border-[#30242F]/12 text-[#686861] hover:bg-[#30242F]/[0.04] dark:border-[#A1A19A]/15 dark:text-[#A1A19A] dark:hover:bg-[#A1A19A]/[0.06]'}`}
              >
                <Archive size={15} strokeWidth={1.5} />
                Archived
                {filter === 'archived' && !archivedLoading && (
                  <span className="tabular-nums">{archivedCommitments.length}</span>
                )}
              </button>
            </div>

            {(filter === 'archived' ? archivedError : readError) && !formOpen && !selected && (
              <p role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/[0.06] px-3.5 py-2.5 text-sm text-red-800 dark:text-red-200">
                {filter === 'archived' ? archivedError : readError}
              </p>
            )}

            {(filter === 'archived' ? archivedLoading : loading) ? (
              <p className="py-12 text-center text-sm text-[#686861] dark:text-[#9A9A93]">
                {filter === 'archived' ? 'Loading archived commitments…' : 'Loading commitments…'}
              </p>
            ) : visible.length === 0 ? (
              <div className="mt-3 rounded-2xl cut-box p-10 text-center">
                <p className="text-[15px] font-medium text-[#20201F] dark:text-[#F3F3EE]">
                  {filter === 'archived' ? 'No archived commitments' : commitments.length ? 'No matching commitments' : 'No commitments yet'}
                </p>
                <p className="mt-1 text-[13px] text-[#686861] dark:text-[#9A9A93]">
                  {filter === 'archived' ? 'Archived commitments and their history appear here' : 'Add a promise the team needs to track'}
                </p>
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                {visible.map((item) => {
                  const overdue = isCommitmentOverdue(item, now)
                  const reviewNeeded = !isCommitmentArchived(item) && !['fulfilled', 'cancelled', 'superseded'].includes(item.status) && needsCommitmentReview(item)
                  const isSelected = selected?.id === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => { setSelected(item); setEditing(null) }}
                      className={`w-full rounded-2xl cut-box p-4 text-left transition-colors hover:border-[#5E3A5C]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] dark:hover:border-[#A1A19A]/35 dark:focus-visible:ring-[#A1A19A] cursor-pointer ${isSelected ? 'border-[#5E3A5C]/55 dark:border-[#A1A19A]/45' : ''}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 break-words font-medium">{item.title}</p>
                          <p className="mt-1 line-clamp-2 break-words text-sm text-[#686861] dark:text-[#9A9A93]">
                            {item.description || 'No description'}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          {reviewNeeded && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                              <CircleAlert size={11} aria-hidden="true" />
                              Needs review
                            </span>
                          )}
                          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(item.status, overdue)}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${statusDot(overdue ? 'blocked' : item.status)}`} aria-hidden="true" />
                            {statusLabel(item.status)}{overdue ? ' · Overdue' : ''}
                          </span>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#686861] dark:text-[#9A9A93]">
                        <span>{ownerDisplay(item.ownerId)}</span>
                        <span className="inline-flex items-center gap-1 font-mono-tabular">
                          <CalendarClock size={13} strokeWidth={1.5} aria-hidden="true" />
                          {displayDate(item.currentDueAt)}
                        </span>
                        {item.linkedTaskId && (
                          <span className="inline-flex items-center gap-1">
                            <Link2 size={13} strokeWidth={1.5} aria-hidden="true" />
                            Task linked
                          </span>
                        )}
                        {item.sourceMeetingId && <span>Source meeting linked</span>}
                        {!item.sourceMeetingId && item.sourceMeetingTitle && <span>Source: {item.sourceMeetingTitle}</span>}
                      </div>
                    </button>
                  )
                })}
                {filter === 'archived' && archivedHasMore && (
                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      disabled={archivedLoadingMore}
                      onClick={loadMoreArchived}
                      className="h-9 rounded-lg border border-[#30242F]/15 px-4 text-[13px] font-medium transition-colors hover:bg-[#30242F]/[0.04] disabled:opacity-50 dark:border-[#A1A19A]/20 dark:hover:bg-[#A1A19A]/[0.06]"
                    >
                      {archivedLoadingMore ? 'Loading…' : 'Load more archived'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          <aside className="h-fit rounded-2xl cut-box p-5">
            <h2 className="text-[14px] font-medium text-[#20201F] dark:text-[#F3F3EE]">Project pulse</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#686861] dark:text-[#9A9A93]">
              Items missing an owner or due date, plus items flagged for review
            </p>
            <div className="mt-4 flex items-baseline gap-2">
              <b className="text-3xl font-medium tabular-nums text-[#20201F] dark:text-[#F3F3EE]">{pulse.reviewNeeded}</b>
              <span className="text-sm text-[#686861] dark:text-[#9A9A93]">need review</span>
            </div>
            <p className="mt-4 border-t border-[#30242F]/10 pt-3 text-xs text-[#686861] dark:border-[#A1A19A]/14 dark:text-[#9A9A93]">
              Due soon means the next 3 days. Pulse counts can overlap
            </p>
          </aside>
        </div>

        {formOpen && (
          <div
            className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 sm:items-center sm:p-6"
            onClick={() => { setEditing(null); setFormOpen(false); setNotice('') }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="commitment-form-title"
              onClick={(event) => event.stopPropagation()}
              className="my-auto w-full min-w-0 max-w-2xl overflow-hidden rounded-2xl border border-[#30242F]/12 bg-white text-[#20201F] shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:border-[#A1A19A]/16 dark:bg-[#20201F] dark:text-[#F3F3EE] dark:shadow-none"
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#30242F]/10 px-5 py-4 dark:border-[#A1A19A]/14 sm:px-6">
                <div>
                  <h2 id="commitment-form-title" className="text-[18px] font-semibold tracking-[-0.01em]">
                    {editing ? 'Edit commitment' : 'New commitment'}
                  </h2>
                  <p className="mt-0.5 text-[13px] text-[#686861] dark:text-[#9A9A93]">
                    Record the promise and its next owner
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => { setEditing(null); setFormOpen(false); setNotice('') }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#686861] transition-colors hover:bg-[#30242F]/[0.06] hover:text-[#20201F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] dark:text-[#9A9A93] dark:hover:bg-[#A1A19A]/[0.08] dark:hover:text-[#F3F3EE] dark:focus-visible:ring-[#A1A19A]"
                >
                  <X size={16} strokeWidth={1.5} />
                </button>
              </div>

              <form
                onSubmit={(event) => { event.preventDefault(); save() }}
                className="max-h-[calc(100dvh-140px)] overflow-y-auto"
              >
                <div className="grid min-w-0 grid-cols-1 gap-4 p-5 sm:grid-cols-2 sm:p-6">
                  {notice && (
                    <p className="rounded-lg border border-[#30242F]/10 bg-[#F7F7F4] px-3 py-2 text-[13px] text-[#20201F] dark:border-[#A1A19A]/16 dark:bg-[#151514] dark:text-[#D2D2CC] sm:col-span-2">
                      {notice}
                    </p>
                  )}
                  {(saveError || readError) && (
                    <p
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-red-500/20 bg-red-500/[0.06] px-3 py-2.5 text-[13px] text-red-700 dark:border-red-300/20 dark:text-red-200 sm:col-span-2"
                    >
                      <CircleAlert size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" />
                      <span>{saveError || readError}</span>
                    </p>
                  )}

                  <label className={`${labelClass} sm:col-span-2`}>
                    Title
                    <input
                      autoFocus
                      required
                      maxLength={180}
                      placeholder="What was promised?"
                      value={form.title}
                      onChange={(event) => setForm({ ...form, title: event.target.value })}
                      className={fieldClass}
                    />
                  </label>

                  <label className={`${labelClass} sm:col-span-2`}>
                    Description
                    <textarea
                      rows="3"
                      maxLength={2000}
                      placeholder="Context, scope, or acceptance criteria"
                      value={form.description}
                      onChange={(event) => setForm({ ...form, description: event.target.value })}
                      className={textareaClass}
                    />
                  </label>

                  <div className={labelClass}>
                    <span>Status</span>
                    <Select
                      ariaLabel="Status"
                      value={form.status}
                      onChange={(value) => setForm({ ...form, status: value })}
                      options={COMMITMENT_STATUSES.map((status) => ({
                        value: status,
                        label: statusLabel(status),
                        dot: statusDot(status),
                      }))}
                      className="h-10 w-full"
                    />
                  </div>

                  <div className={labelClass}>
                    <span>Owner</span>
                    <Select
                      ariaLabel="Owner"
                      value={form.ownerId}
                      onChange={(value) => setForm({ ...form, ownerId: value })}
                      options={[
                        { value: '', label: 'Unassigned' },
                        ...members.map((member) => ({ value: member.id, label: member.name })),
                      ]}
                      className="h-10 w-full"
                    />
                  </div>

                  <div className={labelClass}>
                    <span>Current due date</span>
                    <DateTimePicker
                      value={form.currentDueAt}
                      onChange={(value) => setForm({ ...form, currentDueAt: value })}
                      disablePast={false}
                      className="h-10 w-full rounded-xl"
                    />
                  </div>

                  <div className={labelClass}>
                    <span>Review</span>
                    <label className="flex h-10 cursor-pointer items-center gap-2.5 rounded-xl border border-[#30242F]/12 bg-[#F7F7F4]/85 px-3 text-[13px] font-normal text-[#20201F] transition-colors hover:border-[#30242F]/25 dark:border-[#A1A19A]/15 dark:bg-[#292926]/90 dark:text-[#F3F3EE] dark:hover:border-[#A1A19A]/30">
                      <input
                        type="checkbox"
                        checked={form.reviewRequired}
                        onChange={(event) => setForm({ ...form, reviewRequired: event.target.checked })}
                        className="h-4 w-4 rounded accent-[#5E3A5C] dark:accent-[#A1A19A]"
                      />
                      <span>Flag for review</span>
                    </label>
                  </div>

                  <div className="grid min-w-0 gap-1.5 sm:col-span-2">
                    <label htmlFor="commitment-task-search" className="text-[13px] font-medium text-[#20201F] dark:text-[#F3F3EE]">
                      Link project task
                    </label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        id="commitment-task-search"
                        value={taskSearch}
                        onChange={(event) => setTaskSearch(event.target.value)}
                        placeholder="Filter task titles"
                        className={fieldClass}
                      />
                      <Select
                        ariaLabel="Link existing task"
                        value={form.linkedTaskId}
                        onChange={(value) => setForm({ ...form, linkedTaskId: value })}
                        options={[
                          { value: '', label: tasksLoading ? 'Loading tasks…' : 'No task linked' },
                          ...tasks
                            .filter((task) => task.id === form.linkedTaskId || (task.title || '').toLowerCase().includes(taskSearch.trim().toLowerCase()))
                            .map((task) => ({ value: task.id, label: task.title || 'Untitled task' })),
                        ]}
                        className="h-10 w-full"
                      />
                    </div>
                  </div>

                  <div className="border-t border-[#30242F]/10 pt-4 dark:border-[#A1A19A]/14 sm:col-span-2">
                    <p className="text-[12px] font-medium text-[#686861] dark:text-[#9A9A93]">
                      Source &amp; evidence (optional)
                    </p>
                  </div>

                  {editing?.sourceMeetingId ? (
                  <p className="text-[13px] text-[#686861] dark:text-[#9A9A93]">
                    The source meeting is linked by its record ID
                  </p>
                  ) : (
                  <label className={labelClass}>
                    Meeting title
                    <input
                      maxLength={180}
                      placeholder="Weekly sync"
                      value={form.sourceMeetingTitle}
                      onChange={(event) => setForm({ ...form, sourceMeetingTitle: event.target.value })}
                      className={fieldClass}
                    />
                  </label>
                  )}

                  <label className={labelClass}>
                    Timestamp
                    <input
                      maxLength={80}
                      placeholder="12:34"
                      value={form.evidenceTimestamp}
                      onChange={(event) => setForm({ ...form, evidenceTimestamp: event.target.value })}
                      className={fieldClass}
                    />
                  </label>

                  <label className={`${labelClass} sm:col-span-2`}>
                    Evidence quote
                    <textarea
                      rows="2"
                      maxLength={1000}
                      placeholder="Exact wording or decision note"
                      value={form.evidenceQuote}
                      onChange={(event) => setForm({ ...form, evidenceQuote: event.target.value })}
                      className={textareaClass}
                    />
                  </label>

                  {!editing && (
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#30242F]/10 bg-[#F7F7F4] px-3 py-2.5 text-[13px] text-[#20201F] dark:border-[#A1A19A]/14 dark:bg-[#151514] dark:text-[#F3F3EE] sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={form.createTask}
                        onChange={(event) => setForm({ ...form, createTask: event.target.checked })}
                        className="h-4 w-4 rounded accent-[#5E3A5C] dark:accent-[#A1A19A]"
                      />
                      <span>Create and link a matching task in this project</span>
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#30242F]/10 bg-[#F7F7F4] px-5 py-3.5 dark:border-[#A1A19A]/14 dark:bg-[#151514]/60 sm:px-6">
                  <button
                    type="button"
                    onClick={() => { setEditing(null); setFormOpen(false); setNotice('') }}
                    className="h-9 rounded-lg px-4 text-[13px] font-medium text-[#585853] transition-colors hover:bg-[#30242F]/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] dark:text-[#9A9A93] dark:hover:bg-[#A1A19A]/[0.08] dark:focus-visible:ring-[#A1A19A]"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={saving}
                    className="h-9 rounded-lg bg-[#5E3A5C] px-4 text-[13px] font-medium text-[#F3F3EE] transition-colors hover:bg-[#7A4D78] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] disabled:opacity-50 dark:focus-visible:ring-[#A1A19A]"
                  >
                    {saving ? 'Saving…' : editing ? 'Save changes' : 'Create commitment'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {selected && (
          <div className="fixed inset-0 z-30 flex justify-end bg-black/50" onClick={() => setSelected(null)}>
            <section
              role="dialog"
              aria-modal="true"
              aria-label="Commitment details"
              onClick={(event) => event.stopPropagation()}
              className="flex h-full w-full max-w-xl flex-col overflow-hidden border-l border-[#30242F]/12 bg-white text-[#20201F] dark:border-[#A1A19A]/16 dark:bg-[#20201F] dark:text-[#F3F3EE]"
            >
              <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[#30242F]/10 px-5 py-4 dark:border-[#A1A19A]/14 sm:px-7">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${isCommitmentArchived(selected) ? 'bg-black/5 text-[#686861] dark:bg-white/10 dark:text-[#9A9A93]' : statusStyle(selected.status, isCommitmentOverdue(selected, now))}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${isCommitmentArchived(selected) ? 'bg-[#737373]' : statusDot(isCommitmentOverdue(selected, now) ? 'blocked' : selected.status)}`} aria-hidden="true" />
                      {isCommitmentArchived(selected) ? 'Archived' : statusLabel(selected.status)}
                    </span>
                    {!isCommitmentArchived(selected) && needsCommitmentReview(selected) && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                        <CircleAlert size={11} aria-hidden="true" />
                        Needs review
                      </span>
                    )}
                  </div>
                  <h2 className="mt-1.5 break-words text-xl font-semibold">{selected.title}</h2>
                </div>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setSelected(null)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#686861] transition-colors hover:bg-[#30242F]/[0.06] hover:text-[#20201F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] dark:text-[#9A9A93] dark:hover:bg-[#A1A19A]/[0.08] dark:hover:text-[#F3F3EE] dark:focus-visible:ring-[#A1A19A] cursor-pointer"
                >
                  <X size={16} strokeWidth={1.5} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 sm:p-7">
                <p className="break-words whitespace-pre-wrap text-sm leading-relaxed">
                  {selected.description || 'No description provided.'}
                </p>
                <dl className="mt-5 grid grid-cols-1 gap-3 rounded-xl border border-[#30242F]/10 bg-[#F7F7F4] p-3.5 text-sm sm:grid-cols-2 dark:border-[#A1A19A]/14 dark:bg-[#151514]">
                  <div><dt className="text-xs text-[#686861] dark:text-[#9A9A93]">Owner</dt><dd className="mt-0.5 font-medium">{ownerDisplay(selected.ownerId)}</dd></div>
                  <div className="min-w-0">
                    <dt className="text-xs text-[#686861] dark:text-[#9A9A93]">Linked task</dt>
                    <dd className="mt-0.5 font-medium">
                      {selected.linkedTaskId ? (
                        selectedLinkedTaskTitle && selectedLinkedTaskTitle !== 'Task unavailable' ? (
                          <span className="flex flex-col items-start gap-1">
                            <Link
                              to={`/dashboard?project=${projectId}&task=${selected.linkedTaskId}`}
                              className="text-[#5E3A5C] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] rounded dark:text-[#D2D2CC] dark:focus-visible:ring-[#A1A19A]"
                            >
                              View task
                            </Link>
                            <span className="max-w-full break-words text-xs text-[#686861] dark:text-[#9A9A93]">{selectedLinkedTaskTitle}</span>
                          </span>
                        ) : (
                          selectedLinkedTaskTitle || 'Loading…'
                        )
                      ) : 'None'}
                    </dd>
                  </div>
                  <div className="border-t border-[#30242F]/10 pt-3 sm:col-span-2 dark:border-[#A1A19A]/14">
                    <dt className="text-xs text-[#686861] dark:text-[#9A9A93]">Due date history</dt>
                    <dd className="mt-2 flex min-w-0 flex-wrap items-center gap-3">
                      <span className="min-w-0 flex-1"><span className="block text-[11px] text-[#686861] dark:text-[#9A9A93]">Original</span><span className="block font-mono-tabular text-[13px] font-medium">{displayDate(selected.originalDueAt)}</span></span>
                      <ArrowRight size={15} aria-hidden="true" className="shrink-0 text-[#686861] dark:text-[#9A9A93]" />
                      <span className="min-w-0 flex-1"><span className="block text-[11px] text-[#686861] dark:text-[#9A9A93]">Current</span><span className="block font-mono-tabular text-[13px] font-medium">{displayDate(selected.currentDueAt)}</span></span>
                    </dd>
                  </div>
                </dl>
                {(selected.sourceMeetingTitle || selected.sourceMeetingId || selected.evidenceQuote) && (
                  <div className="mt-5 rounded-xl border border-[#30242F]/10 p-3.5 text-sm dark:border-[#A1A19A]/14">
                    {(selected.sourceMeetingTitle || selected.sourceMeetingId) && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                        {selected.sourceMeetingId ? (
                          <Link
                            to="/meetings"
                            state={{ openMeetingId: selected.sourceMeetingId, openMeetingProjectId: projectId }}
                            className="text-[#5E3A5C] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] rounded dark:text-[#D2D2CC] dark:focus-visible:ring-[#A1A19A]"
                          >
                            View source meeting
                          </Link>
                        ) : (
                          <span className="break-words">{selected.sourceMeetingTitle}</span>
                        )}
                        {selected.evidenceTimestamp ? ` · ${selected.evidenceTimestamp}` : ''}
                      </div>
                    )}
                    {selected.evidenceQuote && (
                      (!selected.sourceMeetingId || sourceMeetingAccessible === true) && (
                        <p className="mt-2 break-words text-[#686861] dark:text-[#9A9A93]">“{selected.evidenceQuote}”</p>
                      )
                    )}
                    {selected.sourceMeetingId && sourceMeetingAccessible === false && (
                      <p className="mt-2 text-xs text-[#686861] dark:text-[#9A9A93]">
                        Source details are unavailable or access denied.
                      </p>
                    )}
                  </div>
                )}
                <div className="mt-7 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-medium">History</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    {isCommitmentArchived(selected) ? (
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => restoreCommitment(selected)}
                        className="h-8 rounded-lg border border-[#30242F]/15 px-3 text-[13px] font-medium transition-colors hover:bg-[#30242F]/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] disabled:opacity-50 dark:border-[#A1A19A]/20 dark:hover:bg-[#A1A19A]/[0.06] dark:focus-visible:ring-[#A1A19A] cursor-pointer"
                      >
                        {deleting ? 'Restoring…' : 'Restore commitment'}
                      </button>
                    ) : <>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => { setSaveError(''); setDeleteTarget(selected) }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-500/25 px-3 text-[13px] font-medium text-red-700 transition-colors hover:bg-red-500/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-50 dark:border-red-400/25 dark:text-red-300 dark:hover:bg-red-500/[0.1] cursor-pointer"
                      >
                        <Trash2 size={14} strokeWidth={1.5} />
                        Archive
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(selected)}
                        className="h-8 rounded-lg border border-[#30242F]/15 px-3 text-[13px] font-medium transition-colors hover:bg-[#30242F]/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] dark:border-[#A1A19A]/20 dark:hover:bg-[#A1A19A]/[0.06] dark:focus-visible:ring-[#A1A19A] cursor-pointer"
                      >
                        Edit commitment
                      </button>
                    </>}
                  </div>
                </div>
                {(saveError || readError || eventsError) && (
                  <p role="alert" className="mt-3 rounded-xl border border-red-500/20 bg-red-500/[0.06] px-3.5 py-2.5 text-sm text-red-800 dark:text-red-200">
                    {saveError || eventsError || readError}
                  </p>
                )}
                {eventsLoading ? (
                  <p className="mt-3 text-sm text-[#686861] dark:text-[#9A9A93]">Loading history…</p>
                ) : events.length === 0 ? (
                  <p className="mt-3 text-sm text-[#686861] dark:text-[#9A9A93]">No history events yet.</p>
                ) : (
                  <>
                    <ol className="mt-3 space-y-3 border-l border-[#30242F]/12 pl-4 dark:border-[#A1A19A]/16">
                      {events.map((event) => (
                        <li key={event.id} className="text-sm">
                          <p className="font-medium capitalize">{event.type.replaceAll('_', ' ')}</p>
                          {event.field === 'currentDueAt' ? (
                            <dl className="mt-1 grid grid-cols-[max-content_1fr] gap-x-2 gap-y-1 text-[13px] text-[#686861] dark:text-[#9A9A93]">
                              <dt>Due date</dt><dd className="flex flex-wrap items-center gap-x-2"><time>{formatHistoryDate(event.previousValue)}</time><ArrowRight size={13} aria-hidden="true" /><time>{formatHistoryDate(event.newValue)}</time></dd>
                            </dl>
                          ) : event.field && (
                            <p className="break-words text-[#686861] dark:text-[#9A9A93]">
                              {event.field.replace(/([A-Z])/g, ' $1').toLowerCase()}: {String(event.previousValue ?? '—')} → {String(event.newValue ?? '—')}
                            </p>
                          )}
                          {event.reason && <p className="break-words text-[#686861] dark:text-[#9A9A93]">{event.reason}</p>}
                          <p className="mt-0.5 text-xs text-[#686861] dark:text-[#9A9A93]">
                            {formatHistoryDate(event.createdAt) === 'No date' ? 'Just now' : formatHistoryDate(event.createdAt)}
                          </p>
                        </li>
                      ))}
                    </ol>
                    {eventsHasMore && (
                      <button
                        type="button"
                        disabled={eventsLoadingMore}
                        onClick={loadMoreEvents}
                        className="mt-4 h-8 rounded-lg border border-[#30242F]/15 px-3 text-[13px] font-medium transition-colors hover:bg-[#30242F]/[0.04] disabled:opacity-50 dark:border-[#A1A19A]/20 dark:hover:bg-[#A1A19A]/[0.06] cursor-pointer"
                      >
                        {eventsLoadingMore ? 'Loading…' : 'Load older history'}
                      </button>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>
        )}
        <ConfirmModal isOpen={createTaskConfirm} onClose={() => setCreateTaskConfirm(false)} onConfirm={() => save(true)} title="Create linked task?" message="This adds one task to the existing project task list and links it to this commitment." confirmText="Create task and commitment" />
        <ConfirmModal
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => removeCommitment(deleteTarget)}
          title="Archive commitment?"
          message={deleteTarget ? `Archive "${deleteTarget.title}"? Its history and linked task will be kept.` : ''}
          confirmText="Archive commitment"
          destructive
        />
      </div>
    </main>
  )
}
