import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { Bell } from 'lucide-react'
import { db } from '../lib/firebase'
import { cn } from '../lib/utils'
import { ChangelogTimeline } from './ui/changelog-timeline'

function formatRelativeTime(ms, nowMs) {
  if (!ms) return 'Just now'
  const diff = nowMs - ms
  if (diff < 60_000) return 'Just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' })
}

function toIsoDate(ms) {
  const d = new Date(ms || Date.now())
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function resolveNotificationRoute(act) {
  const action = (act.action || '').toLowerCase()
  if (act.type === 'note' || action.includes('note') || action.includes('agenda')) {
    return act.entityId ? `/notes?note=${act.entityId}` : '/notes'
  }
  if (act.type === 'meeting' || action.includes('meeting')) {
    return '/meetings'
  }
  if (act.type === 'calendar') {
    return '/calendar'
  }
  if (act.projectId) {
    return `/dashboard?project=${act.projectId}`
  }
  return '/dashboard'
}

function resolveCategory(act) {
  const action = (act.action || '').toLowerCase()
  if (action.includes('completed') || action.includes('deleted')) return 'fixed'
  if (action.includes('added') || action.includes('created') || action.includes('scheduled') || action.includes('invited')) {
    return 'new'
  }
  return 'improved'
}

export default function NotificationPanel({ user, mobile = false }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [coords, setCoords] = useState({ top: 16, left: 72, width: 440 })
  const [myProjectIds, setMyProjectIds] = useState(() => new Set())
  const [activities, setActivities] = useState([])
  const [meetings, setMeetings] = useState([])
  const [lastSeenMs, setLastSeenMs] = useState(() => {
    if (typeof window === 'undefined' || !user?.uid) return 0
    return Number(localStorage.getItem(`taskflow_notif_seen_${user.uid}`) || 0)
  })

  const triggerRef = useRef(null)
  const panelRef = useRef(null)

  useEffect(() => {
    if (!user?.uid || !db) return
    const userEmail = user.email?.toLowerCase()

    const unsubProjects = onSnapshot(query(collection(db, 'projects')), (snap) => {
      const ids = new Set()
      snap.forEach((d) => {
        const data = d.data()
        const isLeader = data.leaderId === user.uid
        const isMember = data.members?.some(
          (m) => m.uid === user.uid || (userEmail && m.email?.toLowerCase() === userEmail)
        )
        if (isLeader || isMember) ids.add(d.id)
      })
      setMyProjectIds(ids)
    })

    const unsubAct = onSnapshot(
      query(collection(db, 'activity_logs'), orderBy('timestamp', 'desc'), limit(25)),
      (snap) => {
        const list = []
        snap.forEach((d) => list.push({ id: d.id, ...d.data() }))
        setActivities(list)
      }
    )

    const unsubMeet = onSnapshot(
      query(collection(db, 'meetings'), orderBy('dateTime', 'asc')),
      (snap) => {
        const list = []
        snap.forEach((d) => list.push({ id: d.id, ...d.data() }))
        setMeetings(list)
      }
    )

    return () => {
      unsubProjects()
      unsubAct()
      unsubMeet()
    }
  }, [user?.uid, user?.email])

  const entries = useMemo(() => {
    if (!user) return []
    const items = []

    // Upcoming meetings within next 24h
    const next24h = nowMs + 24 * 60 * 60 * 1000
    meetings.forEach((m) => {
      const isVisible =
        m.userId === user.uid ||
        m.visibility === 'public' ||
        (m.projectId && myProjectIds.has(m.projectId))
      if (!isVisible || !m.dateTime) return
      const meetMs = new Date(m.dateTime).getTime()
      if (!Number.isNaN(meetMs) && meetMs >= nowMs - 15 * 60_000 && meetMs <= next24h) {
        items.push({
          id: `meet-${m.id}`,
          date: toIsoDate(meetMs),
          category: 'new',
          title: `Meeting: ${m.title}`,
          summary: `${new Date(m.dateTime).toLocaleString([], {
            weekday: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })} · Host: ${m.userName || 'Team'}`,
          href: '/meetings',
          actionLabel: 'Open Meetings',
          timeMs: m.createdAt?.toMillis ? m.createdAt.toMillis() : nowMs,
        })
      }
    })

    // Scoped project activity + team notes/meetings
    activities.forEach((act) => {
      const isNoteOrMeeting = act.type === 'note' || act.type === 'meeting'
      const allowed = act.projectId
        ? myProjectIds.has(act.projectId)
        : isNoteOrMeeting || act.userId === user.uid
      if (!allowed) return
      const timeMs = act.timestamp?.toMillis ? act.timestamp.toMillis() : nowMs
      const route = resolveNotificationRoute(act)
      items.push({
        id: `act-${act.id}`,
        date: toIsoDate(timeMs),
        category: resolveCategory(act),
        title: `${act.userName || 'Someone'} ${act.action} ${act.target || ''}`.trim(),
        summary: `${formatRelativeTime(timeMs, nowMs)} · Click below to jump directly`,
        href: route,
        actionLabel:
          route.startsWith('/notes')
            ? 'Open Note'
            : route.startsWith('/meetings')
              ? 'Open Meetings'
              : route.startsWith('/calendar')
                ? 'Open Calendar'
                : 'Open Project',
        timeMs,
      })
    })

    return items.slice(0, 18)
  }, [activities, meetings, myProjectIds, user, nowMs])

  const unreadCount = useMemo(
    () => entries.filter((n) => n.timeMs > lastSeenMs).length,
    [entries, lastSeenMs]
  )

  useEffect(() => {
    if (!open) return

    const updatePos = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const panelW = Math.min(460, window.innerWidth - 24)
      if (mobile) {
        const left = Math.max(12, Math.min(rect.right - panelW, window.innerWidth - panelW - 12))
        setCoords({ top: rect.bottom + 10, left, width: panelW })
      } else {
        const top = Math.max(12, Math.min(rect.bottom - 420, window.innerHeight - 480))
        setCoords({ top, left: rect.right + 12, width: panelW })
      }
    }

    updatePos()

    const handlePointerDown = (e) => {
      if (!triggerRef.current?.contains(e.target) && !panelRef.current?.contains(e.target)) {
        setOpen(false)
      }
    }
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKey)
    window.addEventListener('resize', updatePos)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKey)
      window.removeEventListener('resize', updatePos)
    }
  }, [open, mobile])

  const markAllRead = () => {
    const now = Date.now()
    setLastSeenMs(now)
    if (user?.uid) {
      localStorage.setItem(`taskflow_notif_seen_${user.uid}`, String(now))
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setNowMs(Date.now())
          setOpen((prev) => !prev)
        }}
        title="Notifications"
        aria-label="Notifications"
        aria-expanded={open}
        className={cn(
          'relative rounded-full flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2D6A4F] cursor-pointer',
          mobile ? 'w-8 h-8' : 'group w-9 h-9',
          open
            ? 'bg-[#2D6A4F] text-[#F1F5F2]'
            : 'text-[#5C6B64] dark:text-[#94A89E] hover:text-[#141917] dark:hover:text-[#F1F5F2] hover:bg-[#1B4335]/[0.06] dark:hover:bg-[#95D5B2]/[0.08]'
        )}
      >
        <Bell size={16} strokeWidth={1.6} />
        {unreadCount > 0 && (
          <span
            aria-label={`${unreadCount} unread notifications`}
            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#2D6A4F] dark:bg-[#95D5B2] ring-2 ring-white dark:ring-[#171B19]"
          />
        )}
        {!mobile && (
          <span className="pointer-events-none absolute left-12 px-2 py-1 rounded-md bg-[#1B4335] dark:bg-[#F1F5F2] text-[#F1F5F2] dark:text-[#102B24] text-[11px] font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-sm">
            Notifications
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            style={{ top: coords.top, left: coords.left, width: coords.width }}
            className="fixed z-[9999] max-h-[82vh]"
          >
            <ChangelogTimeline
              entries={entries}
              title="Notifications"
              visibleEntries={7}
              status={{
                ref: 'workspace',
                commit: unreadCount > 0 ? `${unreadCount} unread` : 'all caught up',
                note: 'Hover to preview · Click to pin',
              }}
              onClose={() => setOpen(false)}
              onHistoryClick={entries.length > 0 ? markAllRead : undefined}
              historyLabel="Mark all read"
              onEntryAction={(entry) => {
                markAllRead()
                setOpen(false)
                navigate(entry.href || '/dashboard')
              }}
              className="w-full"
            />
          </div>,
          document.body
        )}
    </>
  )
}
