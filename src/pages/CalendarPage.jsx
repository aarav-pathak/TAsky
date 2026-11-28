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
import ConfirmModal from '../components/ui/ConfirmModal'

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
        if (d.data().workspaceId === user.uid || d.data().userId === user.uid) {
          meetingsData.push({ id: d.id, ...d.data() })
        }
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
  const visibleTasks = tasks.filter(
    (t) => t.userId === user?.uid || (t.projectId && projectIds.has(t.projectId))
  )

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
    setConfirmAction({
      title: `Delete ${type}`,
      message: `Delete this ${type} permanently?`,
      destructive: true,
      onConfirm: async () => {
        const item =
          type === 'task'
            ? visibleTasks.find((t) => t.id === id)
            : meetings.find((m) => m.id === id)
        try {
          await deleteDoc(doc(db, type === 'task' ? 'tasks' : 'meetings', id))
          await logActivity(`deleted ${type}`, item ? item.title : id, item?.projectId || null)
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
    if (!newItemTitle.trim() || !selectedDate) return

    const selectedProjectInfo = projects.find((p) => p.id === newItemProject)
    const pName = selectedProjectInfo ? selectedProjectInfo.title : 'General'

    try {
      await addDoc(collection(db, 'tasks'), {
        title: newItemTitle.trim(),
        completed: false,
        userId: user.uid,
        date: selectedDate,
        projectId: newItemProject || null,
        projectName: pName,
        createdAt: serverTimestamp(),
      })
      await logActivity('added a deadline for', pName, newItemProject || null)
      setNewItemTitle('')
      setNewItemProject('')
    } catch (err) {
      console.error(err)
    }
  }

  const getMappedItems = (dateStr) => ({
    dayMeetings: meetings.filter((m) => m.dateTime && m.dateTime.startsWith(dateStr)),
    dayTasks: visibleTasks.filter((t) => t.date === dateStr),
  })

  const agendaDates = Array.from(
    new Set([
      ...meetings.filter((m) => Boolean(m.dateTime)).map((m) => m.dateTime.split('T')[0]),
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

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] md:h-[calc(100vh-4rem)] rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#19191b] overflow-hidden relative">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/[0.08] dark:border-white/[0.08] shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="text-[18px] font-semibold tracking-[-0.01em] text-[#171717] dark:text-[#ededed] min-w-[140px]">
            {MONTH_NAMES[month]} {year}
          </h1>
          {viewMode === 'month' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
                aria-label="Previous month"
                className="p-1.5 rounded-lg hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#525252] dark:text-[#a1a1a6] transition-colors cursor-pointer"
              >
                <ChevronLeft size={16} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
                aria-label="Next month"
                className="p-1.5 rounded-lg hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#525252] dark:text-[#a1a1a6] transition-colors cursor-pointer"
              >
                <ChevronRight size={16} strokeWidth={1.5} />
              </button>
            </div>
          )}
        </div>

        <div className="flex bg-[#f4f4f5] dark:bg-[#232325] rounded-lg p-0.5 border border-black/[0.06] dark:border-white/[0.06]">
          {['month', 'agenda'].map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={cn(
                'px-3 py-1 text-[13px] font-medium rounded-md transition-colors cursor-pointer',
                viewMode === mode
                  ? 'bg-white dark:bg-[#19191b] text-[#171717] dark:text-[#ededed] shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                  : 'text-[#525252] dark:text-[#a1a1a6] hover:text-[#171717] dark:hover:text-[#ededed]'
              )}
            >
              {mode === 'month' ? 'Month' : 'Agenda'}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      {viewMode === 'month' ? (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="grid grid-cols-7 border-b border-black/[0.08] dark:border-white/[0.08] bg-[#fafafa] dark:bg-[#141415] shrink-0">
            {DAY_NAMES.map((d) => (
              <div
                key={d}
                className="py-2 text-center text-[12px] font-medium text-[#737373] dark:text-[#85858b]"
              >
                <span className="hidden sm:inline">{d}</span>
                <span className="sm:hidden">{d[0]}</span>
              </div>
            ))}
          </div>

          <div className="flex-1 grid grid-cols-7 auto-rows-fr bg-black/[0.08] dark:bg-white/[0.08] gap-px overflow-y-auto">
            {blanks.map((b) => (
              <div key={`blank-${b}`} className="bg-white dark:bg-[#19191b] min-h-[76px] md:min-h-[104px]" />
            ))}

            {days.map((day) => {
              const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
              const { dayMeetings, dayTasks } = getMappedItems(dateStr)
              const isToday = new Date().toDateString() === new Date(year, month, day).toDateString()

              return (
                <div
                  key={day}
                  onClick={() => handleDayClick(dateStr)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDrop(e, dateStr)}
                  className="bg-white dark:bg-[#19191b] p-1.5 md:p-2 min-h-[76px] md:min-h-[104px] cursor-pointer hover:bg-[#fafafa] dark:hover:bg-[#232325]/60 transition-colors flex flex-col"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={cn(
                        'text-[12px] font-mono-tabular w-6 h-6 flex items-center justify-center rounded-md',
                        isToday
                          ? 'bg-[#2563eb] text-white font-medium'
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
                        className="text-[11px] px-1.5 py-0.5 rounded bg-[#2563eb]/10 dark:bg-[#3b82f6]/15 text-[#2563eb] dark:text-[#60a5fa] font-medium truncate cursor-grab active:cursor-grabbing"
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
                          'text-[11px] px-1.5 py-0.5 rounded bg-[#f4f4f5] dark:bg-[#232325] truncate cursor-grab active:cursor-grabbing',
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
      ) : (
        <div className="flex-1 overflow-y-auto p-6">
          {agendaDates.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[14px] text-[#737373] dark:text-[#85858b]">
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
                        className="px-3 py-2 rounded-lg bg-[#2563eb]/10 dark:bg-[#3b82f6]/15 text-[#2563eb] dark:text-[#60a5fa] text-[13px] font-medium flex items-center justify-between gap-2"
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

      {/* Day Drawer */}
      {selectedDate && (
        <>
          <div
            className="fixed inset-0 bg-black/25 z-40"
            onClick={() => setSelectedDate(null)}
          />
          <aside className="fixed z-50 bg-white dark:bg-[#19191b] border-black/[0.08] dark:border-white/[0.08] shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:shadow-none flex flex-col overflow-y-auto inset-x-0 bottom-0 h-[78vh] rounded-t-2xl border-t p-6 md:inset-y-0 md:left-auto md:right-0 md:h-full md:w-[340px] md:rounded-none md:border-l md:border-t-0">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-[16px] font-semibold text-[#171717] dark:text-[#ededed]">
                {formatSelectedDate(selectedDate)}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                aria-label="Close drawer"
                className="p-1.5 rounded-lg hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#737373] dark:text-[#85858b] cursor-pointer"
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>

            <form
              onSubmit={handleAddTask}
              className="flex flex-col gap-3 bg-[#fafafa] dark:bg-[#141415] p-4 rounded-xl border border-black/[0.08] dark:border-white/[0.08] mb-6"
            >
              <span className="text-[13px] font-medium text-[#171717] dark:text-[#ededed]">
                Add deadline
              </span>
              <input
                type="text"
                required
                value={newItemTitle}
                onChange={(e) => setNewItemTitle(e.target.value)}
                placeholder="Task title"
                className="h-9 px-3 rounded-lg text-[13px] bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] focus:outline-none focus:border-[#2563eb]"
              />
              <select
                value={newItemProject}
                onChange={(e) => setNewItemProject(e.target.value)}
                aria-label="Project"
                className="h-9 px-3 rounded-lg text-[13px] bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] focus:outline-none focus:border-[#2563eb] cursor-pointer"
              >
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <Button type="submit" variant="accent" disabled={!newItemTitle.trim()} className="h-9 w-full">
                <Plus size={15} strokeWidth={1.5} />
                <span>Add task</span>
              </Button>
            </form>

            <div className="flex flex-col gap-6">
              <div>
                <h3 className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6] mb-2">
                  Meetings
                </h3>
                {getMappedItems(selectedDate).dayMeetings.length === 0 ? (
                  <p className="text-[13px] text-[#737373] dark:text-[#85858b]">None scheduled.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {getMappedItems(selectedDate).dayMeetings.map((m) => (
                      <div
                        key={m.id}
                        className="p-3 rounded-xl bg-[#2563eb]/10 dark:bg-[#3b82f6]/15 flex items-center justify-between gap-2 group"
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-[#2563eb] dark:text-[#60a5fa] truncate">
                            {m.title}
                          </div>
                          <div className="text-[12px] font-mono-tabular text-[#525252] dark:text-[#a1a1a6]">
                            {m.dateTime.split('T')[1]}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(m.id, 'meeting')}
                          aria-label="Delete meeting"
                          className="p-1.5 rounded-lg text-[#737373] hover:text-[#dc2626] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Trash2 size={14} strokeWidth={1.5} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6] mb-2">
                  Tasks due
                </h3>
                {getMappedItems(selectedDate).dayTasks.length === 0 ? (
                  <p className="text-[13px] text-[#737373] dark:text-[#85858b]">None due.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {getMappedItems(selectedDate).dayTasks.map((t) => (
                      <div
                        key={t.id}
                        className="p-3 rounded-xl border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-2 group"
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
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(t.id, 'task')}
                          aria-label="Delete task"
                          className="p-1.5 rounded-lg text-[#737373] hover:text-[#dc2626] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Trash2 size={14} strokeWidth={1.5} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </>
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
