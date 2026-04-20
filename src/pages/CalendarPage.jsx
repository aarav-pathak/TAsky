import { useState, useEffect } from 'react'
import { db } from '../lib/firebase'
import { collection, query, onSnapshot, doc, updateDoc, addDoc, serverTimestamp } from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { ChevronLeft, ChevronRight, X, Plus, Folder } from 'lucide-react'
import { cn } from '../lib/utils'
import { ButtonWithIcon } from '../components/ui/button-with-icon'
import FloatingActionMenu from '../components/ui/floating-action-menu'

function getDaysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate()
}

function getFirstDayOfMonth(year, month) {
  return new Date(year, month, 1).getDay()
}

export default function CalendarPage() {
  const { user } = useAuth()
  const userName = user?.displayName || user?.email?.split('@')[0] || 'Unknown'
  
  const [currentDate, setCurrentDate] = useState(new Date())
  
  const [tasks, setTasks] = useState([])
  const [meetings, setMeetings] = useState([])
  const [projects, setProjects] = useState([])
  
  const [selectedDate, setSelectedDate] = useState(null)
  const [viewMode, setViewMode] = useState('month') // 'month' | 'agenda'

  // New Event/Task Form in Drawer
  const [newItemTitle, setNewItemTitle] = useState('')
  const [newItemProject, setNewItemProject] = useState('')

  useEffect(() => {
    if (!user) return

    // Fetch Tasks
    const qTasks = query(collection(db, 'tasks'))
    const unsubTasks = onSnapshot(qTasks, (snapshot) => {
      const tasksData = []
      snapshot.forEach((doc) => {
        if (doc.data().userId === user.uid) {
          tasksData.push({ id: doc.id, ...doc.data() })
        }
      })
      setTasks(tasksData)
    })

    // Fetch Meetings
    const qMeetings = query(collection(db, 'meetings'))
    const unsubMeetings = onSnapshot(qMeetings, (snapshot) => {
      const meetingsData = []
      snapshot.forEach((doc) => {
        if (doc.data().workspaceId === user.uid || doc.data().userId === user.uid) {
          meetingsData.push({ id: doc.id, ...doc.data() })
        }
      })
      setMeetings(meetingsData)
    })

    // Fetch Projects
    const qProjects = query(collection(db, 'projects'))
    const unsubProjects = onSnapshot(qProjects, (snapshot) => {
      const projData = []
      snapshot.forEach(d => {
        const data = d.data()
        const isLeader = data.leaderId === user.uid
        const isMember = data.members?.some(m => m.uid === user.uid || m.email === user.email)
        if (isLeader || isMember) {
          projData.push({ id: d.id, ...data })
        }
      })
      setProjects(projData)
    })

    return () => {
      unsubTasks()
      unsubMeetings()
      unsubProjects()
    }
  }, [user])

  const logActivity = async (action, target) => {
    try {
      await addDoc(collection(db, 'activity_logs'), {
        userName,
        action,
        target,
        timestamp: serverTimestamp()
      })
    } catch (err) {
      console.error("Activity logging failed:", err)
    }
  }

  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()

  const daysInMonth = getDaysInMonth(year, month)
  const firstDay = getFirstDayOfMonth(year, month)

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ]
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1))
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1))

  const handleDayClick = (dateStr) => {
    setSelectedDate(dateStr)
    setNewItemTitle('')
    setNewItemProject('')
  }

  // --- Handlers ---

  const handleDragStart = (e, item) => {
    e.dataTransfer.setData('source', JSON.stringify(item))
  }

  const handleDragOver = (e) => {
    e.preventDefault()
  }

  const handleDrop = async (e, dateStr) => {
    e.preventDefault()
    const sourceData = e.dataTransfer.getData('source')
    if (!sourceData) return

    try {
      const item = JSON.parse(sourceData)
      if (item.type === 'meeting') {
        const oldTime = item.data.dateTime ? item.data.dateTime.split('T')[1] : '00:00'
        const newDateTime = `${dateStr}T${oldTime}`
        await updateDoc(doc(db, 'meetings', item.id), { dateTime: newDateTime })
      } else if (item.type === 'task') {
        await updateDoc(doc(db, 'tasks', item.id), { date: dateStr })
      }
    } catch (error) {
      console.error("Error updating date on drop:", error)
    }
  }

  const handleAddTask = async (e) => {
    e.preventDefault()
    if (!newItemTitle.trim() || !selectedDate) return

    const selectedProjectInfo = projects.find(p => p.id === newItemProject)
    const pName = selectedProjectInfo ? selectedProjectInfo.title : 'General / No Project'

    try {
      await addDoc(collection(db, 'tasks'), {
        title: newItemTitle.trim(),
        completed: false,
        userId: user.uid,
        date: selectedDate,
        projectId: newItemProject || null,
        projectName: pName,
        createdAt: serverTimestamp()
      })
      await logActivity('added a calendar deadline for', pName)
      
      setNewItemTitle('')
      setNewItemProject('')
    } catch (err) {
      console.error(err)
    }
  }

  // --- Map elements helper ---
  const blanks = Array.from({ length: firstDay }, (_, i) => i)
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1)

  const getMappedItems = (dateStr) => {
    const dayMeetings = meetings.filter(m => m.dateTime && m.dateTime.startsWith(dateStr))
    const dayTasks = tasks.filter(t => t.date === dateStr)
    return { dayMeetings, dayTasks }
  }

  const agendaDates = Array.from(new Set([
    ...meetings.filter(m => !!m.dateTime).map(m => m.dateTime.split('T')[0]),
    ...tasks.filter(t => !!t.date).map(t => t.date)
  ])).sort()

  const renderPillText = (item, isMeeting = false) => {
    if (item.projectName && item.projectName !== 'General / No Project') {
      return `[${item.projectName}] ${item.title}`
    }
    return item.title
  }

  const renderAgendaView = () => {
    if (agendaDates.length === 0) {
      return (
        <div className="flex-1 flex items-center justify-center text-steel-400 dark:text-steel-500 transition-colors">
          No upcoming events.
        </div>
      )
    }

    return (
      <div className="flex-1 overflow-y-auto p-6 bg-white dark:bg-steel-800 transition-colors">
        <div className="max-w-3xl mx-auto flex flex-col gap-8">
          {agendaDates.map(dateStr => {
            const { dayMeetings, dayTasks } = getMappedItems(dateStr)
            const [y, m, d] = dateStr.split('-')
            const dateObj = new Date(y, parseInt(m)-1, d)
            const niceDate = dateObj.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
            
            return (
              <div key={dateStr} className="flex flex-col">
                <div className="text-steel-500 dark:text-steel-400 font-medium pb-2 border-b border-steel-100 dark:border-steel-700 mb-4 transition-colors sticky top-0 bg-white dark:bg-steel-800 z-10 pt-2">
                  {niceDate}
                </div>
                
                <div className="flex flex-col gap-2">
                  {dayMeetings.map(meeting => (
                    <div 
                      key={meeting.id} 
                      className="bg-steel-800 dark:bg-steel-200 text-white dark:text-steel-900 text-xs px-3 py-2 rounded font-medium transition-colors truncate"
                    >
                      {meeting.dateTime.split('T')[1]} - {renderPillText(meeting, true)}
                    </div>
                  ))}
                  
                  {dayTasks.map(task => (
                    <div 
                      key={task.id} 
                      className={cn(
                        "border text-xs px-3 py-2 rounded font-medium transition-colors flex items-center gap-2 truncate",
                        task.completed 
                          ? "opacity-50 line-through border-steel-200 text-steel-400 dark:border-steel-700 dark:text-steel-500" 
                          : "border-steel-300 text-steel-700 dark:border-steel-600 dark:text-steel-300"
                      )}
                    >
                      {renderPillText(task)}
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-[calc(100vh-8rem)] relative rounded-xl border border-steel-200 dark:border-steel-700 overflow-hidden shadow-sm transition-colors">
      
      {/* Main Calendar Content */}
      <div className="flex-1 flex flex-col bg-white dark:bg-steel-800 transition-colors z-10">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-steel-200 dark:border-steel-700 transition-colors shrink-0">
          <div className="flex items-center gap-4">
            <h2 className="text-xl font-bold text-steel-800 dark:text-steel-50 transition-colors min-w-[150px]">
              {monthNames[month]} {year}
            </h2>
            {viewMode === 'month' && (
              <div className="flex items-center gap-1">
                <button 
                  onClick={prevMonth}
                  className="p-1 rounded-md hover:bg-steel-100 dark:hover:bg-steel-700 text-steel-600 dark:text-steel-300 transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button 
                  onClick={nextMonth}
                  className="p-1 rounded-md hover:bg-steel-100 dark:hover:bg-steel-700 text-steel-600 dark:text-steel-300 transition-colors"
                  >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>
          
          <div className="flex bg-steel-100 dark:bg-steel-900 rounded-md p-1 border border-steel-200 dark:border-steel-700 transition-colors">
            <button
              onClick={() => setViewMode('month')}
              className={cn(
                "px-3 py-1 text-sm font-medium rounded transition-colors",
                viewMode === 'month' 
                  ? "bg-white dark:bg-steel-700 text-steel-800 dark:text-steel-50 shadow-sm" 
                  : "text-steel-500 dark:text-steel-400 hover:text-steel-700 dark:hover:text-steel-300"
              )}
            >
              Month
            </button>
            <button
              onClick={() => setViewMode('agenda')}
              className={cn(
                "px-3 py-1 text-sm font-medium rounded transition-colors",
                viewMode === 'agenda' 
                  ? "bg-white dark:bg-steel-700 text-steel-800 dark:text-steel-50 shadow-sm" 
                  : "text-steel-500 dark:text-steel-400 hover:text-steel-700 dark:hover:text-steel-300"
              )}
            >
              Agenda
            </button>
          </div>
        </div>

        {/* View Content */}
        {viewMode === 'month' ? (
          <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-steel-800 transition-colors">
            {/* Days row */}
            <div className="grid grid-cols-7 border-b border-steel-200 dark:border-steel-700 bg-steel-50 dark:bg-steel-900 transition-colors shrink-0">
              {dayNames.map(d => (
                <div key={d} className="py-2 text-center text-xs font-semibold uppercase tracking-wider text-steel-500 dark:text-steel-400 transition-colors">
                  {d}
                </div>
              ))}
            </div>

            {/* Grid */}
            <div className="flex-1 grid grid-cols-7 auto-rows-fr bg-steel-200 dark:border-steel-700 gap-px transition-colors overflow-y-auto">
              {blanks.map(b => (
                <div key={`blank-${b}`} className="bg-white dark:bg-steel-800 min-h-[100px] transition-colors" />
              ))}
              
              {days.map(day => {
                const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                const { dayMeetings, dayTasks } = getMappedItems(dateStr)
                
                const isToday = new Date().toDateString() === new Date(year, month, day).toDateString()

                return (
                  <div 
                    key={day} 
                    onClick={() => handleDayClick(dateStr)}
                    onDragOver={handleDragOver}
                    onDrop={(e) => handleDrop(e, dateStr)}
                    className="bg-white dark:bg-steel-800 p-2 min-h-[100px] cursor-pointer hover:bg-steel-50 dark:hover:bg-steel-700/50 transition-colors flex flex-col relative group"
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span className={cn(
                        "text-sm font-medium w-6 h-6 flex items-center justify-center rounded-full transition-colors",
                        isToday ? "bg-steel-800 dark:bg-steel-50 text-white dark:text-steel-900" : "text-steel-600 dark:text-steel-300"
                      )}>
                        {day}
                      </span>
                    </div>
                    
                    <div className="flex flex-col gap-1 overflow-y-auto no-scrollbar pb-1">
                      {dayMeetings.map(meeting => (
                        <div 
                          key={meeting.id}
                          draggable={true}
                          onDragStart={(e) => handleDragStart(e, { id: meeting.id, type: 'meeting', data: meeting })}
                          className="bg-steel-800 text-white dark:bg-steel-200 dark:text-steel-900 text-[10px] px-1.5 py-0.5 rounded truncate w-full mb-px flex-shrink-0 cursor-grab active:cursor-grabbing font-medium transition-colors block"
                          title={renderPillText(meeting, true)}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {renderPillText(meeting, true)}
                        </div>
                      ))}
                      {dayTasks.map(task => (
                        <div 
                          key={task.id}
                          draggable={true}
                          onDragStart={(e) => handleDragStart(e, { id: task.id, type: 'task', data: task })}
                          className={cn(
                            "text-[10px] px-1.5 py-0.5 rounded truncate w-full mb-px flex-shrink-0 cursor-grab active:cursor-grabbing font-medium transition-colors block border",
                            task.completed 
                              ? "opacity-50 line-through border-steel-200 text-steel-400 dark:border-steel-700 dark:text-steel-500" 
                              : "border-steel-300 text-steel-700 dark:border-steel-600 dark:text-steel-300"
                          )}
                          title={renderPillText(task)}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {renderPillText(task)}
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          renderAgendaView()
        )}
      </div>

      {/* Slide-Out Day Drawer / Bottom Sheet */}
      <div 
        className={cn(
          "fixed bg-white dark:bg-steel-900 border-steel-200 dark:border-steel-700 shadow-2xl transition-transform duration-300 z-50 flex flex-col overflow-y-auto",
          "inset-x-0 bottom-[80px] h-[70vh] rounded-t-3xl border-t px-6 pt-3 pb-6",
          "md:inset-x-auto md:bottom-auto md:inset-y-0 md:right-0 md:h-[calc(100%-64px)] md:top-[64px] md:w-80 md:rounded-none md:border-l md:border-t-0 md:p-6",
          selectedDate ? "translate-y-0 md:translate-y-0 md:translate-x-0" : "translate-y-[150%] md:translate-y-0 md:translate-x-full"
        )}
      >
        {/* Mobile drag handle indicator */}
        <div className="w-12 h-1.5 bg-steel-300 dark:bg-steel-600 rounded-full mx-auto md:hidden mb-4 shrink-0" />

        <button 
          onClick={() => setSelectedDate(null)}
          className="absolute top-4 right-4 md:top-4 md:right-4 p-2 rounded-md hover:bg-steel-100 dark:hover:bg-steel-800 text-steel-500 dark:text-steel-400 transition-colors hidden md:block"
        >
          <X className="w-5 h-5" />
        </button>

        {selectedDate && (
          <div className="flex flex-col h-full mt-8 gap-8">
            <h3 className="text-xl font-semibold text-steel-800 dark:text-steel-100 transition-colors">
              {new Date(selectedDate.split('-')[0], parseInt(selectedDate.split('-')[1])-1, selectedDate.split('-')[2]).toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric' })}
            </h3>

            {/* NEW TASK ASSIGNMENT BLOCK */}
            <form onSubmit={handleAddTask} className="flex flex-col gap-3 bg-steel-50 dark:bg-steel-800/50 p-4 rounded-lg border border-steel-200 dark:border-steel-700">
              <h4 className="text-[10px] uppercase font-bold tracking-widest text-steel-400 dark:text-steel-500">Quick Add Task</h4>
              
              <input
                type="text"
                required
                value={newItemTitle}
                onChange={(e) => setNewItemTitle(e.target.value)}
                placeholder="Task title..."
                className="w-full bg-transparent border-0 border-b border-steel-300 dark:border-steel-600 focus:border-steel-800 dark:focus:border-steel-300 focus:ring-0 outline-none text-steel-800 dark:text-steel-50 py-1 text-sm transition-colors"
              />
              
              <div className="flex items-center justify-between mt-2">
                <span className="text-xs font-semibold text-steel-500 uppercase tracking-wider">
                  {newItemProject ? `Project: ${projects.find(p => p.id === newItemProject)?.title || newItemProject}` : "No Project"}
                </span>
                <FloatingActionMenu
                  className="relative bottom-auto right-auto"
                  direction="down"
                  icon={Folder}
                  options={[
                    { label: "General / No Project", onClick: () => setNewItemProject("") },
                    ...projects.map(p => ({
                      label: p.title,
                      onClick: () => setNewItemProject(p.id)
                    }))
                  ]}
                />
              </div>

              <ButtonWithIcon 
                type="submit" 
                disabled={!newItemTitle.trim()}
                title="Save Task"
                icon={Plus}
                className="mt-2 w-[calc(100%-8px)]"
              />
            </form>

            <div className="flex-1 flex flex-col gap-6">
              
              {/* Meetings Section */}
              <div className="flex flex-col">
                <h4 className="text-[10px] tracking-widest uppercase font-bold text-steel-400 dark:text-steel-500 mb-2">Meetings</h4>
                <div className="flex flex-col gap-2">
                  {getMappedItems(selectedDate).dayMeetings.length === 0 ? (
                    <div className="text-sm text-steel-400 dark:text-steel-500 italic">None today.</div>
                  ) : (
                    getMappedItems(selectedDate).dayMeetings.map(m => (
                      <div key={m.id} className="bg-steel-800 dark:bg-steel-200 text-white dark:text-steel-900 rounded px-3 py-2 text-sm flex flex-col">
                        <span className="font-semibold">{renderPillText(m, true)}</span>
                        <span className="text-xs opacity-75">{m.dateTime.split('T')[1]}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Tasks Section */}
              <div className="flex flex-col">
                <h4 className="text-[10px] tracking-widest uppercase font-bold text-steel-400 dark:text-steel-500 mb-2">Tasks Due</h4>
                <div className="flex flex-col gap-2">
                  {getMappedItems(selectedDate).dayTasks.length === 0 ? (
                    <div className="text-sm text-steel-400 dark:text-steel-500 italic">None today.</div>
                  ) : (
                    getMappedItems(selectedDate).dayTasks.map(t => (
                      <div key={t.id} className="flex items-start gap-2 text-sm text-steel-700 dark:text-steel-300 bg-steel-50 dark:bg-steel-800/50 p-2 rounded border border-transparent">
                        <input type="checkbox" checked={t.completed} readOnly className="mt-1 accent-steel-800 dark:accent-steel-200 shrink-0" />
                        <span className={cn(t.completed && "opacity-50 line-through")}>{renderPillText(t)}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

            </div>
          </div>
        )}
      </div>
      
      {/* Overlay to catch clicks outside drawer */}
      {selectedDate && (
        <div 
          className="fixed inset-0 bg-black/10 dark:bg-black/30 z-40 transition-opacity"
          onClick={() => setSelectedDate(null)}
        />
      )}

    </div>
  )
}
