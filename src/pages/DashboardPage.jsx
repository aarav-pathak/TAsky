import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { db } from '../lib/firebase'
import {
  collection,
  query,
  onSnapshot,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  orderBy,
  limit,
} from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { Check, Trash2, ArrowLeft, Plus, Link2, MoreHorizontal, ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '../lib/utils'
import { Button } from '../components/ui/button'
import ConfirmModal from '../components/ui/ConfirmModal'

const generateJoinCode = () => crypto.randomUUID().slice(0, 6).toUpperCase()

const STATUS_META = {
  on_track: { label: 'On track', dot: 'bg-[#16a34a] dark:bg-[#4cc38a]' },
  review: { label: 'Review', dot: 'bg-[#d97706] dark:bg-[#f59e0b]' },
  blocked: { label: 'Blocked', dot: 'bg-[#dc2626] dark:bg-[#e5484d]' },
}

const sendInviteEmail = async (email, joinLink, projectName, inviterName) => {
  const serviceId = import.meta.env.VITE_EMAILJS_SERVICE_ID
  const templateId = import.meta.env.VITE_EMAILJS_TEMPLATE_ID
  const publicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY

  if (!serviceId || !templateId || !publicKey) return false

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
        },
      }),
    })
    return response.ok
  } catch (err) {
    console.error('Failed to send email via EmailJS:', err)
    return false
  }
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || { label: 'Unknown', dot: 'bg-[#737373]' }
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#525252] dark:text-[#a1a1a6] shrink-0">
      <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', meta.dot)} />
      <span>{meta.label}</span>
    </span>
  )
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
  const [newMemberEmail, setNewMemberEmail] = useState('')
  const [newStandupText, setNewStandupText] = useState('')
  const [isActivityExpanded, setIsActivityExpanded] = useState(false)
  const [isRenaming, setIsRenaming] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const [confirmAction, setConfirmAction] = useState(null)
  const menuRef = useRef(null)
  const toastTimerRef = useRef(null)

  const showToast = (message, type = 'info') => {
    setToast({ message, type })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 3000)
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Fetch global projects, tasks, and activities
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

      projData.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0
        return timeB - timeA
      })
      setProjects(projData)
    })

    const unsubTasks = onSnapshot(query(collection(db, 'tasks')), (snapshot) => {
      const tasksData = []
      snapshot.forEach((d) => tasksData.push({ id: d.id, ...d.data() }))
      setTasks(tasksData)
    })

    const unsubActivities = onSnapshot(
      query(collection(db, 'activity_logs'), orderBy('timestamp', 'desc'), limit(10)),
      (snapshot) => {
        const acts = []
        snapshot.forEach((d) => acts.push({ id: d.id, ...d.data() }))
        setActivities(acts)
      }
    )

    return () => {
      unsubProjects()
      unsubTasks()
      unsubActivities()
    }
  }, [user])

  // Fetch standups for selected project
  useEffect(() => {
    if (!user || !selectedProjectId) return

    const unsubStandups = onSnapshot(query(collection(db, 'standups')), (snapshot) => {
      const stands = []
      snapshot.forEach((d) => {
        if (d.data().projectId === selectedProjectId) {
          stands.push({ id: d.id, ...d.data() })
        }
      })
      stands.sort((a, b) => {
        const timeA = a.timestamp?.toMillis ? a.timestamp.toMillis() : 0
        const timeB = b.timestamp?.toMillis ? b.timestamp.toMillis() : 0
        return timeB - timeA
      })
      setStandups(stands)
    })

    return () => unsubStandups()
  }, [user, selectedProjectId])

  const activeProject = projects.find((p) => p.id === selectedProjectId) || null

  // Auto-promote pending member record when user opens the project
  useEffect(() => {
    if (!activeProject || !user?.email) return
    const userEmail = user.email.toLowerCase()
    const myMemberIndex = activeProject.members?.findIndex(
      (m) => m.email?.toLowerCase() === userEmail && (!m.uid || m.uid.startsWith('pending_'))
    )
    if (myMemberIndex !== undefined && myMemberIndex !== -1) {
      const updatedMembers = activeProject.members.map((m, idx) =>
        idx === myMemberIndex ? { ...m, uid: user.uid } : m
      )
      updateDoc(doc(db, 'projects', activeProject.id), { members: updatedMembers }).catch((err) =>
        console.error('Auto-join error:', err)
      )
    }
  }, [activeProject, user])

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

  const getProjectStats = (projectId) => {
    const projectTasks = tasks.filter((t) => t.projectId === projectId)
    const completed = projectTasks.filter((t) => t.completed).length
    const total = projectTasks.length
    const progress = total === 0 ? 0 : Math.round((completed / total) * 100)
    return { total, completed, progress }
  }

  const formatActivityTime = (timestamp) => {
    if (!timestamp?.toDate) return '--:--'
    return timestamp.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  }

  const handleCreateProject = async (e) => {
    e.preventDefault()
    const title = newProjectTitle.trim()
    if (!title) return

    if (projects.some((p) => p.title.toLowerCase() === title.toLowerCase())) {
      showToast('A project with this name already exists.', 'error')
      return
    }

    try {
      const docRef = await addDoc(collection(db, 'projects'), {
        title,
        leaderId: user.uid,
        members: [{ uid: user.uid, email: user.email, designation: 'Project Lead' }],
        healthStatus: 'on_track',
        createdAt: serverTimestamp(),
      })
      await logActivity('created project', title, docRef.id)
      setNewProjectTitle('')
      showToast('Project created.')
    } catch (err) {
      console.error(err)
      showToast('Failed to create project: ' + err.message, 'error')
    }
  }

  const handleAddTask = async (e) => {
    e.preventDefault()
    if (!newTaskTitle.trim() || !selectedProjectId || !activeProject) return

    try {
      await addDoc(collection(db, 'tasks'), {
        title: newTaskTitle.trim(),
        completed: false,
        userId: user.uid,
        projectId: selectedProjectId,
        createdAt: serverTimestamp(),
      })
      await logActivity('added a task in', activeProject.title, selectedProjectId)
      setNewTaskTitle('')
      showToast('Task added.')
    } catch (err) {
      console.error(err)
      showToast('Failed to add task: ' + err.message, 'error')
    }
  }

  const handleAddMember = async (e) => {
    e.preventDefault()
    if (!newMemberEmail.trim() || !selectedProjectId || !activeProject) return

    const emails = newMemberEmail
      .split(',')
      .map((em) => em.trim().toLowerCase())
      .filter(Boolean)
    if (emails.length === 0) return

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    const invalidEmails = emails.filter((em) => !emailRegex.test(em))
    if (invalidEmails.length > 0) {
      showToast(`Invalid email: ${invalidEmails.join(', ')}`, 'error')
      return
    }

    const existingEmails = new Set((activeProject.members || []).map((m) => m.email?.toLowerCase()))
    const newUniqueEmails = Array.from(new Set(emails)).filter((em) => !existingEmails.has(em))

    if (newUniqueEmails.length === 0) {
      showToast('All entered emails are already in this project.', 'error')
      return
    }

    const newMembers = newUniqueEmails.map((email) => ({
      uid: `pending_${email}`,
      email,
      designation: 'Member',
    }))

    try {
      await updateDoc(doc(db, 'projects', selectedProjectId), {
        members: [...(activeProject.members || []), ...newMembers],
      })
      await logActivity('invited', newUniqueEmails.join(', '), selectedProjectId)

      let currentJoinCode = activeProject.joinCode
      if (!currentJoinCode) {
        currentJoinCode = generateJoinCode()
        await updateDoc(doc(db, 'projects', selectedProjectId), { joinCode: currentJoinCode })
      }

      const joinLink = `${window.location.origin}/join/${currentJoinCode}`
      const isEmailConfigured =
        import.meta.env.VITE_EMAILJS_SERVICE_ID &&
        import.meta.env.VITE_EMAILJS_TEMPLATE_ID &&
        import.meta.env.VITE_EMAILJS_PUBLIC_KEY

      if (isEmailConfigured) {
        let sentCount = 0
        for (const email of newUniqueEmails) {
          if (await sendInviteEmail(email, joinLink, activeProject.title, userName)) sentCount++
        }
        showToast(`Invited ${newUniqueEmails.length} member(s), sent ${sentCount} email(s).`)
      } else {
        showToast(`Invited ${newUniqueEmails.length} member(s).`)
      }

      setNewMemberEmail('')
    } catch (err) {
      console.error(err)
      showToast('Failed to invite: ' + err.message, 'error')
    }
  }

  const handleDeleteProject = (projectId, projectTitle) => {
    setConfirmAction({
      title: 'Delete project',
      message: `Delete "${projectTitle}" permanently? This cannot be undone.`,
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'projects', projectId))
          await logActivity('deleted project', projectTitle, projectId)
          setSelectedProjectId(null)
          showToast('Project deleted.')
        } catch (err) {
          console.error(err)
          showToast('Failed to delete project: ' + err.message, 'error')
        }
      },
    })
  }

  const handleCopyJoinLink = async (projectId) => {
    const project = projects.find((p) => p.id === projectId)
    if (!project) return

    let joinCode = project.joinCode
    if (!joinCode) {
      joinCode = Math.random().toString(36).substring(2, 8).toUpperCase()
      try {
        await updateDoc(doc(db, 'projects', projectId), { joinCode })
      } catch (err) {
        console.error(err)
        showToast('Failed to generate join link.', 'error')
        return
      }
    }

    try {
      await navigator.clipboard.writeText(`${window.location.origin}/join/${joinCode}`)
      showToast('Join link copied.')
    } catch (err) {
      console.error('Clipboard error', err)
      showToast('Could not copy link.', 'error')
    }
  }

  const handleUpdateDesignation = async (memberIndex, newDesignation) => {
    if (!activeProject) return
    const updatedMembers = activeProject.members.map((m, idx) =>
      idx === memberIndex ? { ...m, designation: newDesignation } : m
    )
    try {
      await updateDoc(doc(db, 'projects', selectedProjectId), { members: updatedMembers })
    } catch (err) {
      console.error(err)
    }
  }

  const handlePostStandup = async (e) => {
    if (e.key === 'Enter' && newStandupText.trim() && activeProject) {
      e.preventDefault()
      try {
        await addDoc(collection(db, 'standups'), {
          projectId: selectedProjectId,
          uid: user.uid,
          userName,
          text: newStandupText.trim().substring(0, 120),
          timestamp: serverTimestamp(),
        })
        await logActivity('posted a standup in', activeProject.title, selectedProjectId)
        setNewStandupText('')
        showToast('Standup posted.')
      } catch (err) {
        console.error(err)
        showToast('Failed to post standup.', 'error')
      }
    }
  }

  const handleHealthChange = async (newHealth) => {
    if (!activeProject) return
    try {
      await updateDoc(doc(db, 'projects', selectedProjectId), { healthStatus: newHealth })
      await logActivity(`set status to ${STATUS_META[newHealth]?.label || newHealth}`, activeProject.title, selectedProjectId)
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

  const handleRemoveMember = (memberIndex) => {
    if (!activeProject) return
    setConfirmAction({
      title: 'Remove member',
      message: 'Remove this member from the project?',
      destructive: true,
      onConfirm: async () => {
        const updatedMembers = activeProject.members.filter((_, idx) => idx !== memberIndex)
        try {
          await updateDoc(doc(db, 'projects', selectedProjectId), { members: updatedMembers })
          showToast('Member removed.')
        } catch (err) {
          console.error(err)
          showToast('Failed to remove member.', 'error')
        }
      },
    })
  }

  const handleRenameSubmit = async () => {
    if (!activeProject) return
    const trimmed = editTitle.trim()
    if (trimmed && trimmed !== activeProject.title) {
      if (projects.some((p) => p.id !== selectedProjectId && p.title.toLowerCase() === trimmed.toLowerCase())) {
        showToast('A project with this name already exists.', 'error')
        setIsRenaming(false)
        return
      }
      try {
        await updateDoc(doc(db, 'projects', selectedProjectId), { title: trimmed })
        showToast('Project renamed.')
      } catch (err) {
        console.error(err)
        showToast('Failed to rename project.', 'error')
      }
    }
    setIsRenaming(false)
  }

  const toastPortal =
    toast &&
    createPortal(
      <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[9999]">
        <div
          className={cn(
            'px-4 py-2.5 rounded-lg border text-[13px] font-medium shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:shadow-none',
            toast.type === 'error'
              ? 'bg-[#fef2f2] border-[#fecaca] text-[#dc2626] dark:bg-[#2a1215] dark:border-[#7f1d1d] dark:text-[#fca5a5]'
              : 'bg-[#171717] border-black/10 text-white dark:bg-[#ededed] dark:border-white/10 dark:text-[#141415]'
          )}
        >
          {toast.message}
        </div>
      </div>,
      document.body
    )

  if (activeProject) {
    const projectTasks = tasks.filter((t) => t.projectId === activeProject.id)
    const isLeader = user.uid === activeProject.leaderId
    const { total, completed, progress } = getProjectStats(activeProject.id)

    const latestStandupsMap = new Map()
    standups
      .filter((s) => s.projectId === activeProject.id)
      .forEach((s) => {
        if (!latestStandupsMap.has(s.uid)) latestStandupsMap.set(s.uid, s)
      })
    const uniqueStandups = Array.from(latestStandupsMap.values())

    return (
      <>
        <div className="flex flex-col gap-6">
          <button
            type="button"
            onClick={() => {
              setSelectedProjectId(null)
              setIsMenuOpen(false)
            }}
            className="inline-flex items-center gap-2 text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6] hover:text-[#171717] dark:hover:text-[#ededed] transition-colors self-start cursor-pointer"
          >
            <ArrowLeft size={16} strokeWidth={1.5} />
            <span>Back to projects</span>
          </button>

          {/* Project Header Card */}
          <div className="bg-white dark:bg-[#19191b] p-6 rounded-xl border border-black/[0.08] dark:border-white/[0.08] flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              {isRenaming ? (
                <input
                  autoFocus
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  onBlur={handleRenameSubmit}
                  onKeyDown={(e) => e.key === 'Enter' && handleRenameSubmit()}
                  className="text-[24px] font-semibold tracking-[-0.02em] text-[#171717] dark:text-[#ededed] bg-transparent border-b border-[#2563eb] outline-none w-full max-w-md"
                />
              ) : (
                <h1
                  onClick={() => {
                    if (isLeader) {
                      setEditTitle(activeProject.title)
                      setIsRenaming(true)
                    }
                  }}
                  title={isLeader ? 'Click to rename' : undefined}
                  className={cn(
                    'text-[24px] md:text-[28px] font-semibold tracking-[-0.02em] text-[#171717] dark:text-[#ededed]',
                    isLeader && 'cursor-pointer hover:text-[#2563eb] dark:hover:text-[#3b82f6] transition-colors'
                  )}
                >
                  {activeProject.title}
                </h1>
              )}

              <div className="flex items-center gap-3">
                {isLeader ? (
                  <>
                    <select
                      value={activeProject.healthStatus || 'on_track'}
                      onChange={(e) => handleHealthChange(e.target.value)}
                      aria-label="Project status"
                      className="h-8 px-2.5 rounded-lg text-[13px] font-medium bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] focus:outline-none focus:border-[#2563eb] cursor-pointer"
                    >
                      <option value="on_track">On track</option>
                      <option value="review">Review</option>
                      <option value="blocked">Blocked</option>
                    </select>

                    <div className="relative" ref={menuRef}>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => setIsMenuOpen((prev) => !prev)}
                        aria-label="Project actions"
                        className="h-8 w-8"
                      >
                        <MoreHorizontal size={16} strokeWidth={1.5} />
                      </Button>

                      {isMenuOpen && (
                        <div className="absolute right-0 mt-1.5 w-44 bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:shadow-none p-1 z-30">
                          <button
                            type="button"
                            onClick={() => {
                              handleCopyJoinLink(activeProject.id)
                              setIsMenuOpen(false)
                            }}
                            className="w-full h-8 px-2.5 rounded-lg text-[13px] text-left flex items-center gap-2 text-[#171717] dark:text-[#ededed] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                          >
                            <Link2 size={14} strokeWidth={1.5} className="text-[#737373]" />
                            <span>Copy join link</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsMenuOpen(false)
                              handleDeleteProject(activeProject.id, activeProject.title)
                            }}
                            className="w-full h-8 px-2.5 rounded-lg text-[13px] text-left flex items-center gap-2 text-[#dc2626] dark:text-[#e5484d] hover:bg-[#dc2626]/10 transition-colors cursor-pointer"
                          >
                            <Trash2 size={14} strokeWidth={1.5} />
                            <span>Delete project</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <StatusBadge status={activeProject.healthStatus || 'on_track'} />
                )}
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="flex-1 h-1.5 bg-[#f4f4f5] dark:bg-[#232325] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#2563eb] dark:bg-[#3b82f6] transition-[width] duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <span className="text-[12px] font-mono-tabular text-[#525252] dark:text-[#a1a1a6] shrink-0">
                {completed}/{total} · {progress}%
              </span>
            </div>
          </div>

          {/* Main 2-column grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Tasks */}
            <div className="lg:col-span-2 flex flex-col gap-4">
              <form onSubmit={handleAddTask} className="flex gap-2">
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Add a task"
                  className="flex-1 h-10 px-3 rounded-lg text-[14px] bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] dark:placeholder:text-[#85858b] focus:outline-none focus:border-[#2563eb] dark:focus:border-[#3b82f6] transition-colors"
                />
                <Button type="submit" disabled={!newTaskTitle.trim()} className="h-10">
                  <Plus size={16} strokeWidth={1.5} />
                  <span>Add</span>
                </Button>
              </form>

              <div className="flex flex-col gap-2">
                {projectTasks.length === 0 ? (
                  <div className="bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-8 text-center text-[13px] text-[#737373] dark:text-[#85858b]">
                    No tasks in this project yet.
                  </div>
                ) : (
                  projectTasks.map((task) => (
                    <div
                      key={task.id}
                      className="bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] px-4 py-3 rounded-xl flex items-center gap-3 group"
                    >
                      <button
                        type="button"
                        onClick={() => toggleTask(task.id, task.completed)}
                        aria-label={task.completed ? 'Mark task incomplete' : 'Mark task complete'}
                        className={cn(
                          'w-4 h-4 rounded flex items-center justify-center border transition-colors shrink-0 cursor-pointer',
                          task.completed
                            ? 'bg-[#2563eb] border-[#2563eb] text-white'
                            : 'border-black/20 dark:border-white/20 hover:border-[#2563eb] text-transparent'
                        )}
                      >
                        <Check size={12} strokeWidth={2} />
                      </button>

                      <span
                        className={cn(
                          'flex-1 text-[14px] transition-colors',
                          task.completed
                            ? 'text-[#737373] dark:text-[#85858b] line-through'
                            : 'text-[#171717] dark:text-[#ededed]'
                        )}
                      >
                        {task.title}
                      </span>

                      <button
                        type="button"
                        onClick={() => deleteTask(task.id)}
                        aria-label="Delete task"
                        className="p-1 rounded-md text-[#737373] dark:text-[#85858b] hover:text-[#dc2626] dark:hover:text-[#e5484d] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                      >
                        <Trash2 size={15} strokeWidth={1.5} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Standups & Members */}
            <div className="flex flex-col gap-6">
              <div className="bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-5 flex flex-col gap-4">
                <h2 className="text-[14px] font-medium text-[#171717] dark:text-[#ededed]">
                  Daily standup
                </h2>

                <input
                  type="text"
                  value={newStandupText}
                  onChange={(e) => setNewStandupText(e.target.value)}
                  onKeyDown={handlePostStandup}
                  maxLength={120}
                  placeholder="Share what you are working on"
                  className="w-full h-9 px-3 rounded-lg text-[13px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] dark:placeholder:text-[#85858b] focus:outline-none focus:border-[#2563eb]"
                />

                <div className="flex flex-col gap-3">
                  {uniqueStandups.length === 0 ? (
                    <p className="text-[13px] text-[#737373] dark:text-[#85858b]">
                      No standups posted today.
                    </p>
                  ) : (
                    uniqueStandups.map((s) => (
                      <div key={s.id} className="flex gap-2.5">
                        <div className="w-6 h-6 rounded-md bg-[#f4f4f5] dark:bg-[#232325] shrink-0 flex items-center justify-center text-[11px] font-medium text-[#525252] dark:text-[#a1a1a6] mt-0.5">
                          {s.userName?.substring(0, 2).toUpperCase() || 'U'}
                        </div>
                        <div className="flex flex-col min-w-0 flex-1">
                          <span className="text-[12px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                            {s.userName}
                          </span>
                          <p className="text-[13px] text-[#171717] dark:text-[#ededed] break-words mt-0.5">
                            {s.text}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-5 flex flex-col gap-4">
                <h2 className="text-[14px] font-medium text-[#171717] dark:text-[#ededed]">
                  Team members
                </h2>

                <div className="flex flex-col gap-3">
                  {activeProject.members?.map((m, idx) => (
                    <div key={m.email || idx} className="flex flex-col gap-1 group">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-[#171717] dark:text-[#ededed] truncate">
                          {m.email}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[12px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                            {!m.uid || m.uid.startsWith('pending_') ? 'Pending' : 'Joined'}
                          </span>
                          {isLeader && m.uid !== user.uid && (
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(idx)}
                              aria-label="Remove member"
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-[#737373] hover:text-[#dc2626] transition-opacity cursor-pointer"
                            >
                              <Trash2 size={14} strokeWidth={1.5} />
                            </button>
                          )}
                        </div>
                      </div>

                      {isLeader ? (
                        <input
                          type="text"
                          value={m.designation || ''}
                          onChange={(e) => {
                            const val = e.target.value
                            setProjects((prev) =>
                              prev.map((p) =>
                                p.id === activeProject.id
                                  ? {
                                      ...p,
                                      members: p.members.map((mem, mIdx) =>
                                        mIdx === idx ? { ...mem, designation: val } : mem
                                      ),
                                    }
                                  : p
                              )
                            )
                          }}
                          onBlur={(e) => handleUpdateDesignation(idx, e.target.value)}
                          placeholder="Role"
                          className="bg-transparent border-0 border-b border-black/[0.08] dark:border-white/[0.08] focus:border-[#2563eb] outline-none text-[12px] text-[#525252] dark:text-[#a1a1a6] py-0.5"
                        />
                      ) : (
                        <span className="text-[12px] text-[#525252] dark:text-[#a1a1a6]">
                          {m.designation || 'Member'}
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {isLeader && (
                  <form
                    onSubmit={handleAddMember}
                    className="flex items-center gap-2 pt-3 border-t border-black/[0.08] dark:border-white/[0.08]"
                  >
                    <input
                      type="text"
                      required
                      value={newMemberEmail}
                      onChange={(e) => setNewMemberEmail(e.target.value)}
                      placeholder="Invite by email"
                      className="flex-1 h-9 px-2.5 rounded-lg bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] focus:border-[#2563eb] outline-none text-[13px] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373]"
                    />
                    <Button type="submit" size="icon" className="h-9 w-9 shrink-0" aria-label="Invite member">
                      <Plus size={16} strokeWidth={1.5} />
                    </Button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>

        {toastPortal}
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

  // Overview stats
  const myProjectIds = new Set(projects.map((p) => p.id))
  const myTasks = tasks.filter((t) => myProjectIds.has(t.projectId) || t.userId === user?.uid)
  const completedCount = myTasks.filter((t) => t.completed).length
  const openCount = myTasks.length - completedCount
  const visibleActivities = activities.filter(
    (act) => !act.projectId || projects.some((p) => p.id === act.projectId)
  )

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-[28px] font-semibold tracking-[-0.02em] leading-[1.15] text-[#171717] dark:text-[#ededed]">
          Projects
        </h1>
      </div>

      {/* Compact Stats Row */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-5">
          <div className="text-[13px] text-[#525252] dark:text-[#a1a1a6]">Active projects</div>
          <div className="text-[28px] font-medium font-mono-tabular leading-none mt-2 text-[#171717] dark:text-[#ededed]">
            {projects.length}
          </div>
        </div>
        <div className="bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-5">
          <div className="text-[13px] text-[#525252] dark:text-[#a1a1a6]">Open tasks</div>
          <div className="text-[28px] font-medium font-mono-tabular leading-none mt-2 text-[#171717] dark:text-[#ededed]">
            {openCount}
          </div>
        </div>
        <div className="bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-5">
          <div className="text-[13px] text-[#525252] dark:text-[#a1a1a6]">Completed</div>
          <div className="text-[28px] font-medium font-mono-tabular leading-none mt-2 text-[#171717] dark:text-[#ededed]">
            {completedCount}
          </div>
        </div>
      </div>

      {/* Create Project */}
      <form onSubmit={handleCreateProject} className="flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={newProjectTitle}
          onChange={(e) => setNewProjectTitle(e.target.value)}
          placeholder="New project name"
          className="flex-1 h-10 px-3.5 rounded-lg text-[14px] bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] dark:placeholder:text-[#85858b] focus:outline-none focus:border-[#2563eb] dark:focus:border-[#3b82f6] transition-colors"
        />
        <Button type="submit" variant="accent" disabled={!newProjectTitle.trim()} className="h-10 px-5">
          <Plus size={16} strokeWidth={1.5} />
          <span>Create project</span>
        </Button>
      </form>

      {/* Projects Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {projects.length === 0 ? (
          <div className="col-span-full bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl py-12 text-center text-[14px] text-[#737373] dark:text-[#85858b]">
            No projects yet. Create one above to get started.
          </div>
        ) : (
          projects.map((p) => {
            const { progress, completed, total } = getProjectStats(p.id)
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedProjectId(p.id)}
                className="bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] hover:border-black/20 dark:hover:border-white/20 rounded-xl p-5 flex flex-col text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]"
              >
                <div className="flex items-start justify-between gap-3 w-full mb-4">
                  <h2 className="text-[16px] font-medium text-[#171717] dark:text-[#ededed] truncate">
                    {p.title}
                  </h2>
                  <StatusBadge status={p.healthStatus || 'on_track'} />
                </div>

                <div className="flex flex-col gap-2 w-full mt-auto">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-[#737373] dark:text-[#85858b]">
                      {total === 0 ? 'No tasks' : `${completed} of ${total} tasks`}
                    </span>
                    <span className="font-mono-tabular text-[#525252] dark:text-[#a1a1a6]">
                      {progress}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-[#f4f4f5] dark:bg-[#232325] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2563eb] dark:bg-[#3b82f6] transition-[width] duration-300"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between w-full mt-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
                  <div className="flex -space-x-1.5">
                    {p.members?.slice(0, 5).map((m, i) => (
                      <div
                        key={m.email || i}
                        title={m.email}
                        className="h-6 w-6 rounded-md ring-2 ring-white dark:ring-[#19191b] bg-[#f4f4f5] dark:bg-[#232325] text-[10px] font-medium flex items-center justify-center text-[#525252] dark:text-[#a1a1a6]"
                      >
                        {m.email?.substring(0, 2).toUpperCase() || 'U'}
                      </div>
                    ))}
                    {p.members?.length > 5 && (
                      <div className="h-6 w-6 rounded-md ring-2 ring-white dark:ring-[#19191b] bg-[#f4f4f5] dark:bg-[#232325] text-[10px] font-mono-tabular flex items-center justify-center text-[#737373] dark:text-[#85858b]">
                        +{p.members.length - 5}
                      </div>
                    )}
                  </div>
                  <span className="text-[12px] text-[#737373] dark:text-[#85858b] font-mono-tabular">
                    {p.members?.length || 1} {(p.members?.length || 1) === 1 ? 'member' : 'members'}
                  </span>
                </div>
              </button>
            )
          })
        )}
      </div>

      {/* Recent Activity */}
      <div className="bg-white dark:bg-[#19191b] rounded-xl p-5 border border-black/[0.08] dark:border-white/[0.08]">
        <button
          type="button"
          onClick={() => setIsActivityExpanded((prev) => !prev)}
          className="w-full flex items-center justify-between text-left cursor-pointer"
        >
          <span className="text-[14px] font-medium text-[#171717] dark:text-[#ededed]">
            Recent activity
          </span>
          <span className="text-[#737373] dark:text-[#85858b]">
            {isActivityExpanded ? <ChevronUp size={16} strokeWidth={1.5} /> : <ChevronDown size={16} strokeWidth={1.5} />}
          </span>
        </button>

        {isActivityExpanded && (
          <div className="flex flex-col divide-y divide-black/[0.06] dark:divide-white/[0.06] mt-3 max-h-56 overflow-y-auto">
            {visibleActivities.length === 0 ? (
              <p className="text-[13px] text-[#737373] dark:text-[#85858b] py-3">
                No recent activity.
              </p>
            ) : (
              visibleActivities.slice(0, 10).map((act) => (
                <div key={act.id} className="flex items-center gap-3 py-2.5">
                  <div className="w-6 h-6 rounded-md bg-[#f4f4f5] dark:bg-[#232325] text-[11px] font-medium text-[#525252] dark:text-[#a1a1a6] flex items-center justify-center shrink-0">
                    {act.userName?.substring(0, 2).toUpperCase() || 'U'}
                  </div>
                  <div className="flex-1 min-w-0 text-[13px] truncate">
                    <span className="font-medium text-[#171717] dark:text-[#ededed]">{act.userName}</span>
                    <span className="text-[#525252] dark:text-[#a1a1a6]"> {act.action} </span>
                    <span className="font-medium text-[#171717] dark:text-[#ededed]">{act.target}</span>
                  </div>
                  <span className="text-[12px] font-mono-tabular text-[#737373] dark:text-[#85858b] shrink-0">
                    {formatActivityTime(act.timestamp)}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {toastPortal}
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
