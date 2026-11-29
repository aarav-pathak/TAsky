import { useState, useEffect } from 'react'
import { db } from '../lib/firebase'
import {
  collection,
  query,
  onSnapshot,
  doc,
  updateDoc,
  addDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { ChevronLeft, ChevronRight, X, Plus, Trash2, CheckCircle2, Circle } from 'lucide-react'
import { cn } from '../lib/utils'
import { Button } from '../components/ui/button'
import { Select } from '../components/ui/select'
import ConfirmModal from '../components/ui/ConfirmModal'
import { NotchCard } from '../design'

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export default function CalendarPage() {
  const { user } = useAuth()
  const userName = user?.displayName || user?.email?.split('@')[0] || 'Unknown'

  const [currentDate, setCurrentDate] = useState(new Date())
  const [tasks, setTasks] = useState([])
  const [meetings, setMeetings] = useState([])
  const [projects, setProjects] = useState([])

  const [selectedDate, setSelectedDate] = useState(null)
  const [viewMode, setViewMode] = useState('month')
  const [newItemTitle, setNewItemTitle] = useState('')
  const [newItemProject, setNewItemProject] = useState('')
  const [confirmAction, setConfirmAction] = useState(null)

  useEffect(() => {
    if (!user) return

    const unsubProjects = onSnapshot(query(collection(db, 'projects')), (snapshot) => {
      const projData = []
      const userEmail = user.email?.toLowerCase()
      snapshot.forEach((d) => {
        const data = d.data()
        const isLeader = data.leaderId === user.uid
        const isMember = data.members?.some(
          (m) => m.uid === user.uid || (userEmail && m.email?.toLowerCase() === userEmail)
        )
        if (isLeader || isMember) {
          projData.push({ id: d.id, ...data })
        }
      })
      setProjects(projData)
    })

    const unsubTasks = onSnapshot(query(collection(db, 'tasks')), (snapshot) => {
      const tasksData = []
      snapshot.forEach((d) => {
        tasksData.push({ id: d.id, ...d.data() })
      })
      setTasks(tasksData)
    })

    const unsubMeetings = onSnapshot(query(collection(db, 'meetings')), (snapshot) => {
      const meetingsData = []
      snapshot.forEach((d) => {
        meetingsData.push({ id: d.id, ...d.data() })
      })
      setMeetings(meetingsData)
    })

    return () => {
      unsubProjects()
      unsubTasks()
      unsubMeetings()
    }
  }, [user])

  const projectIds = new Set(projects.map((p) => p.id))
  const leaderProjectIds = new Set(projects.filter((p) => p.leaderId === user?.uid).map((p) => p.id))
  const canDeleteItem = (item) =>
    Boolean(item) && (item.userId === user?.uid || (item.projectId && leaderProjectIds.has(item.projectId)))
  const visibleTasks = tasks.filter(
    (t) => t.userId === user?.uid || (t.projectId && projectIds.has(t.projectId))
  )
  const visibleMeetings = meetings.filter((m) => {
    if (m.userId === user?.uid) return true
    if (m.visibility === 'public') return true
    if (m.visibility === 'project' && m.projectId && projectIds.has(m.projectId)) return true
    if (!m.visibility && m.projectId && projectIds.has(m.projectId)) return true
    return false
  })

  const logActivity = async (action, target, projectId = null) => {
    try {
      await addDoc(collection(db, 'activity_logs'), {
        userId: user?.uid || null,
        userName,
        type: 'calendar',
        action,
        target,
        projectId,
        timestamp: serverTimestamp(),
      })
    } catch (err) {
      console.error('Activity logging failed:', err)
    }
  }

  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const firstDay = new Date(year, month, 1).getDay()
  const blanks = Array.from({ length: firstDay }, (_, i) => i)
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1)

  const handleDayClick = (dateStr) => {
    setSelectedDate(dateStr)
    setNewItemTitle('')
    setNewItemProject('')
  }

  const handleDragStart = (e, item) => {
    e.dataTransfer.setData('source', JSON.stringify(item))
  }

  const handleDrop = async (e, dateStr) => {
    e.preventDefault()
    const sourceData = e.dataTransfer.getData('source')
    if (!sourceData) return

    try {
      const item = JSON.parse(sourceData)
      if (item.type === 'meeting') {
        const oldTime = item.data.dateTime ? item.data.dateTime.split('T')[1] : '09:00'
        await updateDoc(doc(db, 'meetings', item.id), { dateTime: `${dateStr}T${oldTime}` })
        await logActivity('rescheduled meeting', item.data.title, item.data.projectId || null)
      } else if (item.type === 'task') {
        await updateDoc(doc(db, 'tasks', item.id), { date: dateStr })
        await logActivity('moved task to', dateStr, item.data.projectId || null)
      }
    } catch (error) {
      console.error('Error updating date on drop:', error)
    }
  }

  const handleDeleteItem = (id, type) => {
    const targetItem =
      type === 'task'
        ? visibleTasks.find((t) => t.id === id)
        : meetings.find((m) => m.id === id)
    if (!canDeleteItem(targetItem)) return
    setConfirmAction({
      title: `Delete ${type}`,
      message: `Delete this ${type} permanently?`,
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, type === 'task' ? 'tasks' : 'meetings', id))
          await logActivity(`deleted ${type}`, targetItem ? targetItem.title : id, targetItem?.projectId || null)
        } catch (err) {
          console.error(err)
        }
      },
    })
  }

  const handleToggleTask = async (task) => {
    try {
      await updateDoc(doc(db, 'tasks', task.id), { completed: !task.completed })
      await logActivity(
        task.completed ? 'reopened task' : 'completed task',
        task.title,
        task.projectId || null
      )
    } catch (err) {
      console.error(err)
    }
  }

  const handleAddTask = async (e) => {
    e.preventDefault()
    if (!newItemTitle.trim()) return
    const targetDate = selectedDate || todayStr

    const selectedProjectInfo = projects.find((p) => p.id === newItemProject)
    const pName = selectedProjectInfo ? selectedProjectInfo.title : 'General'

    try {
      await addDoc(collection(db, 'tasks'), {
        title: newItemTitle.trim(),
        completed: false,
        userId: user.uid,
        date: targetDate,
        projectId: newItemProject || null,
        projectName: pName,
        createdAt: serverTimestamp(),
      })
      await logActivity('added a deadline for', pName, newItemProject || null)
      setNewItemTitle('')
      setNewItemProject('')
      setMobileAddOpen(false)
    } catch (err) {
      console.error(err)
    }
  }

  const getMappedItems = (dateStr) => ({
    dayMeetings: visibleMeetings.filter((m) => m.dateTime && m.dateTime.startsWith(dateStr)),
    dayTasks: visibleTasks.filter((t) => t.date === dateStr),
  })

  const agendaDates = Array.from(
    new Set([
      ...visibleMeetings.filter((m) => Boolean(m.dateTime)).map((m) => m.dateTime.split('T')[0]),
      ...visibleTasks.filter((t) => Boolean(t.date)).map((t) => t.date),
    ])
  ).sort()

  const formatSelectedDate = (dateStr) => {
    const [y, m, d] = dateStr.split('-').map(Number)
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'long',
      day: 'numeric',
    })
  }

  const todayStr = (() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  })()

  const activeDate = selectedDate || todayStr
  const activeDayNumber = Number(activeDate.split('-')[2])
  const { dayMeetings: activeMeetings, dayTasks: activeTasks } = getMappedItems(activeDate)
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`
  const monthEventCount =
    visibleMeetings.filter((m) => m.dateTime?.startsWith(monthPrefix)).length +
    visibleTasks.filter((t) => t.date?.startsWith(monthPrefix)).length

  const [mobileAddOpen, setMobileAddOpen] = useState(false)

  return (
    <div className="flex flex-col gap-4 md:h-[calc(100vh-4.5rem)] relative">
      {/* Mobile Top Pill Header */}
      <div className="md:hidden cut-box grain-surface rounded-full px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[14px] font-medium text-[#171717] dark:text-[#ededed] truncate">
            {MONTH_NAMES[month]} {year}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-[#235347]/12 dark:bg-[#235347]/30 text-[#163832] dark:text-[#8EB69B] text-[11px] font-mono-tabular shrink-0">
            {monthEventCount}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {['month', 'agenda'].map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={cn(
                'px-2.5 py-1 text-[12px] font-medium rounded-full transition-colors cursor-pointer',
                viewMode === mode
                  ? 'bg-[#171717] text-white dark:bg-[#ededed] dark:text-[#141415]'
                  : 'text-[#525252] dark:text-[#a1a1a6]'
              )}
            >
              {mode === 'month' ? 'Month' : 'Agenda'}
            </button>
          ))}
        </div>
      </div>

      {/* Desktop + Mobile Content */}
      {viewMode === 'month' ? (
        <>
          {/* Mobile Tactile Grain Calendar Card */}
          <div className="md:hidden flex flex-col gap-4">
            <NotchCard
              corner="br"
              notchWidth={60}
              notchHeight={56}
              radius={24}
              notch={
                <button
                  type="button"
                  onClick={() => setMobileAddOpen((prev) => !prev)}
                  aria-label="Add task for selected day"
                  className="w-11 h-11 rounded-full bg-[#171717] dark:bg-[#ededed] text-white dark:text-[#141415] flex items-center justify-center shadow-sm cursor-pointer"
                >
                  <Plus size={18} strokeWidth={1.75} />
                </button>
              }
              contentClassName="grain-surface p-5 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-[18px] font-semibold tracking-[-0.02em] text-[#171717] dark:text-[#ededed]">
                    {MONTH_NAMES[month]}
                  </h1>
                  <p className="text-[12px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                    {year}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
                    aria-label="Previous month"
                    className="w-8 h-8 rounded-full bg-black/[0.05] dark:bg-white/[0.07] flex items-center justify-center text-[#525252] dark:text-[#a1a1a6] cursor-pointer"
                  >
                    <ChevronLeft size={15} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentDate(new Date())
                      setSelectedDate(todayStr)
                    }}
                    className="h-8 px-3 rounded-full bg-black/[0.05] dark:bg-white/[0.07] text-[12px] font-medium text-[#171717] dark:text-[#ededed] cursor-pointer"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
                    aria-label="Next month"
                    className="w-8 h-8 rounded-full bg-black/[0.05] dark:bg-white/[0.07] flex items-center justify-center text-[#525252] dark:text-[#a1a1a6] cursor-pointer"
                  >
                    <ChevronRight size={15} strokeWidth={1.5} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-y-1 text-center">
                {DAY_NAMES.map((d) => (
                  <div
                    key={d}
                    className="py-1 text-[11px] font-medium text-[#737373] dark:text-[#85858b]"
                  >
                    {d[0]}
                  </div>
                ))}

                {blanks.map((b) => (
                  <div key={`m-blank-${b}`} className="h-10" />
                ))}

                {days.map((day) => {
                  const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                  const { dayMeetings, dayTasks } = getMappedItems(dateStr)
                  const hasItems = dayMeetings.length > 0 || dayTasks.length > 0
                  const isToday = dateStr === todayStr
                  const isSelected = dateStr === activeDate

                  return (
                    <div key={day} className="flex items-center justify-center h-10">
                      <button
                        type="button"
                        onClick={() => setSelectedDate(dateStr)}
                        className={cn(
                          'w-9 h-9 rounded-full text-[13px] font-mono-tabular flex flex-col items-center justify-center relative transition-all cursor-pointer',
                          isSelected
                            ? 'bg-[#2D6A4F] text-[#F1F5F2] font-medium'
                            : hasItems
                              ? 'bg-black/[0.06] dark:bg-white/[0.08] text-[#171717] dark:text-[#ededed]'
                              : 'text-[#525252] dark:text-[#a1a1a6]',
                          !isSelected && isToday && 'ring-1 ring-[#235347]/70'
                        )}
                      >
                        <span>{day}</span>
                        {hasItems && !isSelected && (
                          <span className="w-1 h-1 rounded-full bg-[#235347] dark:bg-[#8EB69B] absolute bottom-1" />
                        )}
                      </button>
                    </div>
                  )
                })}
              </div>

              <div className="pt-3 pr-14 border-t border-black/[0.07] dark:border-white/[0.08] flex items-center gap-5 min-w-0">
                <div>
                  <div className="text-[11px] text-[#737373] dark:text-[#85858b]">Selected</div>
                  <div className="text-[13px] font-mono-tabular font-medium text-[#171717] dark:text-[#ededed]">
                    {activeDate}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#737373] dark:text-[#85858b]">Schedule</div>
                  <div className="text-[13px] font-mono-tabular font-medium text-[#171717] dark:text-[#ededed]">
                    {activeTasks.length}t · {activeMeetings.length}m
                  </div>
                </div>
              </div>
            </NotchCard>

            {mobileAddOpen && (
              <form
                onSubmit={handleAddTask}
                className="cut-box grain-surface rounded-[22px] p-4 flex flex-col gap-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-medium text-[#171717] dark:text-[#ededed]">
                    New task · {formatSelectedDate(activeDate)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileAddOpen(false)}
                    className="p-1 text-[#737373] dark:text-[#85858b] cursor-pointer"
                  >
                    <X size={15} strokeWidth={1.5} />
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={newItemTitle}
                  onChange={(e) => setNewItemTitle(e.target.value)}
                  placeholder="Task title"
                  className="h-9 px-3 rounded-lg text-[13px] bg-white/80 dark:bg-[#141415]/80 border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] focus:outline-none focus:border-[#235347]"
                />
                <div className="flex gap-2">
                  <Select
                    value={newItemProject}
                    onChange={setNewItemProject}
                    ariaLabel="Project"
                    className="flex-1 h-9"
                    options={[
                      { value: '', label: 'No project' },
                      ...projects.map((p) => ({ value: p.id, label: p.title })),
                    ]}
                  />
                  <Button type="submit" variant="accent" size="sm" disabled={!newItemTitle.trim()}>
                    Add
                  </Button>
                </div>
              </form>
            )}

            {/* Mobile Selected Day Schedule */}
            <div className="cut-box grain-surface rounded-[22px] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#171717] dark:text-[#ededed]">
                  {formatSelectedDate(activeDate)}
                </span>
                <span className="text-[11px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                  {activeMeetings.length + activeTasks.length} items
                </span>
              </div>

              {activeMeetings.length === 0 && activeTasks.length === 0 ? (
                <p className="text-[13px] text-[#737373] dark:text-[#85858b]">
                  Nothing scheduled for this day.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {activeMeetings.map((m) => (
                    <div
                      key={m.id}
                      className="px-3 py-2.5 rounded-xl bg-[#235347]/12 dark:bg-[#235347]/30 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#163832] dark:text-[#8EB69B] truncate">
                          {m.title}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-[#525252] dark:text-[#a1a1a6]">
                          {m.dateTime.split('T')[1]}
                        </div>
                      </div>
                      {canDeleteItem(m) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(m.id, 'meeting')}
                          aria-label="Delete meeting"
                          className="p-1.5 text-[#737373] hover:text-[#dc2626] cursor-pointer"
                        >
                          <Trash2 size={14} strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  ))}
                  {activeTasks.map((t) => (
                    <div
                      key={t.id}
                      className="px-3 py-2.5 rounded-xl bg-white/60 dark:bg-[#141415]/60 border border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleTask(t)}
                        className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                      >
                        {t.completed ? (
                          <CheckCircle2 size={16} strokeWidth={1.5} className="text-[#16a34a] dark:text-[#4cc38a] shrink-0" />
                        ) : (
                          <Circle size={16} strokeWidth={1.5} className="text-[#737373] dark:text-[#85858b] shrink-0" />
                        )}
                        <span
                          className={cn(
                            'text-[13px] truncate',
                            t.completed
                              ? 'line-through text-[#737373] dark:text-[#85858b]'
                              : 'text-[#171717] dark:text-[#ededed]'
                          )}
                        >
                          {t.title}
                        </span>
                      </button>
                      {canDeleteItem(t) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(t.id, 'task')}
                          aria-label="Delete task"
                          className="p-1.5 text-[#737373] hover:text-[#dc2626] cursor-pointer"
                        >
                          <Trash2 size={14} strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Desktop 2-Column Bento Calendar */}
          <div className="hidden md:flex flex-1 min-h-0 gap-4">
            <div className="flex-1 min-w-0 cut-box grain-surface rounded-[24px] p-5 flex flex-col gap-4 overflow-hidden">
              <div className="flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#171717] dark:text-[#ededed]">
                    {MONTH_NAMES[month]} {year}
                  </h1>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
                      aria-label="Previous month"
                      className="w-8 h-8 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center justify-center text-[#525252] dark:text-[#a1a1a6] transition-colors cursor-pointer"
                    >
                      <ChevronLeft size={16} strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentDate(new Date())
                        setSelectedDate(todayStr)
                      }}
                      className="h-8 px-3 rounded-full bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-[12px] font-medium text-[#171717] dark:text-[#ededed] transition-colors cursor-pointer"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
                      aria-label="Next month"
                      className="w-8 h-8 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center justify-center text-[#525252] dark:text-[#a1a1a6] transition-colors cursor-pointer"
                    >
                      <ChevronRight size={16} strokeWidth={1.5} />
                    </button>
                  </div>
                </div>

                <div className="flex bg-black/[0.04] dark:bg-white/[0.06] rounded-full p-0.5 border border-black/[0.06] dark:border-white/[0.06]">
                  {['month', 'agenda'].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setViewMode(mode)}
                      className={cn(
                        'px-3.5 py-1 text-[12px] font-medium rounded-full transition-colors cursor-pointer',
                        viewMode === mode
                          ? 'bg-white dark:bg-[#19191b] text-[#171717] dark:text-[#ededed] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                          : 'text-[#525252] dark:text-[#a1a1a6] hover:text-[#171717] dark:hover:text-[#ededed]'
                      )}
                    >
                      {mode === 'month' ? 'Month' : 'Agenda'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-7 gap-2 shrink-0">
                {DAY_NAMES.map((d) => (
                  <div
                    key={d}
                    className="text-center text-[11px] font-medium text-[#737373] dark:text-[#85858b] pb-1"
                  >
                    {d}
                  </div>
                ))}
              </div>

              <div className="flex-1 grid grid-cols-7 auto-rows-fr gap-2 min-h-0 overflow-y-auto no-scrollbar">
                {blanks.map((b) => (
                  <div key={`blank-${b}`} className="rounded-[14px] bg-black/[0.015] dark:bg-white/[0.015]" />
                ))}

                {days.map((day) => {
                  const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                  const { dayMeetings, dayTasks } = getMappedItems(dateStr)
                  const isToday = dateStr === todayStr
                  const isSelected = dateStr === activeDate

                  return (
                    <div
                      key={day}
                      onClick={() => handleDayClick(dateStr)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleDrop(e, dateStr)}
                      className={cn(
                        'rounded-[14px] p-2 cursor-pointer transition-all flex flex-col min-h-[86px] border',
                        isSelected
                          ? 'bg-white/85 dark:bg-[#232325]/90 border-[#235347]/60 shadow-[0_4px_16px_-6px_rgba(35,83,71,0.32)]'
                          : 'bg-white/55 dark:bg-[#19191b]/55 border-black/[0.05] dark:border-white/[0.06] hover:bg-white/80 dark:hover:bg-[#232325]/70'
                      )}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className={cn(
                            'text-[12px] font-mono-tabular w-6 h-6 flex items-center justify-center rounded-full',
                            isToday
                              ? 'bg-[#2D6A4F] text-[#F1F5F2] font-medium'
                              : isSelected
                                ? 'text-[#163832] dark:text-[#8EB69B] font-semibold'
                                : 'text-[#525252] dark:text-[#a1a1a6]'
                          )}
                        >
                          {day}
                        </span>
                      </div>

                      <div className="flex flex-col gap-1 overflow-y-auto no-scrollbar">
                        {dayMeetings.map((meeting) => (
                          <div
                            key={meeting.id}
                            draggable
                            onDragStart={(e) =>
                              handleDragStart(e, { id: meeting.id, type: 'meeting', data: meeting })
                            }
                            onClick={(e) => e.stopPropagation()}
                            title={meeting.title}
                            className="text-[11px] px-1.5 py-0.5 rounded-md bg-[#235347]/12 dark:bg-[#235347]/30 text-[#163832] dark:text-[#8EB69B] font-medium truncate cursor-grab active:cursor-grabbing"
                          >
                            {meeting.title}
                          </div>
                        ))}

                        {dayTasks.map((task) => (
                          <div
                            key={task.id}
                            draggable
                            onDragStart={(e) =>
                              handleDragStart(e, { id: task.id, type: 'task', data: task })
                            }
                            onClick={(e) => e.stopPropagation()}
                            title={task.title}
                            className={cn(
                              'text-[11px] px-1.5 py-0.5 rounded-md bg-black/[0.05] dark:bg-white/[0.07] truncate cursor-grab active:cursor-grabbing',
                              task.completed
                                ? 'line-through text-[#737373] dark:text-[#85858b]'
                                : 'text-[#171717] dark:text-[#ededed]'
                            )}
                          >
                            {task.title}
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Desktop Day Agenda NotchCard */}
            <NotchCard
              className="w-[330px] lg:w-[360px] shrink-0 h-full"
              notchWidth={56}
              notchHeight={48}
              notch={
                <span className="w-9 h-9 rounded-full bg-[#2D6A4F] text-[#F1F5F2] text-[12px] font-mono-tabular font-medium flex items-center justify-center">
                  {activeDayNumber}
                </span>
              }
              contentClassName="p-5 h-full flex flex-col gap-4 grain-surface overflow-y-auto no-scrollbar"
            >
              <div className="pr-14">
                <span className="text-[11px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                  Selected day
                </span>
                <h2 className="text-[16px] font-semibold text-[#171717] dark:text-[#ededed]">
                  {formatSelectedDate(activeDate)}
                </h2>
              </div>

              <form
                onSubmit={handleAddTask}
                className="flex flex-col gap-2.5 bg-white/60 dark:bg-[#141415]/60 p-3.5 rounded-2xl border border-black/[0.06] dark:border-white/[0.07]"
              >
                <span className="text-[12px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                  Add deadline
                </span>
                <input
                  type="text"
                  required
                  value={newItemTitle}
                  onChange={(e) => setNewItemTitle(e.target.value)}
                  placeholder="Task title"
                  className="h-9 px-3 rounded-lg text-[13px] bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] focus:outline-none focus:border-[#235347]"
                />
                <Select
                  value={newItemProject}
                  onChange={setNewItemProject}
                  ariaLabel="Project"
                  className="h-9 w-full"
                  options={[
                    { value: '', label: 'No project' },
                    ...projects.map((p) => ({ value: p.id, label: p.title })),
                  ]}
                />
                <Button type="submit" variant="accent" size="sm" disabled={!newItemTitle.trim()} className="w-full">
                  <Plus size={14} strokeWidth={1.5} />
                  <span>Add task</span>
                </Button>
              </form>

              <div className="flex flex-col gap-4">
                <div>
                  <h3 className="text-[12px] font-medium text-[#737373] dark:text-[#85858b] mb-2">
                    Meetings
                  </h3>
                  {activeMeetings.length === 0 ? (
                    <p className="text-[13px] text-[#737373] dark:text-[#85858b]">None scheduled.</p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {activeMeetings.map((m) => (
                        <div
                          key={m.id}
                          className="p-3 rounded-xl bg-[#235347]/12 dark:bg-[#235347]/30 flex items-center justify-between gap-2 group"
                        >
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium text-[#163832] dark:text-[#8EB69B] truncate">
                              {m.title}
                            </div>
                            <div className="text-[12px] font-mono-tabular text-[#525252] dark:text-[#a1a1a6]">
                              {m.dateTime.split('T')[1]}
                            </div>
                          </div>
                          {canDeleteItem(m) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(m.id, 'meeting')}
                              aria-label="Delete meeting"
                              className="p-1.5 rounded-lg text-[#737373] hover:text-[#dc2626] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                            >
                              <Trash2 size={14} strokeWidth={1.5} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-[12px] font-medium text-[#737373] dark:text-[#85858b] mb-2">
                    Tasks due
                  </h3>
                  {activeTasks.length === 0 ? (
                    <p className="text-[13px] text-[#737373] dark:text-[#85858b]">None due.</p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {activeTasks.map((t) => (
                        <div
                          key={t.id}
                          className="p-3 rounded-xl bg-white/60 dark:bg-[#141415]/60 border border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2 group"
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleTask(t)}
                            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                          >
                            {t.completed ? (
                              <CheckCircle2 size={16} strokeWidth={1.5} className="text-[#16a34a] dark:text-[#4cc38a] shrink-0" />
                            ) : (
                              <Circle size={16} strokeWidth={1.5} className="text-[#737373] dark:text-[#85858b] shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div
                                className={cn(
                                  'text-[13px] font-medium truncate',
                                  t.completed
                                    ? 'line-through text-[#737373] dark:text-[#85858b]'
                                    : 'text-[#171717] dark:text-[#ededed]'
                                )}
                              >
                                {t.title}
                              </div>
                              {t.projectName && (
                                <div className="text-[11px] text-[#737373] dark:text-[#85858b] truncate">
                                  {t.projectName}
                                </div>
                              )}
                            </div>
                          </button>
                          {canDeleteItem(t) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(t.id, 'task')}
                              aria-label="Delete task"
                              className="p-1.5 rounded-lg text-[#737373] hover:text-[#dc2626] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                            >
                              <Trash2 size={14} strokeWidth={1.5} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </NotchCard>
          </div>
        </>
      ) : (
        <div className="cut-box grain-surface rounded-[24px] flex-1 overflow-y-auto p-5 md:p-6">
          <div className="hidden md:flex items-center justify-between mb-5">
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#171717] dark:text-[#ededed]">
              Agenda
            </h1>
            <div className="flex bg-black/[0.04] dark:bg-white/[0.06] rounded-full p-0.5 border border-black/[0.06] dark:border-white/[0.06]">
              {['month', 'agenda'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  className={cn(
                    'px-3.5 py-1 text-[12px] font-medium rounded-full transition-colors cursor-pointer',
                    viewMode === mode
                      ? 'bg-white dark:bg-[#19191b] text-[#171717] dark:text-[#ededed] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                      : 'text-[#525252] dark:text-[#a1a1a6] hover:text-[#171717] dark:hover:text-[#ededed]'
                  )}
                >
                  {mode === 'month' ? 'Month' : 'Agenda'}
                </button>
              ))}
            </div>
          </div>

          {agendaDates.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-[14px] text-[#737373] dark:text-[#85858b]">
              No upcoming events or deadlines.
            </div>
          ) : (
            <div className="max-w-2xl mx-auto flex flex-col gap-6">
              {agendaDates.map((dateStr) => {
                const { dayMeetings, dayTasks } = getMappedItems(dateStr)
                return (
                  <div key={dateStr} className="flex flex-col gap-2">
                    <div className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6] pb-2 border-b border-black/[0.08] dark:border-white/[0.08]">
                      {formatSelectedDate(dateStr)}
                    </div>

                    {dayMeetings.map((meeting) => (
                      <div
                        key={meeting.id}
                        className="px-3 py-2 rounded-lg bg-[#235347]/12 dark:bg-[#235347]/30 text-[#163832] dark:text-[#8EB69B] text-[13px] font-medium flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{meeting.title}</span>
                        <span className="text-[12px] font-mono-tabular shrink-0">
                          {meeting.dateTime.split('T')[1]}
                        </span>
                      </div>
                    ))}

                    {dayTasks.map((task) => (
                      <div
                        key={task.id}
                        className="px-3 py-2 rounded-lg border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleTask(task)}
                          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                        >
                          {task.completed ? (
                            <CheckCircle2 size={16} strokeWidth={1.5} className="text-[#16a34a] dark:text-[#4cc38a] shrink-0" />
                          ) : (
                            <Circle size={16} strokeWidth={1.5} className="text-[#737373] dark:text-[#85858b] shrink-0" />
                          )}
                          <span
                            className={cn(
                              'text-[13px] truncate',
                              task.completed
                                ? 'line-through text-[#737373] dark:text-[#85858b]'
                                : 'text-[#171717] dark:text-[#ededed]'
                            )}
                          >
                            {task.title}
                          </span>
                        </button>
                        {task.projectName && task.projectName !== 'General' && task.projectName !== 'General / No Project' && (
                          <span className="text-[12px] text-[#737373] dark:text-[#85858b] shrink-0">
                            {task.projectName}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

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
