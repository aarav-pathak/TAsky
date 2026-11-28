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
import { Video, Link as LinkIcon, Calendar, Trash2, ExternalLink } from 'lucide-react'
import DateTimePicker from '../components/ui/datetime-picker'
import ConfirmModal from '../components/ui/ConfirmModal'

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
  const [confirmAction, setConfirmAction] = useState(null)

  useEffect(() => {
    if (!user) return

    const unsubMeetings = onSnapshot(
      query(collection(db, 'meetings'), orderBy('dateTime', 'asc')),
      (snapshot) => {
        const meetingsData = []
        snapshot.forEach((d) => {
          if (d.data().workspaceId === user.uid || d.data().userId === user.uid) {
            meetingsData.push({ id: d.id, ...d.data() })
          }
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

  const logActivity = async (action, target, projectId = null) => {
    try {
      await addDoc(collection(db, 'activity_logs'), {
        userName,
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

  const handleSchedule = async (e) => {
    e.preventDefault()
    if (!title.trim() || !dateTime || !link.trim()) return

    const selectedProjectInfo = projects.find((p) => p.id === selectedProjectId)
    const pName = selectedProjectInfo ? selectedProjectInfo.title : 'General'

    try {
      await addDoc(collection(db, 'meetings'), {
        title: title.trim(),
        dateTime,
        link: normalizeUrl(link),
        userId: user.uid,
        userName,
        workspaceId: user.uid,
        projectId: selectedProjectId || null,
        projectName: pName,
        createdAt: serverTimestamp(),
      })

      await logActivity('scheduled a meeting for', pName, selectedProjectId || null)

      setTitle('')
      setDateTime('')
      setLink('')
      setSelectedProjectId('')
    } catch (error) {
      console.error('Error scheduling meeting:', error)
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
      <div className="bg-white dark:bg-[#19191b] rounded-xl p-6 border border-black/[0.08] dark:border-white/[0.08]">
        <h2 className="text-[16px] font-medium text-[#171717] dark:text-[#ededed] mb-4">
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
                className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] focus:outline-none focus:border-[#2563eb]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="meeting-project" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                Project (optional)
              </label>
              <select
                id="meeting-project"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] focus:outline-none focus:border-[#2563eb] cursor-pointer"
              >
                <option value="">General</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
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
                  className="h-10 w-full pl-9 pr-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] focus:outline-none focus:border-[#2563eb]"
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
                    onClick={() => setLink(preset.url)}
                    className="h-7 px-2.5 rounded-md text-[12px] font-medium bg-[#f4f4f5] dark:bg-[#232325] text-[#525252] dark:text-[#a1a1a6] hover:text-[#171717] dark:hover:text-[#ededed] border border-black/[0.06] dark:border-white/[0.06] transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="submit"
              variant="accent"
              disabled={!title.trim() || !dateTime || !link.trim()}
              className="h-10 px-5"
            >
              Schedule meeting
            </Button>
          </div>
        </form>
      </div>

      {/* Meetings Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {meetings.length === 0 ? (
          <div className="col-span-full bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl py-12 text-center text-[14px] text-[#737373] dark:text-[#85858b]">
            No upcoming meetings scheduled.
          </div>
        ) : (
          meetings.map((meeting) => {
            const platform = getPlatformLabel(meeting.link)
            return (
              <div
                key={meeting.id}
                className="bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-5 flex flex-col gap-4 group"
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
                      className="p-1.5 rounded-md text-[#737373] hover:text-[#dc2626] dark:hover:text-[#e5484d] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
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

                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    window.open(normalizeUrl(meeting.link), '_blank', 'noopener,noreferrer')
                  }
                  className="w-full h-9 mt-auto"
                >
                  <Video size={15} strokeWidth={1.5} />
                  <span>Join {platform || 'meeting'}</span>
                  <ExternalLink size={13} strokeWidth={1.5} className="text-[#737373]" />
                </Button>
              </div>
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
