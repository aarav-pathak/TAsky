import { useEffect, useMemo, useState } from 'react'
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '../lib/firebase'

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

export function useNotifications(user) {
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [myProjectIds, setMyProjectIds] = useState(() => new Set())
  const [activities, setActivities] = useState([])
  const [meetings, setMeetings] = useState([])
  const [lastSeenMs, setLastSeenMs] = useState(() => {
    if (typeof window === 'undefined' || !user?.uid) return 0
    return Number(localStorage.getItem(`taskflow_notif_seen_${user.uid}`) || 0)
  })

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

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
      query(collection(db, 'activity_logs'), orderBy('timestamp', 'desc'), limit(35)),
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

    return items
  }, [activities, meetings, myProjectIds, user, nowMs])

  const unreadCount = useMemo(
    () => entries.filter((n) => n.timeMs > lastSeenMs).length,
    [entries, lastSeenMs]
  )

  const markAllRead = () => {
    const now = Date.now()
    setLastSeenMs(now)
    if (user?.uid) {
      localStorage.setItem(`taskflow_notif_seen_${user.uid}`, String(now))
    }
  }

  return { entries, unreadCount, markAllRead }
}
