import { useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { GoogleAuthProvider, linkWithPopup, reauthenticateWithPopup } from 'firebase/auth'
import { db } from '../lib/firebase'
import { scopedQueries, subscribeToQueries, useAccessibleProjects, useUserScopedList } from '../lib/firestoreQueries'
import {
  collection,
  addDoc,
  serverTimestamp,
  deleteDoc,
  doc,
  getDoc,
} from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { Button } from '../components/ui/button'
import { Select } from '../components/ui/select'
import { Video, Link as LinkIcon, Calendar, Trash2, ExternalLink, Download } from 'lucide-react'
import DateTimePicker from '../components/ui/datetime-picker'
import ConfirmModal from '../components/ui/ConfirmModal'
import MeetingOutcomeReviewDrawer from '../components/MeetingOutcomeReviewDrawer'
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
  const { user, profile } = useAuth()
  const userId = user?.uid
  const userName = profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Unknown'

  const [meetings, setMeetings] = useUserScopedList(user?.uid)
  const projects = useAccessibleProjects(db, user)
  const projectIdsKey = projects.map((project) => project.id).sort().join(',')
  const [title, setTitle] = useState('')
  const [dateTime, setDateTime] = useState('')
  const [link, setLink] = useState('')
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [visibility, setVisibility] = useState('private')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [linkHint, setLinkHint] = useState('')
  const [generatingMeet, setGeneratingMeet] = useState(false)
  const [googleEventId, setGoogleEventId] = useState('')
  const [googleEventMeta, setGoogleEventMeta] = useState('')
  const [googleMeetUrl, setGoogleMeetUrl] = useState('')
  const [confirmAction, setConfirmAction] = useState(null)
  const [reviewingMeeting, setReviewingMeeting] = useState(null)
  const [openMeetingError, setOpenMeetingError] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const handledMeetingIdRef = useRef(null)

  useEffect(() => {
    const openMeetingId = location.state?.openMeetingId
    if (!openMeetingId) {
      handledMeetingIdRef.current = null
      return
    }
    if (!userId || handledMeetingIdRef.current === openMeetingId) return

    handledMeetingIdRef.current = openMeetingId
    let cancelled = false
    setOpenMeetingError('')
    getDoc(doc(db, 'meetings', openMeetingId))
      .then((snapshot) => {
        if (cancelled) return
        if (!snapshot.exists()) throw new Error('Meeting unavailable.')
        const meeting = { id: snapshot.id, ...snapshot.data() }
        const expectedProjectId = location.state?.openMeetingProjectId
        const canOpen = meeting.userId === userId || meeting.visibility === 'project'
        const isExpectedProject = !expectedProjectId || meeting.projectId === expectedProjectId
        if (!canOpen || !isExpectedProject) throw new Error('Meeting unavailable.')
        setReviewingMeeting(meeting)
      })
      .catch((error) => {
        if (cancelled) return
        console.error('Source meeting load failed:', error)
        setOpenMeetingError('Source meeting unavailable or access denied.')
      })
      .finally(() => {
        if (!cancelled) {
          navigate(`${location.pathname}${location.search}`, { replace: true, state: {} })
        }
      })
    return () => {
      cancelled = true
      handledMeetingIdRef.current = null
    }
  }, [location.pathname, location.search, location.state?.openMeetingId, location.state?.openMeetingProjectId, navigate, userId])

  useEffect(() => {
    if (!userId) return
    const unsubMeetings = subscribeToQueries(
      scopedQueries(db, 'meetings', userId, projectIdsKey ? projectIdsKey.split(',') : [], { kind: 'meetings' }),
      (documents) => {
        const meetingsData = documents.map((d) => ({ id: d.id, ...d.data() }))
        meetingsData.sort((a, b) => new Date(a.dateTime || 0) - new Date(b.dateTime || 0))
        setMeetings(meetingsData)
      }
    )
    return unsubMeetings
  }, [userId, projectIdsKey, setMeetings])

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
        visibility: projectId ? 'project' : 'private',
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
          await logActivity(
            'deleted a meeting',
            meeting ? meeting.title : 'Meeting',
            meeting?.visibility === 'project' ? meeting.projectId || null : null
          )
        } catch (err) {
          console.error(err)
          setOpenMeetingError(err?.message || 'Could not delete meeting.')
        }
      },
    })
  }

  const projectIds = new Set(projects.map((p) => p.id))
  const visibleMeetings = meetings.filter((m) => {
    if (m.userId === user?.uid) return true
    if (m.visibility === 'project' && m.projectId && projectIds.has(m.projectId)) return true
    return false
  })

  const handleGenerateMeet = async () => {
    if (generatingMeet) return
    if (!title.trim() || !dateTime || Number.isNaN(new Date(dateTime).getTime())) {
      setFormError('Enter a meeting title and date/time before creating a Google Meet.')
      return
    }

    setGeneratingMeet(true)
    setFormError('')
    try {
      const provider = new GoogleAuthProvider()
      provider.addScope('https://www.googleapis.com/auth/calendar.events')
      provider.setCustomParameters({ prompt: 'consent' })
      const hasGoogleProvider = user.providerData.some((entry) => entry.providerId === 'google.com')
      const authResult = hasGoogleProvider
        ? await reauthenticateWithPopup(user, provider)
        : await linkWithPopup(user, provider)
      const token = GoogleAuthProvider.credentialFromResult(authResult)?.accessToken
      if (!token) throw new Error('Google did not return Calendar access. Try signing in to Google again.')

      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
      const start = new Date(dateTime)
      const end = new Date(start.getTime() + 30 * 60_000)
      const request = async (url, options = {}) => {
        const response = await fetch(url, {
          ...options,
          headers: {
            Authorization: `Bearer ${token}`,
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...options.headers,
          },
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          throw new Error(data.error?.message || 'Google Calendar could not create the meeting.')
        }
        return data
      }

      let eventId = googleEventId
      const eventData = {
        summary: title.trim(),
        start: { dateTime: start.toISOString(), timeZone },
        end: { dateTime: end.toISOString(), timeZone },
        ...(!eventId
          ? {
              conferenceData: {
                createRequest: {
                  requestId: crypto.randomUUID(),
                  conferenceSolutionKey: { type: 'hangoutsMeet' },
                },
              },
            }
          : {}),
      }
      const event = await request(
        eventId
          ? `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}?conferenceDataVersion=1`
          : 'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1',
        { method: eventId ? 'PATCH' : 'POST', body: JSON.stringify(eventData) }
      )
      if (!eventId) {
        eventId = event.id
        setGoogleEventId(eventId)
      }

      let meetUrl = ''
      for (let attempt = 0; attempt < 10 && !meetUrl; attempt += 1) {
        const event = await request(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`
        )
        meetUrl = event.hangoutLink || event.conferenceData?.entryPoints?.find((entry) => entry.entryPointType === 'video')?.uri || ''
        if (!meetUrl && attempt < 9) await new Promise((resolve) => setTimeout(resolve, 1000))
      }
      if (!meetUrl) throw new Error('The calendar event was created, but Google has not returned its Meet link yet. Try Generate again.')

      setLink(meetUrl)
      setGoogleMeetUrl(meetUrl)
      setGoogleEventMeta(`${title.trim()}|${dateTime}`)
      setLinkHint('Google Meet room created and its link added here.')
      try {
        await navigator.clipboard.writeText(meetUrl)
        setLinkHint('Google Meet room created. Its link is in the form and copied to your clipboard.')
      } catch {
        setLinkHint('Google Meet room created and its link added here. Copy it from the field if needed.')
      }
    } catch (error) {
      console.error('Google Meet generation failed:', error)
      setFormError(error?.message || 'Could not create the Google Meet room.')
    } finally {
      setGeneratingMeet(false)
    }
  }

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
    let parsedLink
    try {
      parsedLink = new URL(normalizeUrl(cleanLink))
    } catch {
      setFormError('Please enter a valid meeting URL.')
      return
    }
    if (!['https:', 'http:'].includes(parsedLink.protocol)) {
      setFormError('Meeting links must use HTTP or HTTPS.')
      return
    }
    if (
      (parsedLink.hostname === 'meet.google.com' && parsedLink.pathname === '/new') ||
      (parsedLink.hostname === 'zoom.us' && parsedLink.pathname.startsWith('/start')) ||
      (parsedLink.hostname === 'teams.microsoft.com' && parsedLink.pathname.endsWith('/new'))
    ) {
      setFormError('Open the meeting service, create the room, then paste its room link here.')
      return
    }
    if (googleEventId && cleanLink === googleMeetUrl && googleEventMeta !== `${cleanTitle}|${dateTime}`) {
      setFormError('Generate the Google Meet again to update its calendar event for this title and time.')
      return
    }

    const selectedProjectInfo = projects.find((p) => p.id === selectedProjectId)
    const pName = selectedProjectInfo ? selectedProjectInfo.title : 'General'
    const effectiveVisibility = visibility

    setSubmitting(true)
    try {
      const meetingRef = await addDoc(collection(db, 'meetings'), {
        title: cleanTitle,
        dateTime,
        link: normalizeUrl(cleanLink),
        userId: user.uid,
        userName,
        workspaceId: user.uid,
        googleCalendarEventId: cleanLink === googleMeetUrl ? googleEventId || null : null,
        projectId: selectedProjectId || null,
        projectName: pName,
        visibility: effectiveVisibility,
        createdAt: serverTimestamp(),
      })

      await logActivity(
        'scheduled a meeting for',
        `${cleanTitle} (${pName})`,
        effectiveVisibility === 'project' ? selectedProjectId || null : null,
        meetingRef.id
      )

      setTitle('')
      setDateTime('')
      setLink('')
      setLinkHint('')
      setGoogleEventId('')
      setGoogleEventMeta('')
      setGoogleMeetUrl('')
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
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] leading-[1.15] text-[#20201F] dark:text-[#F3F3EE]">
            Meetings
          </h1>
          <p className="mt-1 text-sm text-[#686861] dark:text-[#9A9A93]">
            Schedule project or private meetings and review extracted outcomes
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => navigate('/meetings/import')}
          className="h-9 px-3.5 text-[13px] gap-1.5"
        >
          <Download size={14} strokeWidth={1.6} />
          Import from Google Meet
        </Button>
      </header>
      {openMeetingError && (
        <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/[0.06] px-3 py-2.5 text-[13px] text-red-700 dark:text-red-200">
          {openMeetingError}
        </p>
      )}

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
        contentClassName="p-6"
      >
        <h2 className="text-[16px] font-medium text-[#20201F] dark:text-[#F3F3EE] mb-4 pr-14">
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
                className="h-10 px-3 rounded-lg text-[14px] bg-[#F7F7F4] dark:bg-[#292926] border border-black/[0.08] dark:border-white/[0.08] text-[#20201F] dark:text-[#F3F3EE] placeholder:text-[#737373] focus:outline-none focus:border-[#5E3A5C]"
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
                  className="h-10 w-full pl-9 pr-3 rounded-lg text-[14px] bg-[#F7F7F4] dark:bg-[#292926] border border-black/[0.08] dark:border-white/[0.08] text-[#20201F] dark:text-[#F3F3EE] placeholder:text-[#737373] focus:outline-none focus:border-[#5E3A5C]"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={handleGenerateMeet}
                  disabled={generatingMeet}
                  className="h-7 px-2.5 rounded-md text-[12px] font-medium bg-[#ECECE8] dark:bg-[#292926] text-[#525252] dark:text-[#a1a1a6] hover:text-[#20201F] dark:hover:text-[#F3F3EE] border border-black/[0.06] dark:border-white/[0.06] inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span>{generatingMeet ? 'Creating Meet…' : 'Auto-create Meet'}</span>
                </button>
                {[
                  { label: 'Google Meet', url: 'https://meet.google.com/new' },
                  { label: 'Zoom', url: 'https://zoom.us/start/videoconf' },
                  { label: 'Teams', url: 'https://teams.microsoft.com/l/meeting/new' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setLinkHint(`Create the room in ${preset.label}, then paste its meeting link above.`)
                      window.open(preset.url, '_blank', 'noopener,noreferrer')
                    }}
                    disabled={generatingMeet}
                    className="h-7 px-2.5 rounded-md text-[12px] font-medium bg-[#ECECE8] dark:bg-[#292926] text-[#525252] dark:text-[#a1a1a6] hover:text-[#20201F] dark:hover:text-[#F3F3EE] border border-black/[0.06] dark:border-white/[0.06] inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>Create on {preset.label}</span>
                    <ExternalLink size={11} strokeWidth={1.5} />
                  </button>
                ))}
              </div>
              {linkHint && <p className="text-[12px] text-[#737373] dark:text-[#85858b]">{linkHint}</p>}
            </div>
          </div>

          {formError && (
            <p className="text-[13px] text-[#8F2D42] dark:text-[#E5A4B3]" role="alert">
              {formError}
            </p>
          )}

          <div className="flex justify-end pt-2">
            <Button
              type="submit"
              variant="accent"
              disabled={!title.trim() || !dateTime || !link.trim() || submitting || generatingMeet}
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
          <div className="col-span-full bg-white dark:bg-[#20201F] border border-black/[0.08] dark:border-white/[0.08] rounded-xl py-12 text-center text-[14px] text-[#737373] dark:text-[#85858b]">
            No upcoming meetings scheduled.
          </div>
        ) : (
          visibleMeetings.map((meeting) => {
            const platform = getPlatformLabel(meeting.link)
            const isSelected = reviewingMeeting?.id === meeting.id
            return (
              <NotchCard
                key={meeting.id}
                corner="br"
                notchWidth={54}
                notchHeight={48}
                className={isSelected ? 'rounded-[22px] ring-2 ring-[#5E3A5C]/60 dark:ring-[#A1A19A]/50' : undefined}
                notch={
                  <button
                    type="button"
                    onClick={() =>
                      window.open(normalizeUrl(meeting.link), '_blank', 'noopener,noreferrer')
                    }
                    aria-label={`Join ${platform || 'meeting'}`}
                    className="w-9 h-9 rounded-full bg-[#5E3A5C] text-[#F3F3EE] flex items-center justify-center hover:bg-[#30242F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A1A19A] transition-colors cursor-pointer"
                  >
                    <ExternalLink size={14} strokeWidth={1.6} />
                  </button>
                }
                contentClassName="p-5 flex flex-col gap-4 group"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3
                      className="text-[16px] font-medium text-[#20201F] dark:text-[#F3F3EE] line-clamp-2 break-words"
                      title={meeting.title}
                    >
                      {meeting.title}
                    </h3>
                    {meeting.projectName &&
                      meeting.projectName !== 'General' &&
                      meeting.projectName !== 'General / No Project' && (
                        <span className="mt-0.5 block truncate text-[12px] text-[#737373] dark:text-[#85858b]" title={meeting.projectName}>
                          {meeting.projectName}
                        </span>
                      )}
                  </div>
                  {user.uid === meeting.userId && (
                    <button
                      type="button"
                      onClick={() => handleDelete(meeting.id)}
                      aria-label={`Delete ${meeting.title}`}
                      className="shrink-0 p-1.5 rounded-md text-[#737373] hover:text-[#dc2626] dark:hover:text-[#e5484d] opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A1A19A] transition-opacity cursor-pointer"
                    >
                      <Trash2 size={15} strokeWidth={1.5} />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3 p-3 rounded-lg bg-[#F7F7F4] dark:bg-[#151514] border border-black/[0.06] dark:border-white/[0.06]">
                  <Calendar size={16} strokeWidth={1.5} className="text-[#737373] dark:text-[#85858b] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium font-mono-tabular text-[#20201F] dark:text-[#F3F3EE]">
                      {formatMeetingDate(meeting.dateTime)}
                    </div>
                    <div className="text-[12px] text-[#737373] dark:text-[#85858b] truncate">
                      Host: {meeting.userName || 'Unknown'}
                    </div>
                  </div>
                </div>

                <div className="pr-14 pt-1 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#525252] dark:text-[#a1a1a6]">
                  <span className="inline-flex items-center gap-1.5">
                    <Video size={14} strokeWidth={1.5} />
                    <span>{platform || 'Meeting link'}</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setOpenMeetingError(''); setReviewingMeeting(meeting) }}
                      className="inline-flex h-7 items-center rounded-md border border-[#30242F]/15 px-2.5 text-[12px] font-medium text-[#5E3A5C] hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] dark:border-[#A1A19A]/20 dark:text-[#D2D2CC] dark:hover:bg-white/[0.06] dark:focus-visible:ring-[#A1A19A] cursor-pointer transition-colors"
                    >
                      Review outcomes
                    </button>
                    <span className="px-2 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[11px] font-mono-tabular">
                      {meeting.visibility === 'project' ? 'Project' : 'Private'}
                    </span>
                  </div>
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

      {reviewingMeeting && (
        <MeetingOutcomeReviewDrawer
          meeting={visibleMeetings.find((m) => m.id === reviewingMeeting.id) || reviewingMeeting}
          project={projects.find((p) => p.id === reviewingMeeting.projectId) || null}
          user={user}
          onClose={() => setReviewingMeeting(null)}
        />
      )}
    </div>
  )
}
