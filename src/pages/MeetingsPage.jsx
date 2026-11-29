import { useState, useEffect } from 'react'
import { db } from '../lib/firebase'
import {
  collection,
  query,
  onSnapshot,
  addDoc,
  serverTimestamp,
  orderBy,
  deleteDoc,
  doc,
} from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { Button } from '../components/ui/button'
import { Select } from '../components/ui/select'
import { Video, Link as LinkIcon, Calendar, Trash2, ExternalLink } from 'lucide-react'
import DateTimePicker from '../components/ui/datetime-picker'
import ConfirmModal from '../components/ui/ConfirmModal'
import { NotchCard } from '../design'

function formatMeetingDate(dateStr) {
  if (!dateStr) return 'Unscheduled'
  const parsed = new Date(dateStr)
  if (Number.isNaN(parsed.getTime())) return 'Unscheduled'
  return parsed.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function normalizeUrl(url) {
  const trimmed = url.trim()
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

export default function MeetingsPage() {
  const { user } = useAuth()
  const userName = user?.displayName || user?.email?.split('@')[0] || 'Unknown'

  const [meetings, setMeetings] = useState([])
  const [projects, setProjects] = useState([])
  const [title, setTitle] = useState('')
  const [dateTime, setDateTime] = useState('')
  const [link, setLink] = useState('')
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [visibility, setVisibility] = useState('private')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [confirmAction, setConfirmAction] = useState(null)

  useEffect(() => {
    if (!user) return

    const unsubMeetings = onSnapshot(
      query(collection(db, 'meetings'), orderBy('dateTime', 'asc')),
      (snapshot) => {
        const meetingsData = []
        snapshot.forEach((d) => {
          meetingsData.push({ id: d.id, ...d.data() })
        })
        setMeetings(meetingsData)
      }
    )

    const unsubProjects = onSnapshot(query(collection(db, 'projects')), (snapshot) => {
      const projData = []
      const userEmail = user.email?.toLowerCase()
      snapshot.forEach((d) => {
        const data = d.data()
        const isLeader = data.leaderId === user.uid
        const isMember = data.members?.some(
          (m) => m.uid === user.uid || (userEmail && m.email?.toLowerCase() === userEmail)
        )
        if (isLeader || isMember) projData.push({ id: d.id, ...data })
      })
      setProjects(projData)
    })

    return () => {
      unsubMeetings()
      unsubProjects()
    }
  }, [user])

  const logActivity = async (action, target, projectId = null, entityId = null) => {
    try {
      await addDoc(collection(db, 'activity_logs'), {
        userId: user?.uid || null,
        userName,
        type: 'meeting',
        entityId,
        action,
        target,
        projectId,
        timestamp: serverTimestamp(),
      })
    } catch (err) {
      console.error('Activity logging failed:', err)
    }
  }

  const handleDelete = (id) => {
    setConfirmAction({
      title: 'Delete meeting',
      message: 'Delete this scheduled meeting?',
      destructive: true,
      onConfirm: async () => {
        const meeting = meetings.find((m) => m.id === id)
        try {
          await deleteDoc(doc(db, 'meetings', id))
          await logActivity('deleted a meeting', meeting ? meeting.title : 'Meeting', meeting?.projectId || null)
        } catch (err) {
          console.error(err)
        }
      },
    })
  }

  const projectIds = new Set(projects.map((p) => p.id))
  const visibleMeetings = meetings.filter((m) => {
    if (m.userId === user?.uid) return true
    if (m.visibility === 'public') return true
    if (m.visibility === 'project' && m.projectId && projectIds.has(m.projectId)) return true
    if (!m.visibility && m.projectId && projectIds.has(m.projectId)) return true
    return false
  })

  const handleSchedule = async (e) => {
    e.preventDefault()
    if (submitting) return
    setFormError('')

    const cleanTitle = title.trim()
    const cleanLink = link.trim()
    if (!cleanTitle) {
      setFormError('Please enter a meeting title.')
      return
    }
    if (!dateTime) {
      setFormError('Please select a date and time.')
      return
    }
    const parsedDate = new Date(dateTime)
    if (Number.isNaN(parsedDate.getTime())) {
      setFormError('Please select a valid date and time.')
      return
    }
    if (!cleanLink) {
      setFormError('Please provide a meeting link.')
      return
    }

    const selectedProjectInfo = projects.find((p) => p.id === selectedProjectId)
    const pName = selectedProjectInfo ? selectedProjectInfo.title : 'General'
    const effectiveVisibility = selectedProjectId && visibility === 'private' ? 'project' : visibility

    setSubmitting(true)
    try {
      const meetingRef = await addDoc(collection(db, 'meetings'), {
        title: cleanTitle,
        dateTime,
        link: normalizeUrl(cleanLink),
        userId: user.uid,
        userName,
        workspaceId: user.uid,
        projectId: selectedProjectId || null,
        projectName: pName,
        visibility: effectiveVisibility,
        createdAt: serverTimestamp(),
      })

      await logActivity('scheduled a meeting for', `${cleanTitle} (${pName})`, selectedProjectId || null, meetingRef.id)

      setTitle('')
      setDateTime('')
      setLink('')
      setSelectedProjectId('')
      setVisibility('private')
    } catch (error) {
      console.error('Error scheduling meeting:', error)
      setFormError(error?.message || 'Failed to schedule meeting. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const getPlatformLabel = (url) => {
    if (!url) return null
    const lower = url.toLowerCase()
    if (lower.includes('zoom.us')) return 'Zoom'
    if (lower.includes('meet.google')) return 'Google Meet'
    if (lower.includes('teams.microsoft')) return 'Teams'
    return null
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[28px] font-semibold tracking-[-0.02em] leading-[1.15] text-[#171717] dark:text-[#ededed]">
        Meetings
      </h1>

      {/* Schedule Form */}
      <NotchCard
        corner="tr"
        notchWidth={54}
        notchHeight={46}
        notch={
          <span className="w-9 h-9 rounded-full cut-box flex items-center justify-center text-[#737373] dark:text-[#85858b]" aria-hidden="true">
            <Video size={15} strokeWidth={1.5} />
          </span>
        }
        contentClassName="grain-surface p-6"
      >
        <h2 className="text-[16px] font-medium text-[#171717] dark:text-[#ededed] mb-4 pr-14">
          Schedule meeting
        </h2>

        <form onSubmit={handleSchedule} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="meeting-title" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                Title
              </label>
              <input
                id="meeting-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Weekly sync"
                autoComplete="off"
                className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] focus:outline-none focus:border-[#5E3A5C]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="meeting-project" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                  Project (optional)
                </label>
                <Select
                  id="meeting-project"
                  value={selectedProjectId}
                  onChange={(val) => {
                    setSelectedProjectId(val)
                    if (val && visibility === 'private') setVisibility('project')
                    if (!val && visibility === 'project') setVisibility('private')
                  }}
                  ariaLabel="Project"
                  className="h-10 w-full"
                  options={[
                    { value: '', label: 'General' },
                    ...projects.map((p) => ({ value: p.id, label: p.title })),
                  ]}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="meeting-visibility" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                  Visibility
                </label>
                <Select
                  id="meeting-visibility"
                  value={visibility}
                  onChange={setVisibility}
                  ariaLabel="Meeting visibility"
                  className="h-10 w-full"
                  options={[
                    { value: 'private', label: 'Private' },
                    ...(selectedProjectId ? [{ value: 'project', label: 'Project team' }] : []),
                    { value: 'public', label: 'Public' },
                  ]}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                Date and time
              </span>
              <DateTimePicker value={dateTime} onChange={setDateTime} />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="meeting-link" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                Meeting link
              </label>
              <div className="relative">
                <LinkIcon
                  size={16}
                  strokeWidth={1.5}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#737373] dark:text-[#85858b] pointer-events-none"
                />
                <input
                  id="meeting-link"
                  type="url"
                  required
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://meet.google.com/..."
                  autoComplete="off"
                  className="h-10 w-full pl-9 pr-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] focus:outline-none focus:border-[#5E3A5C]"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  { label: 'Google Meet', url: 'https://meet.google.com/new' },
                  { label: 'Zoom', url: 'https://zoom.us/start/videoconf' },
                  { label: 'Teams', url: 'https://teams.microsoft.com/l/meeting/new' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setLink(preset.url)
                      window.open(preset.url, '_blank', 'noopener,noreferrer')
                    }}
                    className="h-7 px-2.5 rounded-md text-[12px] font-medium bg-[#f4f4f5] dark:bg-[#232325] text-[#525252] dark:text-[#a1a1a6] hover:text-[#171717] dark:hover:text-[#ededed] border border-black/[0.06] dark:border-white/[0.06] inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>Create on {preset.label}</span>
                    <ExternalLink size={11} strokeWidth={1.5} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {formError && (
            <p className="text-[13px] text-[#dc2626] dark:text-[#e5484d]" role="alert">
              {formError}
            </p>
          )}

          <div className="flex justify-end pt-2">
            <Button
              type="submit"
              variant="accent"
              disabled={!title.trim() || !dateTime || !link.trim() || submitting}
              className="h-10 px-5 w-full sm:w-auto"
            >
              {submitting ? 'Scheduling…' : 'Schedule meeting'}
            </Button>
          </div>
        </form>
      </NotchCard>

      {/* Meetings Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleMeetings.length === 0 ? (
          <div className="col-span-full bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl py-12 text-center text-[14px] text-[#737373] dark:text-[#85858b]">
            No upcoming meetings scheduled.
          </div>
        ) : (
          visibleMeetings.map((meeting) => {
            const platform = getPlatformLabel(meeting.link)
            return (
              <NotchCard
                key={meeting.id}
                corner="br"
                notchWidth={54}
                notchHeight={48}
                notch={
                  <button
                    type="button"
                    onClick={() =>
                      window.open(normalizeUrl(meeting.link), '_blank', 'noopener,noreferrer')
                    }
                    aria-label={`Join ${platform || 'meeting'}`}
                    className="w-9 h-9 rounded-full bg-[#5E3A5C] text-[#F3E9EC] flex items-center justify-center hover:bg-[#2C1B2F] transition-colors cursor-pointer"
                  >
                    <ExternalLink size={14} strokeWidth={1.6} />
                  </button>
                }
                contentClassName="grain-surface p-5 flex flex-col gap-4 group"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3
                      className="text-[16px] font-medium text-[#171717] dark:text-[#ededed] truncate"
                      title={meeting.title}
                    >
                      {meeting.title}
                    </h3>
                    {meeting.projectName &&
                      meeting.projectName !== 'General' &&
                      meeting.projectName !== 'General / No Project' && (
                        <span className="text-[12px] text-[#737373] dark:text-[#85858b]">
                          {meeting.projectName}
                        </span>
                      )}
                  </div>
                  {user.uid === meeting.userId && (
                    <button
                      type="button"
                      onClick={() => handleDelete(meeting.id)}
                      aria-label="Delete meeting"
                      className="p-1.5 rounded-md text-[#737373] hover:text-[#dc2626] dark:hover:text-[#e5484d] opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 size={15} strokeWidth={1.5} />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3 p-3 rounded-lg bg-[#fafafa] dark:bg-[#141415] border border-black/[0.06] dark:border-white/[0.06]">
                  <Calendar size={16} strokeWidth={1.5} className="text-[#737373] dark:text-[#85858b] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium font-mono-tabular text-[#171717] dark:text-[#ededed]">
                      {formatMeetingDate(meeting.dateTime)}
                    </div>
                    <div className="text-[12px] text-[#737373] dark:text-[#85858b] truncate">
                      Host: {meeting.userName || 'Unknown'}
                    </div>
                  </div>
                </div>

                <div className="pr-14 pt-1 flex items-center justify-between gap-2 text-[12px] text-[#525252] dark:text-[#a1a1a6]">
                  <span className="inline-flex items-center gap-1.5">
                    <Video size={14} strokeWidth={1.5} />
                    <span>{platform || 'Meeting link'}</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[11px] font-mono-tabular">
                    {meeting.visibility === 'public'
                      ? 'Public'
                      : meeting.visibility === 'project'
                        ? 'Project'
                        : 'Private'}
                  </span>
                </div>
              </NotchCard>
            )
          })
        )}
      </div>

      <ConfirmModal
        isOpen={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        title={confirmAction?.title}
        message={confirmAction?.message}
        onConfirm={confirmAction?.onConfirm}
        destructive={confirmAction?.destructive}
      />
    </div>
  )
}
