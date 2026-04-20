import { useState, useEffect } from 'react'
import { db } from '../lib/firebase'
import { collection, query, onSnapshot, addDoc, serverTimestamp, orderBy } from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { cn } from '../lib/utils'

export default function MeetingsPage() {
  const { user } = useAuth()
  const userName = user?.displayName || user?.email?.split('@')[0] || 'Unknown'

  const [meetings, setMeetings] = useState([])
  const [projects, setProjects] = useState([])
  
  const [title, setTitle] = useState('')
  const [dateTime, setDateTime] = useState('')
  const [link, setLink] = useState('')
  const [selectedProjectId, setSelectedProjectId] = useState('')

  useEffect(() => {
    if (!user) return

    // Fetch Meetings
    const q = query(
      collection(db, 'meetings'),
      orderBy('dateTime', 'asc')
    )
    const unsubMeetings = onSnapshot(q, (snapshot) => {
      const meetingsData = []
      snapshot.forEach((doc) => {
        if (doc.data().workspaceId === user.uid || doc.data().userId === user.uid) {
          meetingsData.push({ id: doc.id, ...doc.data() })
        }
      })
      setMeetings(meetingsData)
    })

    // Fetch Projects for Dropdown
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

  const handleSchedule = async (e) => {
    e.preventDefault()
    if (!title.trim() || !dateTime || !link.trim()) return

    const selectedProjectInfo = projects.find(p => p.id === selectedProjectId)
    const pName = selectedProjectInfo ? selectedProjectInfo.title : 'General / No Project'

    try {
      await addDoc(collection(db, 'meetings'), {
        title: title.trim(),
        dateTime,
        link: link.trim(),
        userId: user.uid,
        workspaceId: user.uid, // legacy mapping compat
        projectId: selectedProjectId || null,
        projectName: pName,
        createdAt: serverTimestamp()
      })
      
      await logActivity('scheduled a meeting for', pName)

      setTitle('')
      setDateTime('')
      setLink('')
      setSelectedProjectId('')
    } catch (error) {
      console.error("Error scheduling meeting: ", error)
    }
  }

  const getPlatformLabel = (url) => {
    const lowerUrl = url.toLowerCase()
    if (lowerUrl.includes('zoom.us')) return 'Zoom'
    if (lowerUrl.includes('meet.google')) return 'Meet'
    if (lowerUrl.includes('teams.microsoft')) return 'Teams'
    return null
  }

  return (
    <div className="w-full h-full bg-steel-50 dark:bg-steel-900 flex flex-col items-center pt-8 transition-colors overflow-y-auto">
      <div className="w-full max-w-5xl px-4 flex flex-col gap-8 pb-12">
        
        {/* Add Meeting UI */}
        <div className="bg-white dark:bg-steel-800 rounded-lg p-6 border border-steel-200 dark:border-steel-700 shadow-sm transition-colors">
          <h2 className="text-lg font-semibold text-steel-800 dark:text-steel-100 mb-6 transition-colors">Schedule Meeting</h2>
          <form onSubmit={handleSchedule} className="flex flex-col gap-4">
            
            <div className="flex flex-col md:flex-row gap-4 items-start">
              <div className="flex-1 w-full flex flex-col">
                <label className="text-xs font-medium text-steel-500 dark:text-steel-400 mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Product Sync"
                  className="w-full bg-transparent border-0 border-b border-steel-300 dark:border-steel-600 focus:border-steel-800 dark:focus:border-steel-300 focus:ring-0 outline-none text-steel-800 dark:text-steel-50 placeholder:text-steel-400 py-2 text-sm transition-colors"
                  autoComplete="off"
                />
              </div>

              <div className="flex-1 w-full flex flex-col">
                <label className="text-xs font-medium text-steel-500 dark:text-steel-400 mb-1">Assign to Project</label>
                <select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="w-full bg-transparent border-0 border-b border-steel-300 dark:border-steel-600 focus:border-steel-800 dark:focus:border-steel-300 focus:ring-0 outline-none text-steel-800 dark:text-steel-50 py-2 text-sm transition-colors cursor-pointer"
                >
                  <option value="">General / No Project</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col md:flex-row gap-4 items-end">
              <div className="w-full md:w-64 flex flex-col">
                <label className="text-xs font-medium text-steel-500 dark:text-steel-400 mb-1">Date & Time</label>
                <input
                  type="datetime-local"
                  required
                  value={dateTime}
                  onChange={(e) => setDateTime(e.target.value)}
                  className="w-full bg-transparent border-0 border-b border-steel-300 dark:border-steel-600 focus:border-steel-800 dark:focus:border-steel-300 focus:ring-0 outline-none text-steel-800 dark:text-steel-50 py-2 text-sm transition-colors"
                />
              </div>

              <div className="flex-1 w-full flex flex-col">
                <label className="text-xs font-medium text-steel-500 dark:text-steel-400 mb-1">Meeting Link</label>
                <input
                  type="url"
                  required
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://zoom.us/j/..."
                  className="w-full bg-transparent border-0 border-b border-steel-300 dark:border-steel-600 focus:border-steel-800 dark:focus:border-steel-300 focus:ring-0 outline-none text-steel-800 dark:text-steel-50 placeholder:text-steel-400 py-2 text-sm transition-colors"
                  autoComplete="off"
                />
              </div>

              <button
                type="submit"
                disabled={!title.trim() || !dateTime || !link.trim()}
                className="bg-steel-800 dark:bg-steel-200 text-white dark:text-steel-900 px-6 py-2.5 rounded-md text-sm font-medium hover:bg-steel-700 dark:hover:bg-steel-300 disabled:opacity-50 transition-colors shrink-0 w-full md:w-auto"
              >
                Schedule
              </button>
            </div>

          </form>
        </div>

        {/* Meetings List UI */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {meetings.length === 0 ? (
            <div className="col-span-full py-12 text-center text-steel-500 dark:text-steel-400 transition-colors">
              No upcoming meetings.
            </div>
          ) : (
            meetings.map((meeting) => {
              const platform = getPlatformLabel(meeting.link)
              const formattedDate = new Date(meeting.dateTime).toLocaleString([], {
                weekday: 'short', month: 'short', day: 'numeric',
                hour: '2-digit', minute: '2-digit'
              })

              return (
                <div 
                  key={meeting.id} 
                  className="bg-white dark:bg-steel-800 border border-steel-200 dark:border-steel-700 rounded-md p-5 flex flex-col transition-colors shadow-sm relative group hover:-translate-y-1 hover:shadow-md duration-200"
                >
                  <div className="flex items-start justify-between mb-2 gap-2">
                    <h3 className="text-steel-800 dark:text-steel-100 text-lg font-bold transition-colors line-clamp-1 flex-1" title={meeting.title}>
                      {meeting.title}
                    </h3>
                    {meeting.projectName && meeting.projectName !== 'General / No Project' && (
                      <span className="text-[10px] uppercase tracking-wider text-steel-500 dark:text-steel-400 border border-steel-200 dark:border-steel-600 px-2 py-0.5 rounded font-bold shrink-0">
                        {meeting.projectName}
                      </span>
                    )}
                  </div>
                  
                  <div className="flex items-center gap-2 mb-4">
                    <p className="text-steel-500 dark:text-steel-400 text-sm font-medium transition-colors">
                      {formattedDate}
                    </p>
                    {platform && (
                      <>
                        <span className="w-1 h-1 rounded-full bg-steel-300 dark:bg-steel-600"></span>
                        <span className="text-[10px] uppercase tracking-wider font-bold text-steel-400 transition-colors">
                          {platform}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="mt-auto pt-4 border-t border-steel-100 dark:border-steel-700/50">
                    <a
                      href={meeting.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-steel-100 dark:bg-steel-700 text-steel-800 dark:text-steel-100 hover:bg-steel-200 dark:hover:bg-steel-600 px-4 py-2 rounded text-sm text-center block w-full transition-colors font-medium border border-steel-200 dark:border-steel-600"
                    >
                      Join Meeting
                    </a>
                  </div>
                </div>
              )
            })
          )}
        </div>
        
      </div>
    </div>
  )
}
