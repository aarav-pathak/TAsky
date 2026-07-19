import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { db } from '../lib/firebase'
import { collection, query, onSnapshot, addDoc, doc, updateDoc, deleteDoc, serverTimestamp, orderBy, limit } from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { Check, Trash2, ArrowLeft, Plus, Settings } from 'lucide-react'
import { cn } from '../lib/utils'
import { ButtonWithIcon } from '../components/ui/button-with-icon'
import FloatingActionMenu from '../components/ui/floating-action-menu'
import ConfirmModal from '../components/ui/ConfirmModal'
import { createPortal } from 'react-dom'
import { LiquidButton } from '../components/ui/liquid-glass-button'

const sendInviteEmail = async (email, joinLink, projectName, inviterName) => {
  const serviceId = import.meta.env.VITE_EMAILJS_SERVICE_ID
  const templateId = import.meta.env.VITE_EMAILJS_TEMPLATE_ID
  const publicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY

  if (!serviceId || !templateId || !publicKey) {
    console.warn("EmailJS is not configured. Configure VITE_EMAILJS_SERVICE_ID, VITE_EMAILJS_TEMPLATE_ID, and VITE_EMAILJS_PUBLIC_KEY in .env to send automatic emails.")
    return false
  }

  try {
    const response = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: serviceId,
        template_id: templateId,
        user_id: publicKey,
        template_params: {
          to_email: email,
          project_name: projectName,
          inviter_name: inviterName,
          join_link: joinLink,
        }
      })
    })
    return response.ok
  } catch (err) {
    console.error("Failed to send email via EmailJS:", err)
    return false
  }
}

export default function DashboardPage() {
  const { user } = useAuth()
  const userName = user?.displayName || user?.email?.split('@')[0] || 'Unknown'
  
  const [projects, setProjects] = useState([])
  const [tasks, setTasks] = useState([])
  const [activities, setActivities] = useState([])
  const [standups, setStandups] = useState([])
  
  const [selectedProjectId, setSelectedProjectId] = useState(null)
  
  const [newProjectTitle, setNewProjectTitle] = useState('')
  const [newTaskTitle, setNewTaskTitle] = useState('')

  // Auto-cleanup existing duplicate members
  useEffect(() => {
    if (!projects.length || !user) return
    projects.forEach(async (project) => {
      if (project.leaderId !== user.uid) return // Only leader should run cleanup to avoid conflicts
      if (!project.members || project.members.length === 0) return
      
      const seenEmails = new Set()
      const uniqueMembers = []
      let hasDuplicates = false

      for (const member of project.members) {
        const emailLower = member.email?.toLowerCase()
        if (emailLower && seenEmails.has(emailLower)) {
          hasDuplicates = true
        } else {
          if (emailLower) seenEmails.add(emailLower)
          uniqueMembers.push(member)
        }
      }

      if (hasDuplicates) {
        try {
          await updateDoc(doc(db, 'projects', project.id), { members: uniqueMembers })
          console.log(`Cleaned up duplicate members for project ${project.id}`)
        } catch (err) {
          console.error("Cleanup error:", err)
        }
      }
    })
  }, [projects, user])
  const [newMemberEmail, setNewMemberEmail] = useState('')
  const [newStandupText, setNewStandupText] = useState('')
  const [isActivityExpanded, setIsActivityExpanded] = useState(false)
  const [isRenaming, setIsRenaming] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [toast, setToast] = useState(null)
  const [confirmAction, setConfirmAction] = useState(null)

  const showToast = (message, type = 'info') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3000)
  }

  // 1. Fetch Global Data (Projects, Tasks, Activities)
  useEffect(() => {
    if (!user) return

    const unsubProjects = onSnapshot(query(collection(db, 'projects')), (snapshot) => {
      const projData = []
      snapshot.forEach(d => {
        const data = d.data()
        const isLeader = data.leaderId === user.uid
        const isMember = data.members?.some(m => m.uid === user.uid || m.email === user.email)
        if (isLeader || isMember) {
          projData.push({ id: d.id, ...data })
        }
      })
      
      projData.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0
        return timeB - timeA
      })
      setProjects(projData)
    })

    const unsubTasks = onSnapshot(query(collection(db, 'tasks')), (snapshot) => {
      const tasksData = []
      snapshot.forEach(d => tasksData.push({ id: d.id, ...d.data() }))
      setTasks(tasksData)
    })

    const unsubActivities = onSnapshot(query(collection(db, 'activity_logs'), orderBy('timestamp', 'desc'), limit(10)), (snapshot) => {
      const acts = []
      snapshot.forEach(d => acts.push({ id: d.id, ...d.data() }))
      setActivities(acts)
    })

    return () => {
      unsubProjects()
      unsubTasks()
      unsubActivities()
    }
  }, [user])

  // 2. Fetch Drill-Down Data (Standups for Selected Project)
  useEffect(() => {
    if (!user || !selectedProjectId) {
      setStandups([])
      return
    }

    const unsubStandups = onSnapshot(query(collection(db, 'standups')), (snapshot) => {
      const stands = []
      snapshot.forEach(d => {
        if (d.data().projectId === selectedProjectId) {
          stands.push({ id: d.id, ...d.data() })
        }
      })
      
      // We want only the latest standup per user for display. We sort desc first.
      stands.sort((a, b) => {
        const timeA = a.timestamp?.toMillis ? a.timestamp.toMillis() : 0
        const timeB = b.timestamp?.toMillis ? b.timestamp.toMillis() : 0
        return timeB - timeA
      })
      
      setStandups(stands)
    })

    return () => unsubStandups()
  }, [user, selectedProjectId])

  // --- Utilities ---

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

  const getProjectProgress = (projectId) => {
    const projectTasks = tasks.filter(t => t.projectId === projectId)
    if (projectTasks.length === 0) return 0
    const completedTasks = projectTasks.filter(t => t.completed).length
    return Math.round((completedTasks / projectTasks.length) * 100)
  }

  const formatActivityTime = (timestamp) => {
    if (!timestamp?.toDate) return '00:00:00'
    return timestamp.toDate().toLocaleTimeString([], { hour12: false })
  }

  // --- Actions ---

  const handleCreateProject = async (e) => {
    e.preventDefault()
    if (!newProjectTitle.trim()) return
    const title = newProjectTitle.trim()

    if (projects.some(p => p.title.toLowerCase() === title.toLowerCase())) {
      showToast("A project with this name already exists.", "error")
      return
    }

    try {
      const docRef = await addDoc(collection(db, 'projects'), {
        title: title,
        leaderId: user.uid,
        members: [{ uid: user.uid, email: user.email, designation: 'Project Lead' }],
        healthStatus: 'on_track',
        createdAt: serverTimestamp()
      })
      await logActivity('created project', title, docRef.id)
      setNewProjectTitle('')
      showToast("Project created successfully!")
    } catch (err) {
      console.error(err)
      showToast("Failed to create project: " + err.message, "error")
    }
  }

  const handleAddTask = async (e) => {
    e.preventDefault()
    if (!newTaskTitle.trim() || !selectedProjectId) return
    const project = projects.find(p => p.id === selectedProjectId)
    if (!project) return

    try {
      await addDoc(collection(db, 'tasks'), {
        title: newTaskTitle.trim(),
        completed: false,
        userId: user.uid,
        projectId: selectedProjectId,
        createdAt: serverTimestamp()
      })
      await logActivity('created a task', project.title, selectedProjectId)
      setNewTaskTitle('')
      showToast("Task created!")
    } catch (err) {
      console.error(err)
      showToast("Failed to create task: " + err.message, "error")
    }
  }

  const handleAddMember = async (e) => {
    e.preventDefault()
    if (!newMemberEmail.trim() || !selectedProjectId) return
    
    const project = projects.find(p => p.id === selectedProjectId)
    if (!project) return

    const emails = newMemberEmail.split(',').map(em => em.trim().toLowerCase()).filter(em => em)
    if (emails.length === 0) return

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    const invalidEmails = emails.filter(e => !emailRegex.test(e))
    if (invalidEmails.length > 0) {
      showToast(`Invalid emails: ${invalidEmails.join(', ')}`, 'error')
      return
    }

    const existingEmails = new Set((project.members || []).map(m => m.email.toLowerCase()))
    const newUniqueEmails = Array.from(new Set(emails)).filter(e => !existingEmails.has(e))

    if (newUniqueEmails.length === 0) {
      showToast("All entered emails are already in the project.", "error")
      return
    }

    const newMembers = newUniqueEmails.map(email => ({ uid: `pending_${email}`, email: email, designation: 'Member' }))
    
    try {
      await updateDoc(doc(db, 'projects', selectedProjectId), {
        members: [...(project.members || []), ...newMembers]
      })
      await logActivity('invited', newUniqueEmails.join(', '), selectedProjectId)
      
      const isConfigured = import.meta.env.VITE_EMAILJS_SERVICE_ID && 
                           import.meta.env.VITE_EMAILJS_TEMPLATE_ID && 
                           import.meta.env.VITE_EMAILJS_PUBLIC_KEY
      
      // Ensure we have a join code
      let currentJoinCode = project.joinCode
      if (!currentJoinCode) {
        currentJoinCode = Math.random().toString(36).substring(2, 8).toUpperCase()
        await updateDoc(doc(db, 'projects', selectedProjectId), { joinCode: currentJoinCode })
      }
      
      const joinLink = `${window.location.origin}/join/${currentJoinCode}`

      if (isConfigured) {
        let sentCount = 0
        for (const email of newUniqueEmails) {
          const success = await sendInviteEmail(email, joinLink, project.title, userName)
          if (success) sentCount++
        }
        showToast(`Invited ${newUniqueEmails.length} member(s). Sent ${sentCount} emails via EmailJS!`)
      } else {
        showToast(`Invited ${newUniqueEmails.length} member(s). (Configure EmailJS in .env to send automatic emails!)`, 'info')
      }
      
      setNewMemberEmail('')
    } catch (err) {
      console.error(err)
      showToast("Failed to invite: " + err.message, "error")
    }
  }

  const handleDeleteProject = async (projectId, projectTitle) => {
    setConfirmAction({
      title: "Delete Project",
      message: `Are you sure you want to delete project "${projectTitle}"? This cannot be undone.`,
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'projects', projectId))
          await logActivity('deleted project', projectTitle, projectId)
          setSelectedProjectId(null)
          showToast("Project deleted.")
        } catch (err) {
          console.error(err)
          showToast("Failed to delete project: " + err.message, "error")
        }
      }
    })
  }

  const handleCopyJoinLink = async (projectId) => {
    const project = projects.find(p => p.id === projectId)
    if (!project) return

    let joinCode = project.joinCode
    if (!joinCode) {
      joinCode = Math.random().toString(36).substring(2, 8).toUpperCase()
      try {
        await updateDoc(doc(db, 'projects', projectId), { joinCode })
      } catch (err) {
        console.error(err)
        showToast("Failed to generate join link.", "error")
        return
      }
    }

    const joinLink = `${window.location.origin}/join/${joinCode}`
    try {
      await navigator.clipboard.writeText(joinLink)
      showToast("Join link copied to clipboard!")
    } catch (err) {
      console.error("Clipboard error", err)
      showToast("Couldn't copy link. Check console.", "error")
    }
  }

  const handleUpdateDesignation = async (memberIndex, newDesignation) => {
    const project = projects.find(p => p.id === selectedProjectId)
    if (!project) return
    
    const updatedMembers = [...project.members]
    updatedMembers[memberIndex].designation = newDesignation
    
    try {
      await updateDoc(doc(db, 'projects', selectedProjectId), {
        members: updatedMembers
      })
    } catch (err) {
      console.error(err)
    }
  }

  const handlePostStandup = async (e) => {
    if (e.key === 'Enter' && newStandupText.trim()) {
      e.preventDefault()
      const project = projects.find(p => p.id === selectedProjectId)
      if (!project) return

      try {
        await addDoc(collection(db, 'standups'), {
          projectId: selectedProjectId,
          uid: user.uid,
          userName: userName,
          text: newStandupText.trim().substring(0, 100),
          timestamp: serverTimestamp()
        })
        await logActivity('posted a standup in', project.title, selectedProjectId)
        setNewStandupText('')
        showToast("Standup posted!")
      } catch (err) {
        console.error(err)
        showToast("Failed to post standup.", "error")
      }
    }
  }

  const handleHealthChange = async (newHealth) => {
    const project = projects.find(p => p.id === selectedProjectId)
    if (!project) return
    try {
      await updateDoc(doc(db, 'projects', selectedProjectId), {
        healthStatus: newHealth
      })
      await logActivity(`updated health to '${newHealth}'`, project.title, selectedProjectId)
    } catch (err) {
      console.error(err)
    }
  }

  const toggleTask = async (taskId, currentStatus) => {
    try {
      await updateDoc(doc(db, 'tasks', taskId), { completed: !currentStatus })
    } catch (err) {
      console.error(err)
    }
  }

  const deleteTask = async (taskId) => {
    try {
      await deleteDoc(doc(db, 'tasks', taskId))
    } catch (err) {
      console.error(err)
    }
  }

  const handleRemoveMember = async (memberIndex) => {
    const project = projects.find(p => p.id === selectedProjectId)
    if (!project) return
    
    setConfirmAction({
      title: "Remove Member",
      message: "Are you sure you want to remove this member?",
      destructive: true,
      onConfirm: async () => {
        const updatedMembers = project.members.filter((_, idx) => idx !== memberIndex)
        try {
          await updateDoc(doc(db, 'projects', selectedProjectId), {
            members: updatedMembers
          })
          showToast("Member removed.")
        } catch (err) {
          console.error(err)
          showToast("Failed to remove member.", "error")
        }
      }
    })
  }

  const handleRenameSubmit = async () => {
    const project = projects.find(p => p.id === selectedProjectId)
    if (editTitle.trim() && editTitle !== project.title) {
      if (projects.some(p => p.id !== selectedProjectId && p.title.toLowerCase() === editTitle.trim().toLowerCase())) {
        showToast("A project with this name already exists.", "error")
        return
      }
      try {
        await updateDoc(doc(db, 'projects', selectedProjectId), { title: editTitle.trim() })
        showToast("Project renamed!")
      } catch (err) { 
        console.error(err) 
        showToast("Failed to rename project.", "error")
      }
    }
    setIsRenaming(false)
  }

  const renderHealthIndicator = (healthStatus) => {
    switch (healthStatus) {
      case 'on_track':
        return (
          <span className="flex items-center gap-1.5 text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-widest shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> ON TRACK
          </span>
        )
      case 'review':
        return (
          <span className="flex items-center gap-1.5 text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-widest shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span> REVIEW
          </span>
        )
      case 'blocked':
        return (
          <span className="flex items-center gap-1.5 text-rose-500 bg-rose-500/10 px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-widest shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span> BLOCKED
          </span>
        )
      default:
        return (
          <span className="flex items-center gap-1.5 text-steel-500 bg-steel-500/10 px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-widest shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-steel-500"></span> UNKNOWN
          </span>
        )
    }
  }

  // --- Render ---

  const activeProject = projects.find(p => p.id === selectedProjectId)

  useEffect(() => {
    if (!activeProject || !user) return
    const myMemberIndex = activeProject.members?.findIndex(
      m => m.email?.toLowerCase() === user.email?.toLowerCase() && m.uid.startsWith('pending_')
    )
    if (myMemberIndex !== undefined && myMemberIndex !== -1) {
      const updatedMembers = [...activeProject.members]
      updatedMembers[myMemberIndex] = {
        ...updatedMembers[myMemberIndex],
        uid: user.uid
      }
      updateDoc(doc(db, 'projects', activeProject.id), {
        members: updatedMembers
      }).catch(err => console.error("Auto-join error:", err))
    }
  }, [activeProject, user])

  if (activeProject) {
    const projectTasks = tasks.filter(t => t.projectId === activeProject.id)
    const isLeader = user.uid === activeProject.leaderId
    const progress = getProjectProgress(activeProject.id)

    // Deduplicate standups to get only the latest per user
    const latestStandupsMap = new Map()
    standups.forEach(s => {
      if (!latestStandupsMap.has(s.uid)) {
        latestStandupsMap.set(s.uid, s) // Since sorted desc, first encountered is latest
      }
    })
    const uniqueStandups = Array.from(latestStandupsMap.values())

    return (
      <>
        <div className="w-full h-full bg-steel-50 dark:bg-steel-900 flex flex-col items-center pt-8 px-4 transition-colors overflow-y-auto">
        <div className="w-full max-w-5xl flex flex-col gap-6">
          
          <button 
            onClick={() => setSelectedProjectId(null)}
            className="flex items-center gap-2 text-steel-500 hover:text-steel-800 dark:text-steel-400 dark:hover:text-steel-100 transition-colors self-start text-sm font-medium p-1 -ml-1 rounded"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Projects
          </button>

          {/* Header */}
          <div className="bg-white dark:bg-steel-800 p-6 rounded-lg border border-steel-200 dark:border-steel-700 shadow-sm transition-colors flex flex-col gap-4">
            <div className="flex items-center justify-between">
              {isRenaming ? (
                <input 
                  autoFocus
                  value={editTitle}
                  onChange={e => setEditTitle(e.target.value)}
                  onBlur={handleRenameSubmit}
                  onKeyDown={e => e.key === 'Enter' && handleRenameSubmit()}
                  className="text-2xl font-bold text-steel-800 dark:text-steel-50 bg-transparent border-b border-steel-300 dark:border-steel-600 outline-none focus:border-steel-500 w-full max-w-md"
                />
              ) : (
                <h1 
                  onClick={() => { if(isLeader) { setEditTitle(activeProject.title); setIsRenaming(true); } }}
                  className={cn(
                    "text-2xl font-bold text-steel-800 dark:text-steel-50 tracking-tight transition-colors",
                    isLeader && "cursor-pointer hover:underline decoration-steel-300 underline-offset-4"
                  )}
                  title={isLeader ? "Click to rename" : ""}
                >
                  {activeProject.title}
                </h1>
              )}
              {isLeader ? (
                <div className="flex items-center gap-3">
                  {renderHealthIndicator(activeProject.healthStatus || 'on_track')}
                  <FloatingActionMenu
                    className="relative bottom-auto right-auto"
                    direction="down"
                    icon={Settings}
                    options={[
                      { label: "🔗 Copy Join Link", onClick: () => handleCopyJoinLink(activeProject.id) },
                      { label: "🟢 On Track", onClick: () => handleHealthChange("on_track") },
                      { label: "🟡 Review", onClick: () => handleHealthChange("review") },
                      { label: "🔴 Blocked", onClick: () => handleHealthChange("blocked") },
                      { label: "🗑️ Delete Project", onClick: () => handleDeleteProject(activeProject.id, activeProject.title) },
                    ]}
                  />
                </div>
              ) : (
                renderHealthIndicator(activeProject.healthStatus || 'on_track')
              )}
            </div>
            
            <div className="flex items-center gap-4">
              <div className="flex-1 h-2 bg-steel-200 dark:bg-steel-700 rounded-full overflow-hidden transition-colors">
                <div 
                  className="h-full bg-steel-800 dark:bg-steel-200 transition-all duration-500 ease-in-out" 
                  style={{ width: `${progress}%` }}
                />
              </div>
              <span className="text-xs font-semibold text-steel-500 dark:text-steel-400 min-w-[3ch] text-right">
                {progress}%
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* Left Column: Tasks */}
            <div className="md:col-span-2 flex flex-col gap-4">
              <div className="flex flex-col mb-2">
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddTask(e)}
                  placeholder="New sub-task (Press enter)..."
                  className="bg-transparent border-0 border-b border-steel-200 dark:border-steel-700 focus:border-steel-400 focus:ring-0 outline-none text-steel-800 dark:text-steel-50 placeholder:text-steel-400 py-3 text-base transition-colors w-full"
                />
              </div>

              <div className="flex flex-col gap-3 pb-8">
                {projectTasks.length === 0 ? (
                  <div className="text-steel-400 text-sm">No tasks for this project yet.</div>
                ) : (
                  projectTasks.map(task => (
                    <div 
                      key={task.id} 
                      className="bg-white dark:bg-steel-800 border border-steel-200 dark:border-steel-700 p-4 rounded-md flex items-center gap-3 transition-colors group"
                    >
                      <button
                        onClick={() => toggleTask(task.id, task.completed)}
                        className={cn(
                          "flex-shrink-0 w-4 h-4 rounded border border-steel-300 dark:border-steel-600 flex items-center justify-center transition-colors focus:outline-none",
                          task.completed ? "bg-steel-800 dark:bg-steel-200 border-steel-800 dark:border-steel-200 text-white dark:text-steel-900" : "text-transparent"
                        )}
                      >
                        <Check className="w-3 h-3" />
                      </button>
                      
                      <span className={cn(
                        "flex-1 text-sm font-medium transition-all",
                        task.completed ? "text-steel-400 dark:text-steel-500 line-through" : "text-steel-800 dark:text-steel-100"
                      )}>
                        {task.title}
                      </span>

                      <button
                        onClick={() => deleteTask(task.id)}
                        className="text-steel-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all outline-none rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Right Column: Team & Standups */}
            <div className="flex flex-col gap-6 pb-8">
              
              {/* Daily Standup Block */}
              <div className="bg-white dark:bg-steel-800 border border-steel-200 dark:border-steel-700 rounded-md p-5 flex flex-col transition-colors">
                <h3 className="text-sm font-bold uppercase tracking-wider text-steel-500 dark:text-steel-400 mb-4 transition-colors">Daily Standup</h3>
                
                <input
                  type="text"
                  value={newStandupText}
                  onChange={(e) => setNewStandupText(e.target.value)}
                  onKeyDown={handlePostStandup}
                  maxLength={100}
                  placeholder="What are you working on today?"
                  className="w-full bg-steel-50 dark:bg-steel-900 border border-steel-200 dark:border-steel-700 rounded-md px-3 py-2 text-xs text-steel-800 dark:text-steel-50 placeholder:text-steel-400 focus:outline-none focus:border-steel-400 dark:focus:border-steel-500 transition-colors mb-4"
                />

                <div className="flex flex-col gap-3">
                  {uniqueStandups.length === 0 ? (
                    <div className="text-xs text-steel-400">No standups yet today.</div>
                  ) : (
                    uniqueStandups.map((s) => (
                      <div key={s.id} className="flex gap-2">
                        <div className="w-6 h-6 rounded-full bg-steel-200 dark:bg-steel-700 shrink-0 flex items-center justify-center text-[9px] font-bold text-steel-600 dark:text-steel-300 transition-colors mt-0.5">
                          {s.userName.substring(0, 2).toUpperCase()}
                        </div>
                        <div className="flex flex-col relative w-full">
                          <span className="text-[10px] font-bold text-steel-500 dark:text-steel-400 mb-0.5 pl-1">{s.userName}</span>
                          <div className="bg-steel-50 dark:bg-steel-800 border border-steel-200 dark:border-steel-700 p-2 rounded-md rounded-tl-none text-xs text-steel-700 dark:text-steel-300 transition-colors w-full break-words">
                            {s.text}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Team Members */}
              <div className="bg-white dark:bg-steel-800 border border-steel-200 dark:border-steel-700 rounded-md p-5 flex flex-col transition-colors">
                <h3 className="text-sm font-bold uppercase tracking-wider text-steel-500 dark:text-steel-400 mb-4 transition-colors">Team Members</h3>
                
                <div className="flex flex-col gap-4 mb-6">
                  {activeProject.members?.map((m, idx) => (
                    <div key={idx} className="flex flex-col gap-0.5 group relative">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-steel-800 dark:text-steel-100 transition-colors truncate flex items-center gap-2">
                          {m.email}
                          {m.uid.startsWith('pending_') ? (
                            <span className="text-[9px] bg-amber-500/10 text-amber-500 px-1.5 py-0.5 rounded font-bold tracking-widest uppercase">Pending</span>
                          ) : (
                            <span className="text-[9px] bg-emerald-500/10 text-emerald-500 px-1.5 py-0.5 rounded font-bold tracking-widest uppercase">Joined</span>
                          )}
                        </span>
                        {isLeader && m.uid !== user.uid && (
                          <button 
                            onClick={() => handleRemoveMember(idx)}
                            className="opacity-0 group-hover:opacity-100 p-1 text-steel-400 hover:text-rose-500 transition-all rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {isLeader ? (
                        <input
                          type="text"
                          value={m.designation || ''}
                          onChange={(e) => {
                            const arr = [...projects]
                            arr.find(p => p.id === activeProject.id).members[idx].designation = e.target.value
                            setProjects(arr)
                          }}
                          onBlur={(e) => handleUpdateDesignation(idx, e.target.value)}
                          className="bg-transparent border-0 border-b border-steel-200 dark:border-steel-700 focus:border-steel-400 focus:ring-0 outline-none text-xs text-steel-500 dark:text-steel-400 py-1 transition-colors px-0 h-6"
                          placeholder="Set designation"
                        />
                      ) : (
                        <p className="text-xs text-steel-500 dark:text-steel-400 transition-colors m-0">
                          {m.designation || 'Member'}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {isLeader && (
                  <form onSubmit={handleAddMember} className="flex items-center gap-2 mt-auto pt-4 border-t border-steel-100 dark:border-steel-700">
                    <input
                      type="text"
                      required
                      value={newMemberEmail}
                      onChange={(e) => setNewMemberEmail(e.target.value)}
                      placeholder="Invite emails (comma separated)..."
                      className="flex-1 bg-transparent border border-steel-200 dark:border-steel-600 rounded px-2 py-1.5 focus:border-steel-400 focus:ring-0 outline-none text-xs text-steel-800 dark:text-steel-50 transition-colors"
                    />
                    <LiquidButton type="submit" size="icon" className="shrink-0 p-1">
                      <Plus className="w-4 h-4" />
                    </LiquidButton>
                  </form>
                )}

              </div>

            </div>

          </div>
        </div>
      </div>

      {toast && createPortal(
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[99999] animate-in fade-in slide-in-from-bottom-5">
          <div className={cn(
            "px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-center gap-2",
            toast.type === 'error' ? "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-900/50 dark:border-rose-800 dark:text-rose-200" :
            "bg-steel-800 border-steel-700 text-white dark:bg-steel-100 dark:border-steel-200 dark:text-steel-900"
          )}>
            {toast.message}
          </div>
        </div>,
        document.body
      )}

      <ConfirmModal 
        isOpen={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        title={confirmAction?.title}
        message={confirmAction?.message}
        onConfirm={confirmAction?.onConfirm}
        destructive={confirmAction?.destructive}
      />
      </>
    )
  }

  return (
    <div className="w-full h-full bg-steel-50 dark:bg-steel-900 flex flex-col items-center pt-8 px-4 transition-colors overflow-y-auto">
      <div className="w-full max-w-5xl flex flex-col gap-6 pb-12">
        
        {/* Live Activity Feed */}
        <div className="w-full bg-white dark:bg-steel-800 rounded-lg p-4 border border-steel-200 dark:border-steel-700 shadow-sm transition-colors">
          <div 
            className="flex items-center justify-between cursor-pointer md:cursor-default"
            onClick={() => window.innerWidth < 768 && setIsActivityExpanded(!isActivityExpanded)}
          >
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-steel-400 dark:text-steel-500 flex items-center gap-2">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Live Activity
            </h3>
            <div className="md:hidden text-[10px] text-steel-400 font-bold">
              {isActivityExpanded ? 'HIDE' : 'SHOW'}
            </div>
          </div>
          
          <motion.div 
            initial={false}
            animate={{ height: (isActivityExpanded || typeof window !== 'undefined' && window.innerWidth >= 768) ? 'auto' : 0, opacity: (isActivityExpanded || typeof window !== 'undefined' && window.innerWidth >= 768) ? 1 : 0 }}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-2 max-h-[140px] overflow-y-auto pr-1 mt-3">
              {activities.filter(act => !act.projectId || projects.some(p => p.id === act.projectId)).length === 0 ? (
                <div className="text-steel-400 dark:text-steel-500 text-sm italic py-2">No recent activity yet.</div>
              ) : (
                activities.filter(act => !act.projectId || projects.some(p => p.id === act.projectId)).slice(0, 10).map(act => (
                  <div key={act.id} className="flex items-center gap-3 py-1.5 border-b border-steel-100 dark:border-steel-700/50 last:border-0">
                    {/* Avatar */}
                    <div className="w-6 h-6 rounded-full bg-steel-200 dark:bg-steel-600 text-[9px] font-bold text-steel-700 dark:text-steel-200 flex items-center justify-center shrink-0 uppercase">
                      {act.userName?.substring(0, 2) || '??'}
                    </div>
                    {/* Text */}
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-semibold text-steel-800 dark:text-steel-100">{act.userName}</span>
                      <span className="text-sm text-steel-500 dark:text-steel-400"> {act.action} </span>
                      <span className="text-sm font-medium text-steel-700 dark:text-steel-300 italic">"{act.target}"</span>
                    </div>
                    {/* Time */}
                    <span className="text-[10px] text-steel-400 dark:text-steel-500 shrink-0 tabular-nums">
                      {formatActivityTime(act.timestamp)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </div>

        <form onSubmit={handleCreateProject} className="flex flex-col md:flex-row items-stretch md:items-center gap-4 w-full">
          <input
            type="text"
            value={newProjectTitle}
            onChange={(e) => setNewProjectTitle(e.target.value)}
            placeholder="Name your new project..."
            className="flex-1 bg-transparent border-0 border-b border-steel-200 dark:border-steel-700 focus:border-steel-400 dark:focus:border-steel-500 focus:ring-0 outline-none text-steel-800 dark:text-steel-50 placeholder:text-steel-400 py-3 text-lg transition-colors"
          />
          <ButtonWithIcon 
            type="submit"
            disabled={!newProjectTitle.trim()}
            title="Create Project"
            className="w-full md:w-auto"
          />
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-2">
          {projects.length === 0 ? (
            <div className="col-span-full py-12 text-center text-steel-500 dark:text-steel-400 text-sm">
              No projects found. Create one above!
            </div>
          ) : (
            projects.map(p => {
              const progress = getProjectProgress(p.id)
              
              return (
                <motion.div 
                  layout
                  key={p.id}
                  onClick={() => setSelectedProjectId(p.id)}
                  className="bg-white dark:bg-steel-800 border border-steel-200 dark:border-steel-700 rounded-lg px-4 py-5 md:p-6 flex flex-col cursor-pointer hover:-translate-y-1 hover:shadow-md transition-all duration-200 group w-full"
                >
                  <div className="flex items-start justify-between mb-4 gap-2">
                    <h3 className="text-lg font-bold text-steel-800 dark:text-steel-100 transition-colors truncate">
                      {p.title}
                    </h3>
                    {renderHealthIndicator(p.healthStatus || 'on_track')}
                  </div>
                  
                  <div className="flex flex-col gap-2 mt-auto">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-steel-500 transition-colors">Progress</span>
                      <span className="text-xs font-semibold text-steel-600 dark:text-steel-300">{progress}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-steel-100 dark:bg-steel-700 rounded-full overflow-hidden transition-colors flex shrink-0 border border-transparent">
                      <div 
                        className="h-full bg-steel-800 dark:bg-steel-200 transition-all duration-500 ease-in-out" 
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex -space-x-2 overflow-hidden mt-6">
                    {p.members?.slice(0, 5).map((m, i) => (
                      <div 
                        key={i} 
                        className="inline-block h-6 w-6 rounded-full ring-2 ring-white dark:ring-steel-800 bg-steel-200 dark:bg-steel-600 text-[9px] flex items-center justify-center font-bold text-steel-700 dark:text-steel-300 shrink-0"
                        title={m.email}
                      >
                        {m.email.substring(0, 2).toUpperCase()}
                      </div>
                    ))}
                    {p.members?.length > 5 && (
                      <div className="inline-block h-6 w-6 rounded-full ring-2 ring-white dark:ring-steel-800 bg-steel-100 dark:bg-steel-700 text-[9px] flex items-center justify-center font-bold text-steel-500 dark:text-steel-400 shrink-0">
                        +{p.members.length - 5}
                      </div>
                    )}
                  </div>
                </motion.div>
              )
            })
          )}
        </div>

      </div>
      
      {/* Toast Notification */}
      {toast && createPortal(
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[99999] animate-in fade-in slide-in-from-bottom-5">
          <div className={cn(
            "px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-center gap-2",
            toast.type === 'error' ? "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-900/50 dark:border-rose-800 dark:text-rose-200" :
            "bg-steel-800 border-steel-700 text-white dark:bg-steel-100 dark:border-steel-200 dark:text-steel-900"
          )}>
            {toast.message}
          </div>
        </div>,
        document.body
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
