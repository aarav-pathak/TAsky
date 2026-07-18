import { useState, useEffect } from 'react'
import { db } from '../lib/firebase'
import { collection, query, onSnapshot, addDoc, serverTimestamp, orderBy, deleteDoc, doc } from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { LiquidButton } from '../components/ui/liquid-glass-button'
import { Video, Link as LinkIcon, Calendar, Trash2, ExternalLink, ShieldCheck } from 'lucide-react'
import DateTimePicker from '../components/ui/datetime-picker'
import ConfirmModal from '../components/ui/ConfirmModal'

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

  const logActivity = async (action, target, projectId = null) => {
    try {
      await addDoc(collection(db, 'activity_logs'), {
        userName,
        action,
        target,
        projectId,
        timestamp: serverTimestamp()
      })
    } catch (err) {
      console.error("Activity logging failed:", err)
    }
  }

  const handleDelete = async (id) => {
    setConfirmAction({
      title: "Delete Meeting",
      message: "Are you sure you want to delete this meeting?",
      destructive: true,
      onConfirm: async () => {
        const meeting = meetings.find(m => m.id === id)
        const pId = meeting?.projectId || null
        try {
          await deleteDoc(doc(db, 'meetings', id))
          await logActivity('deleted a meeting', meeting ? meeting.title : 'Meeting', pId)
        } catch (err) {
          console.error(err)
        }
      }
    })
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
        userName,
        workspaceId: user.uid, // legacy mapping compat
        projectId: selectedProjectId || null,
        projectName: pName,
        createdAt: serverTimestamp()
      })
      
      await logActivity('scheduled a meeting for', pName, selectedProjectId || null)

      setTitle('')
      setDateTime('')
      setLink('')
      setSelectedProjectId('')
    } catch (error) {
      console.error("Error scheduling meeting: ", error)
    }
  }

  const getPlatformLabel = (url) => {
    if (!url) return null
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
          <div className="flex items-center gap-2 mb-6">
            <div className="p-2 bg-emerald-500/10 rounded-lg dark:bg-emerald-500/20">
              <Video className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <h2 className="text-xl font-bold text-steel-800 dark:text-steel-100 transition-colors">Schedule Meeting</h2>
          </div>

          <form onSubmit={handleSchedule} className="flex flex-col gap-6">
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="flex flex-col">
                <label className="text-xs font-bold text-steel-400 dark:text-steel-500 uppercase tracking-widest mb-1.5 ml-1">Title</label>
                <div className="relative group">
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="E.g., Weekly Sync"
                    className="w-full bg-steel-50 dark:bg-steel-900 border border-steel-200 dark:border-steel-700 rounded-xl px-4 py-3 text-sm text-steel-800 dark:text-steel-50 placeholder:text-steel-400 focus:ring-2 focus:ring-steel-200 dark:focus:ring-steel-700 focus:border-steel-400 outline-none transition-all"
                    autoComplete="off"
                  />
                </div>
              </div>

              <div className="flex flex-col">
                <label className="text-xs font-bold text-steel-400 dark:text-steel-500 uppercase tracking-widest mb-1.5 ml-1">Assign to Project</label>
                <select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="w-full bg-steel-50 dark:bg-steel-900 border border-steel-200 dark:border-steel-700 rounded-xl px-4 py-3 text-sm text-steel-800 dark:text-steel-50 focus:ring-2 focus:ring-steel-200 dark:focus:ring-steel-700 focus:border-steel-400 outline-none transition-all cursor-pointer appearance-none"
                >
                  <option value="">General / No Project</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="flex flex-col">
                <label className="text-xs font-bold text-steel-400 dark:text-steel-500 uppercase tracking-widest mb-1.5 ml-1">Date & Time</label>
                <DateTimePicker 
                  value={dateTime}
                  onChange={setDateTime}
                />
              </div>

              <div className="flex flex-col">
                <label className="text-xs font-bold text-steel-400 dark:text-steel-500 uppercase tracking-widest mb-1.5 ml-1">Meeting Link</label>
                <div className="flex flex-col gap-2">
                  <div className="relative">
                    <LinkIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-steel-400 pointer-events-none" />
                    <input
                      type="url"
                      required
                      value={link}
                      onChange={(e) => setLink(e.target.value)}
                      placeholder="https://zoom.us/j/... or https://meet.google.com/..."
                      className="w-full bg-steel-50 dark:bg-steel-900 border border-steel-200 dark:border-steel-700 rounded-xl pl-11 pr-4 py-3 text-sm text-steel-800 dark:text-steel-50 placeholder:text-steel-400 focus:ring-2 focus:ring-steel-200 dark:focus:ring-steel-700 focus:border-steel-400 outline-none transition-all"
                      autoComplete="off"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setLink('https://meet.google.com/new')}
                      className="text-[10px] items-center gap-1 font-bold bg-white dark:bg-steel-700 text-steel-600 dark:text-steel-200 px-2.5 py-1.5 rounded-lg border border-steel-200 dark:border-steel-600 hover:bg-steel-50 dark:hover:bg-steel-600 transition-colors shadow-sm"
                    >
                      + Google Meet
                    </button>
                    <button
                      type="button"
                      onClick={() => setLink('https://zoom.us/start/videoconf')}
                      className="text-[10px] items-center gap-1 font-bold bg-white dark:bg-steel-700 text-steel-600 dark:text-steel-200 px-2.5 py-1.5 rounded-lg border border-steel-200 dark:border-steel-600 hover:bg-steel-50 dark:hover:bg-steel-600 transition-colors shadow-sm"
                    >
                      + Zoom
                    </button>
                    <button
                      type="button"
                      onClick={() => setLink('https://teams.microsoft.com/l/meeting/new')}
                      className="text-[10px] items-center gap-1 font-bold bg-white dark:bg-steel-700 text-steel-600 dark:text-steel-200 px-2.5 py-1.5 rounded-lg border border-steel-200 dark:border-steel-600 hover:bg-steel-50 dark:hover:bg-steel-600 transition-colors shadow-sm"
                    >
                      + Teams
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end pt-4 border-t border-steel-100 dark:border-steel-700">
              <LiquidButton
                type="submit"
                disabled={!title.trim() || !dateTime || !link.trim()}
                className="w-full md:w-auto px-12"
              >
                Schedule Meeting
              </LiquidButton>
            </div>

          </form>
        </div>

        {/* Meetings List UI */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {meetings.length === 0 ? (
            <div className="col-span-full py-12 text-center text-steel-500 dark:text-steel-400 transition-colors flex flex-col items-center gap-4">
              <div className="p-4 bg-steel-100 dark:bg-steel-800 rounded-full">
                <Calendar className="w-12 h-12 opacity-20" />
              </div>
              <p className="font-medium">No upcoming meetings scheduled.</p>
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
                  className="bg-white dark:bg-steel-800 border border-steel-200 dark:border-steel-700 rounded-2xl p-6 flex flex-col transition-all shadow-sm relative group hover:shadow-xl hover:-translate-y-1.5 duration-300 overflow-hidden"
                >
                  {/* Status Indicator Bar */}
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500"></div>

                  <div className="flex items-start justify-between mb-4 gap-2">
                    <div className="flex flex-col gap-1">
                      <h3 className="text-steel-800 dark:text-steel-100 text-lg font-bold transition-colors line-clamp-1 leading-tight" title={meeting.title}>
                        {meeting.title}
                      </h3>
                      {meeting.projectName && meeting.projectName !== 'General / No Project' && (
                        <div className="flex items-center gap-1.5">
                          <div className="w-1.5 h-1.5 rounded-full bg-steel-400"></div>
                          <span className="text-[10px] font-bold uppercase tracking-widest text-steel-500 dark:text-steel-400">
                            {meeting.projectName}
                          </span>
                        </div>
                      )}
                    </div>
                    {user.uid === meeting.userId && (
                      <button 
                         onClick={() => handleDelete(meeting.id)}
                         className="p-2 text-rose-500/30 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-lg transition-all"
                         title="Delete Meeting"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  
                  <div className="flex items-center gap-3 mb-6 bg-steel-50 dark:bg-steel-900/50 p-3 rounded-xl border border-steel-100 dark:border-steel-700/30">
                    <div className="w-10 h-10 rounded-lg bg-white dark:bg-steel-800 flex items-center justify-center shadow-sm border border-steel-100 dark:border-steel-700 transition-colors">
                       <Calendar className="w-5 h-5 text-steel-400" />
                    </div>
                    <div className="flex flex-col">
                       <p className="text-steel-800 dark:text-steel-100 text-sm font-bold tracking-tight">
                         {formattedDate}
                       </p>
                       <p className="text-[10px] uppercase font-bold text-steel-400 tracking-wider">
                         Scheduled By {meeting.userName || 'Unknown'}
                       </p>
                    </div>
                  </div>

                  <div className="mt-auto space-y-3">
                    <LiquidButton 
                      onClick={() => window.open(meeting.link, '_blank')}
                      className="w-full py-6 rounded-xl relative overflow-hidden group/btn"
                    >
                      <Video className="w-4 h-4" />
                      <span>Join via {platform || 'Link'}</span>
                      <ExternalLink className="w-3 h-3 opacity-50 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5 transition-transform" />
                    </LiquidButton>
                    {platform && (
                      <div className="flex items-center justify-center gap-1.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">
                        <ShieldCheck className="w-3 h-3" />
                         <span>Secure {platform} Auth</span>
                      </div>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
        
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
