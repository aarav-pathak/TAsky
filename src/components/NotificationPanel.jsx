import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { Bell, Calendar, CheckCheck, FileText, FolderKanban, Video, X } from 'lucide-react'
import { db } from '../lib/firebase'
import { cn } from '../lib/utils'
import LinkedText from './LinkedText'

function formatRelativeTime(ms, nowMs) {
  if (!ms) return 'Just now'
  const diff = nowMs - ms
  if (diff < 60_000) return 'Just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' })
}

export default function NotificationPanel({ user, mobile = false }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [coords, setCoords] = useState({ top: 16, left: 72 })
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

  const notifications = useMemo(() => {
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
          kind: 'meeting',
          title: `Upcoming meeting: ${m.title}`,
          meta: new Date(m.dateTime).toLocaleString([], {
            weekday: 'short',
            hour: '2-digit',
            minute: '2-digit',
          }),
          timeMs: m.createdAt?.toMillis ? m.createdAt.toMillis() : nowMs,
          route: '/meetings',
        })
      }
    })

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

function resolveNotificationKind(act) {
  const action = (act.action || '').toLowerCase()
  if (act.type === 'note' || action.includes('note') || action.includes('agenda')) return 'note'
  if (act.type === 'meeting' || action.includes('meeting')) return 'meeting'
  if (act.type === 'calendar') return 'calendar'
  return 'activity'
}

    // Scoped project activity + team notes/meetings
    activities.forEach((act) => {
      const isNoteOrMeeting = act.type === 'note' || act.type === 'meeting'
      const allowed = act.projectId
        ? myProjectIds.has(act.projectId)
        : isNoteOrMeeting || act.userId === user.uid
      if (!allowed) return
      const timeMs = act.timestamp?.toMillis ? act.timestamp.toMillis() : 0
      items.push({
        id: `act-${act.id}`,
        kind: resolveNotificationKind(act),
        title: `${act.userName || 'Someone'} ${act.action} ${act.target || ''}`.trim(),
        meta: formatRelativeTime(timeMs, nowMs),
        timeMs,
        route: resolveNotificationRoute(act),
      })
    })

    return items.slice(0, 18)
  }, [activities, meetings, myProjectIds, user, nowMs])

  const unreadCount = useMemo(
    () => notifications.filter((n) => n.timeMs > lastSeenMs).length,
    [notifications, lastSeenMs]
  )

  useEffect(() => {
    if (!open) return

    const updatePos = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const panelW = Math.min(340, window.innerWidth - 24)
      if (mobile) {
        const left = Math.max(12, Math.min(rect.right - panelW, window.innerWidth - panelW - 12))
        setCoords({ top: rect.bottom + 10, left, width: panelW })
      } else {
        const top = Math.max(12, Math.min(rect.bottom - 380, window.innerHeight - 420))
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
            role="dialog"
            aria-label="Notifications"
            style={{ top: coords.top, left: coords.left, width: coords.width }}
            className="fixed z-[9999] bg-white dark:bg-[#171B19] border border-[#1B4335]/15 dark:border-[#95D5B2]/18 rounded-2xl shadow-[0_18px_44px_-12px_rgba(0,0,0,0.28)] dark:shadow-[0_20px_48px_-12px_rgba(0,0,0,0.7)] overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#1B4335]/10 dark:border-[#95D5B2]/12 bg-[#F1F5F2] dark:bg-[#102B24] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-semibold text-[#141917] dark:text-[#F1F5F2]">
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#2D6A4F]/15 dark:bg-[#2D6A4F]/40 text-[#1B4335] dark:text-[#95D5B2] text-[10px] font-mono-tabular font-medium">
                    {unreadCount} new
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="h-7 px-2 rounded-md text-[11px] font-medium text-[#2D6A4F] dark:text-[#95D5B2] hover:bg-[#1B4335]/[0.08] dark:hover:bg-[#95D5B2]/[0.1] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCheck size={13} strokeWidth={1.6} />
                    <span>Mark read</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close notifications"
                  className="w-7 h-7 rounded-md flex items-center justify-center text-[#5C6B64] dark:text-[#94A89E] hover:bg-[#1B4335]/[0.08] dark:hover:bg-[#95D5B2]/[0.1] cursor-pointer"
                >
                  <X size={14} strokeWidth={1.6} />
                </button>
              </div>
            </div>

            <div className="max-h-[340px] overflow-y-auto divide-y divide-[#1B4335]/[0.07] dark:divide-[#95D5B2]/[0.08]">
              {notifications.length === 0 ? (
                <div className="px-4 py-10 text-center text-[13px] text-[#5C6B64] dark:text-[#94A89E]">
                  You&apos;re all caught up.
                </div>
              ) : (
                notifications.map((item) => {
                  const isUnread = item.timeMs > lastSeenMs
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        markAllRead()
                        setOpen(false)
                        navigate(item.route)
                      }}
                      className={cn(
                        'w-full px-4 py-3 text-left flex items-start gap-3 transition-colors cursor-pointer hover:bg-[#F1F5F2]/70 dark:hover:bg-[#1E2824]/70',
                        isUnread && 'bg-[#2D6A4F]/[0.05] dark:bg-[#2D6A4F]/15'
                      )}
                    >
                      <span className="w-7 h-7 rounded-lg bg-[#2D6A4F]/12 dark:bg-[#2D6A4F]/30 text-[#1B4335] dark:text-[#95D5B2] flex items-center justify-center shrink-0 mt-0.5">
                        {item.kind === 'meeting' ? (
                          <Video size={14} strokeWidth={1.6} />
                        ) : item.kind === 'note' ? (
                          <FileText size={14} strokeWidth={1.6} />
                        ) : item.kind === 'calendar' ? (
                          <Calendar size={14} strokeWidth={1.6} />
                        ) : (
                          <FolderKanban size={14} strokeWidth={1.6} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] text-[#141917] dark:text-[#F1F5F2] leading-snug break-words">
                          <LinkedText text={item.title} />
                        </p>
                        <span className="text-[11px] font-mono-tabular text-[#5C6B64] dark:text-[#94A89E] mt-1 block">
                          {item.meta}
                        </span>
                      </div>
                      {isUnread && (
                        <span className="w-2 h-2 rounded-full bg-[#2D6A4F] dark:bg-[#95D5B2] shrink-0 mt-1.5" />
                      )}
                    </button>
                  )
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
