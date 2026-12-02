import { useState, useEffect, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import { db } from '../lib/firebase'
import { createJoinCode, saveProjectJoinCode, scopedQueries, subscribeToQueries, useAccessibleProjects, useUserScopedList } from '../lib/firestoreQueries'
import {
  collection,
  query,
  onSnapshot,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  arrayUnion,
  where,
} from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { useUserProfiles } from '../hooks/useUserProfiles'
import { fetchTaskCommitment } from '../lib/commitmentWrites'
import { Check, Trash2, ArrowLeft, Plus, Link2, MoreHorizontal, ChevronDown, ChevronUp, Share2 } from 'lucide-react'
import { cn } from '../lib/utils'
import { Button } from '../components/ui/button'
import { Select } from '../components/ui/select'
import ConfirmModal from '../components/ui/ConfirmModal'
import GlassFolder from '../components/ui/glass-folder-cards'
import InviteCardModal from '../components/InviteCardModal'
import LinkedText from '../components/LinkedText'
import { NotchCard, UserAvatar } from '../design'

const FOLDER_ARTS = ['aurora', 'glacier', 'verdant', 'ember', 'dusk']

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
  const { user, profile } = useAuth()
  const userId = user?.uid
  const { theme } = useTheme()
  const userName = profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Unknown'

  const accessibleProjects = useAccessibleProjects(db, user)
  const profileIds = accessibleProjects.flatMap((project) => [
    ...(project.memberIds || []),
    ...(project.members || []).map((member) => member.uid).filter((uid) => uid && !uid.startsWith('pending_')),
  ])
  const { resolveUser } = useUserProfiles(profileIds, Boolean(user))
  const [projects, setProjects] = useUserScopedList(user?.uid)
  const projectIdsKey = projects.map((project) => project.id).sort().join(',')
  const [tasks, setTasks] = useUserScopedList(user?.uid)
  const [taskCommitmentLinks, setTaskCommitmentLinks] = useState({})
  const tasksByProject = useMemo(() => {
    const grouped = new Map()
    for (const task of tasks) {
      const group = grouped.get(task.projectId) || []
      group.push(task)
      grouped.set(task.projectId, group)
    }
    return grouped
  }, [tasks])
  const [activities, setActivities] = useUserScopedList(user?.uid)
  const [standups, setStandups] = useUserScopedList(user?.uid)
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])
  const [searchParams] = useSearchParams()
  const projectParam = searchParams.get('project')
  const highlightedTaskId = searchParams.get('task')
  const [flashTaskId, setFlashTaskId] = useState(null)
  const [prevProjectParam, setPrevProjectParam] = useState(projectParam)
  const [selectedProjectId, setSelectedProjectId] = useState(() => projectParam || null)
  const selectedProjectTaskIds = JSON.stringify(tasks
    .filter((task) => task.projectId === selectedProjectId)
    .map((task) => task.id)
    .sort()
  )

  if (projectParam !== prevProjectParam) {
    setPrevProjectParam(projectParam)
    if (projectParam) setSelectedProjectId(projectParam)
  }

  const [newProjectTitle, setNewProjectTitle] = useState('')
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskDescription, setNewTaskDescription] = useState('')
  const [isAddTaskOpen, setIsAddTaskOpen] = useState(false)
  const [addingTask, setAddingTask] = useState(false)
  const [newMemberEmail, setNewMemberEmail] = useState('')
  const [newStandupText, setNewStandupText] = useState('')
  const [isActivityExpanded, setIsActivityExpanded] = useState(false)
  const [isRenaming, setIsRenaming] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [inviteModalData, setInviteModalData] = useState(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const [confirmAction, setConfirmAction] = useState(null)
  const menuRef = useRef(null)
  const toastTimerRef = useRef(null)

  useEffect(() => {
    if (!highlightedTaskId) {
      setFlashTaskId(null)
      return
    }
    const el = document.getElementById(`task-${highlightedTaskId}`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setFlashTaskId(highlightedTaskId)
    const timer = setTimeout(() => setFlashTaskId((curr) => (curr === highlightedTaskId ? null : curr)), 3500)
    return () => clearTimeout(timer)
  }, [highlightedTaskId, tasks.length])

  useEffect(() => {
    if (!selectedProjectId) {
      setTaskCommitmentLinks({})
      return
    }

    let cancelled = false
    setTaskCommitmentLinks({})
    const taskIds = JSON.parse(selectedProjectTaskIds)
    Promise.all(taskIds.map(async (taskId) => {
      try {
        const result = await fetchTaskCommitment(db, { id: taskId, projectId: selectedProjectId })
        return [taskId, result]
      } catch (error) {
        console.error(`Task commitment lookup failed for ${taskId}:`, error)
        return [taskId, { status: 'unavailable' }]
      }
    })).then((entries) => {
      if (!cancelled) setTaskCommitmentLinks(Object.fromEntries(entries))
    })

    return () => { cancelled = true }
  }, [selectedProjectId, selectedProjectTaskIds])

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

  useEffect(() => {
    // Only update if accessibleProjects has resolved — avoids flash of empty on first render
    // when useAccessibleProjects hasn't yet fired its first snapshot callback.
    if (!userId) return
    const projData = [...accessibleProjects]
    projData.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
    setProjects(projData)
  }, [accessibleProjects, setProjects, userId])

  useEffect(() => {
    if (!userId) return
    const projectIds = projectIdsKey ? projectIdsKey.split(',') : []
    const unsubTasks = subscribeToQueries(
      scopedQueries(db, 'tasks', userId, projectIds),
      (documents) => setTasks(documents.map((d) => ({ id: d.id, ...d.data() })))
    )
    const unsubActivities = subscribeToQueries(
      scopedQueries(db, 'activity_logs', userId, projectIds, { kind: 'activity' }),
      (documents) => {
        const acts = documents.map((d) => ({ id: d.id, ...d.data() }))
        acts.sort((a, b) => (b.timestamp?.toMillis?.() || 0) - (a.timestamp?.toMillis?.() || 0))
        setActivities(acts.slice(0, 60))
      }
    )

    return () => {
      unsubTasks()
      unsubActivities()
    }
  }, [userId, projectIdsKey, setTasks, setActivities])

  // Fetch standups for selected project
  useEffect(() => {
    if (!user || !selectedProjectId) return

    const unsubStandups = onSnapshot(query(collection(db, 'standups'), where('projectId', '==', selectedProjectId)), (snapshot) => {
      const stands = []
      snapshot.forEach((d) => {
        stands.push({ id: d.id, ...d.data() })
      })
      stands.sort((a, b) => {
        const timeA = a.timestamp?.toMillis ? a.timestamp.toMillis() : 0
        const timeB = b.timestamp?.toMillis ? b.timestamp.toMillis() : 0
        return timeB - timeA
      })
      setStandups(stands)
    })

    return () => unsubStandups()
  }, [user, selectedProjectId, setStandups])

  const activeProject = projects.find((p) => p.id === selectedProjectId) || null

  // Auto-promote pending member record when user opens the project
  useEffect(() => {
    if (!activeProject || !user?.email) return
    if (activeProject.members?.some((member) => member.uid === user.uid)) return
    const userEmail = user.email.toLowerCase()
    const myMemberIndex = activeProject.members?.findIndex(
      (m) => m.email?.toLowerCase() === userEmail && (!m.uid || m.uid.startsWith('pending_'))
    )
    if (myMemberIndex !== undefined && myMemberIndex !== -1) {
      const updatedMembers = activeProject.members.map((m, idx) =>
        idx === myMemberIndex ? { ...m, uid: user.uid } : m
      )
      updateDoc(doc(db, 'projects', activeProject.id), {
        members: updatedMembers,
        memberIds: arrayUnion(user.uid),
      }).catch((err) =>
        console.error('Auto-join error:', err)
      )
    }
  }, [activeProject, user])

  const logActivity = async (action, target, projectId = null) => {
    try {
      await addDoc(collection(db, 'activity_logs'), {
        userId: user?.uid || null,
        userName,
        action,
        target,
        projectId,
        visibility: projectId ? 'project' : 'private',
        timestamp: serverTimestamp(),
      })
    } catch (err) {
      console.error('Activity logging failed:', err)
    }
  }

  const getProjectStats = (projectId) => {
    const projectTasks = tasksByProject.get(projectId) || []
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
        memberIds: [user.uid],
        members: [{ uid: user.uid, email: user.email, designation: 'Project Lead' }],
        healthStatus: 'on_track',
        createdAt: serverTimestamp(),
      })
      await logActivity('created project', title, docRef.id)
      setNewProjectTitle('')
      setIsCreateModalOpen(false)
      showToast('Project created.')
    } catch (err) {
      console.error(err)
      showToast('Failed to create project: ' + err.message, 'error')
    }
  }

  const handleAddTask = async (e) => {
    e.preventDefault()
    if (addingTask || !newTaskTitle.trim() || !selectedProjectId || !activeProject) return

    setAddingTask(true)
    try {
      await addDoc(collection(db, 'tasks'), {
        title: newTaskTitle.trim(),
        description: newTaskDescription.trim(),
        completed: false,
        userId: user.uid,
        createdBy: user.uid,
        createdByName: userName,
        projectId: selectedProjectId,
        createdAt: serverTimestamp(),
      })
      await logActivity('added a task in', activeProject.title, selectedProjectId)
      setNewTaskTitle('')
      setNewTaskDescription('')
      setIsAddTaskOpen(false)
      showToast('Task added.')
    } catch (err) {
      console.error(err)
      showToast('Failed to add task: ' + err.message, 'error')
    } finally {
      setAddingTask(false)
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
      if (!currentJoinCode || currentJoinCode.length < 20) {
        currentJoinCode = createJoinCode()
      }
      await saveProjectJoinCode(db, selectedProjectId, currentJoinCode, activeProject.joinCode)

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
    const target = projects.find((p) => p.id === projectId)
    if (!target || target.leaderId !== user?.uid) return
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

  const openInviteCard = async (project, inviteEmail = '', role = '') => {
    if (!project) return
    let joinCode = project.joinCode
    if (!joinCode || joinCode.length < 20) {
      joinCode = createJoinCode()
    }
    try {
      await saveProjectJoinCode(db, project.id, joinCode, project.joinCode)
    } catch (err) {
      console.error(err)
      showToast('Failed to generate join link.', 'error')
      return
    }
    const matchedMember = inviteEmail
      ? project.members?.find((m) => m.email?.toLowerCase() === inviteEmail.toLowerCase())
      : null
    const resolvedRole = role || matchedMember?.designation || 'Collaborator'
    setInviteModalData({
      projectTitle: project.title,
      hostName: user?.displayName || user?.email?.split('@')[0] || 'Project Lead',
      role: resolvedRole,
      joinCode,
      inviteEmail,
    })
  }

  const handleCopyJoinLink = async (projectId) => {
    const project = projects.find((p) => p.id === projectId)
    if (!project) return

    let joinCode = project.joinCode
    if (!joinCode || joinCode.length < 20) {
      joinCode = createJoinCode()
    }
    try {
      await saveProjectJoinCode(db, projectId, joinCode, project.joinCode)
    } catch (err) {
      console.error(err)
      showToast('Failed to generate join link.', 'error')
      return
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
      await updateDoc(doc(db, 'tasks', taskId), {
        completed: !currentStatus,
        updatedBy: user?.uid || null,
        updatedByName: userName,
      })
    } catch (err) {
      console.error(err)
    }
  }

  const deleteTask = async (taskId) => {
    const task = tasks.find((t) => t.id === taskId)
    if (!task) return
    const isProjectLeader = activeProject?.leaderId === user?.uid
    if (!isProjectLeader && task.userId !== user?.uid) return
    try {
      await deleteDoc(doc(db, 'tasks', taskId))
    } catch (err) {
      console.error(err)
    }
  }

  const handleRemoveMember = (memberIndex) => {
    if (!activeProject || activeProject.leaderId !== user?.uid) return
    setConfirmAction({
      title: 'Remove member',
      message: 'Remove this member from the project?',
      destructive: true,
      onConfirm: async () => {
        const updatedMembers = activeProject.members.filter((_, idx) => idx !== memberIndex)
        try {
          await updateDoc(doc(db, 'projects', selectedProjectId), {
            members: updatedMembers,
            memberIds: updatedMembers.map((member) => member.uid).filter((uid) => uid && !uid.startsWith('pending_')),
          })
          showToast('Member removed.')
        } catch (err) {
          console.error(err)
          showToast('Failed to remove member.', 'error')
        }
      },
    })
  }

  const handleRenameSubmit = async () => {
    if (!activeProject || activeProject.leaderId !== user?.uid) return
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
              : 'bg-[#20201F] border-black/10 text-white dark:bg-[#F3F3EE] dark:border-white/10 dark:text-[#151514]'
          )}
        >
          {toast.message}
        </div>
      </div>,
      document.body
    )

  if (activeProject) {
    const projectTasks = tasksByProject.get(activeProject.id) || []
    const isLeader = user.uid === activeProject.leaderId
    const { total, completed, progress } = getProjectStats(activeProject.id)

    const dayMs = 24 * 60 * 60 * 1000
    const recentStandups = standups.filter((s) => {
      if (s.projectId !== activeProject.id) return false
      const tsMs = s.timestamp?.toMillis ? s.timestamp.toMillis() : nowMs
      return nowMs - tsMs <= dayMs
    })

    return (
      <>
        <div className="flex flex-col gap-6">
          <button
            type="button"
            onClick={() => {
              setSelectedProjectId(null)
              setIsMenuOpen(false)
            }}
            className="inline-flex items-center gap-2 text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6] hover:text-[#20201F] dark:hover:text-[#F3F3EE] transition-colors self-start cursor-pointer"
          >
            <ArrowLeft size={16} strokeWidth={1.5} />
            <span>Back to projects</span>
          </button>

          {/* Project Header */}
          <div className="relative z-20 pb-5 border-b border-[#30242F]/12 dark:border-[#A1A19A]/12 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {(() => {
                const r = 30
                const circ = 2 * Math.PI * r
                const offset = circ * (1 - progress / 100)
                return (
                  <div
                    className="relative w-[68px] h-[68px] shrink-0 flex items-center justify-center"
                    aria-label={`${progress}% tasks completed (${completed} of ${total})`}
                  >
                    <svg viewBox="0 0 76 76" className="w-full h-full">
                      <circle
                        cx="38"
                        cy="38"
                        r={r}
                        fill="none"
                        strokeWidth="5.5"
                        strokeLinecap="round"
                        strokeDasharray="3.5 5.5"
                        className="stroke-[#30242F]/15 dark:stroke-white/[0.14]"
                      />
                      {progress > 0 && (
                        <circle
                          cx="38"
                          cy="38"
                          r={r}
                          fill="none"
                          strokeWidth="5.5"
                          strokeLinecap="round"
                          strokeDasharray={circ}
                          strokeDashoffset={offset}
                          transform="rotate(-90 38 38)"
                          className="stroke-[#5E3A5C] dark:stroke-[#A1A19A] transition-[stroke-dashoffset] duration-300"
                        />
                      )}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                      <span className="text-[15px] font-semibold font-mono-tabular text-[#20201F] dark:text-[#F3F3EE]">
                        {progress}%
                      </span>
                      <span className="text-[9px] font-mono-tabular text-[#686861] dark:text-[#9A9A93] mt-0.5">
                        {completed}/{total}
                      </span>
                    </div>
                  </div>
                )
              })()}

              <div className="min-w-0">
                {isRenaming ? (
                  <input
                    autoFocus
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onBlur={handleRenameSubmit}
                    onKeyDown={(e) => e.key === 'Enter' && handleRenameSubmit()}
                    className="text-[24px] font-semibold tracking-[-0.02em] text-[#20201F] dark:text-[#F3F3EE] bg-transparent border-b border-[#5E3A5C] outline-none w-full max-w-md"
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
                      'text-[24px] md:text-[28px] font-semibold tracking-[-0.02em] text-[#20201F] dark:text-[#F3F3EE] truncate',
                      isLeader && 'cursor-pointer hover:text-[#5E3A5C] dark:hover:text-[#A1A19A] transition-colors'
                    )}
                  >
                    {activeProject.title}
                  </h1>
                )}
                <p className="text-[12px] font-mono-tabular text-[#686861] dark:text-[#9A9A93] mt-0.5">
                  {completed} of {total} {total === 1 ? 'task' : 'tasks'} completed
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <Button asChild type="button" variant="outline" size="sm" className="h-8 gap-1.5">
                <Link to={`/commitments?project=${activeProject.id}`}>Commitments</Link>
              </Button>
              {isLeader ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openInviteCard(activeProject)}
                    className="h-8 gap-1.5"
                  >
                    <Share2 size={13} strokeWidth={1.6} />
                    <span>Invite</span>
                  </Button>

                  <Select
                    value={activeProject.healthStatus || 'on_track'}
                    onChange={handleHealthChange}
                    ariaLabel="Project status"
                    className="h-8 min-w-[116px]"
                    options={[
                      { value: 'on_track', label: 'On track', dot: 'bg-[#5E3A5C] dark:bg-[#A1A19A]' },
                      { value: 'review', label: 'Review', dot: 'bg-[#d97706] dark:bg-[#f59e0b]' },
                      { value: 'blocked', label: 'Blocked', dot: 'bg-[#dc2626] dark:bg-[#e5484d]' },
                    ]}
                  />

                  <div className="relative" ref={menuRef}>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setIsMenuOpen((prev) => !prev)}
                      aria-label="Project settings"
                      className="h-8 w-8 rounded-xl"
                    >
                      <MoreHorizontal size={16} strokeWidth={1.5} />
                    </Button>

                    {isMenuOpen && (
                      <div className="absolute right-0 mt-1.5 w-48 bg-white dark:bg-[#20201F] border border-[#30242F]/15 dark:border-[#A1A19A]/18 rounded-[16px] p-1.5 flex flex-col gap-1 shadow-[0_16px_40px_-10px_rgba(0,0,0,0.22)] dark:shadow-[0_18px_44px_-10px_rgba(0,0,0,0.65)] z-50">
                        <button
                          type="button"
                          onClick={() => {
                            setIsMenuOpen(false)
                            setEditTitle(activeProject.title)
                            setIsRenaming(true)
                          }}
                          className="w-full h-9 px-3 rounded-[10px] text-[13px] font-medium text-left flex items-center justify-between gap-2 bg-[#30242F]/[0.04] dark:bg-[#A1A19A]/[0.06] text-[#20201F] dark:text-[#F3F3EE] hover:bg-[#30242F]/[0.08] dark:hover:bg-[#A1A19A]/[0.12] transition-colors cursor-pointer"
                        >
                          <span>Rename project</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleCopyJoinLink(activeProject.id)
                            setIsMenuOpen(false)
                          }}
                          className="w-full h-9 px-3 rounded-[10px] text-[13px] font-medium text-left flex items-center justify-between gap-2 bg-[#30242F]/[0.04] dark:bg-[#A1A19A]/[0.06] text-[#20201F] dark:text-[#F3F3EE] hover:bg-[#30242F]/[0.08] dark:hover:bg-[#A1A19A]/[0.12] transition-colors cursor-pointer"
                        >
                          <span>Copy join link</span>
                          <Link2 size={14} strokeWidth={1.5} className="text-[#686861] dark:text-[#9A9A93]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsMenuOpen(false)
                            handleDeleteProject(activeProject.id, activeProject.title)
                          }}
                          className="w-full h-9 px-3 rounded-[10px] text-[13px] font-medium text-left flex items-center justify-between gap-2 bg-[#dc2626]/8 dark:bg-[#e5484d]/12 text-[#dc2626] dark:text-[#e5484d] hover:bg-[#dc2626]/15 transition-colors cursor-pointer"
                        >
                          <span>Delete project</span>
                          <Trash2 size={14} strokeWidth={1.5} />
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

          {/* Main 2-column grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Tasks */}
            <div className="lg:col-span-2 flex flex-col gap-4">
              <button
                type="button"
                onClick={() => setIsAddTaskOpen(true)}
                className="flex items-center justify-between gap-2 w-full text-left cursor-pointer group"
              >
                <span className="flex-1 h-10 px-3 rounded-lg text-[14px] cut-box text-[#737373] dark:text-[#85858b] group-hover:border-[#5E3A5C]/50 flex items-center transition-colors">
                  Add a task
                </span>
                <span className="h-10 px-4 rounded-lg bg-[#5E3A5C] text-[#F3F3EE] border border-[#A1A19A]/25 text-[14px] font-medium inline-flex items-center gap-2 group-hover:bg-[#30242F] transition-colors shrink-0">
                  <Plus size={16} strokeWidth={1.5} />
                  <span>Add</span>
                </span>
              </button>

              <NotchCard
                corner="br"
                notchWidth={54}
                notchHeight={46}
                notch={
                  <span className="w-9 h-9 rounded-full cut-box flex items-center justify-center text-[11px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                    {total}
                  </span>
                }
                contentClassName="p-4 pb-12 flex flex-col gap-2 min-h-[160px]"
              >
                <div className="flex items-center justify-between px-1 pb-1">
                  <span className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                    Checklist
                  </span>
                  <span className="text-[11px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                    {completed} done
                  </span>
                </div>

                {projectTasks.length === 0 ? (
                  <div className="py-10 text-center text-[13px] text-[#737373] dark:text-[#85858b]">
                    No tasks in this project yet.
                  </div>
                ) : (
                  projectTasks.map((task) => (
                    <div
                      key={task.id}
                      id={`task-${task.id}`}
                      className={cn(
                        'scroll-mt-20 border px-3.5 py-2.5 rounded-2xl flex items-center gap-3 group transition-colors duration-300',
                        flashTaskId === task.id && 'ring-2 ring-[#5E3A5C]/70 bg-[#5E3A5C]/[0.04] dark:ring-[#A1A19A]/70 dark:bg-[#A1A19A]/[0.06]',
                        task.completed
                          ? 'bg-black/[0.025] dark:bg-white/[0.025] border-black/[0.04] dark:border-white/[0.04] opacity-55'
                          : 'bg-white/70 dark:bg-[#151514]/65 border-black/[0.06] dark:border-white/[0.07] hover:border-[#5E3A5C]/35'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggleTask(task.id, task.completed)}
                        aria-label={task.completed ? 'Mark task incomplete' : 'Mark task complete'}
                        className={cn(
                          'w-5 h-5 rounded-full flex items-center justify-center border transition-colors duration-150 shrink-0 cursor-pointer',
                          task.completed
                            ? 'task-check-pop bg-[#5E3A5C] border-[#5E3A5C] text-[#F3F3EE]'
                            : 'border-black/20 dark:border-white/25 hover:border-[#5E3A5C] text-transparent'
                        )}
                      >
                        <Check size={11} strokeWidth={2.5} />
                      </button>

                      <div className="flex-1 min-w-0">
                        <span
                          className={cn(
                            'block text-[14px] font-medium transition-colors duration-150',
                            task.completed
                              ? 'text-[#737373] dark:text-[#85858b] line-through'
                              : 'text-[#20201F] dark:text-[#F3F3EE]'
                          )}
                        >
                          <LinkedText text={task.title} />
                        </span>
                        {task.description && (
                          <p
                            className={cn(
                              'text-[12px] text-[#686861] dark:text-[#9A9A93] mt-0.5 break-words whitespace-pre-wrap',
                              task.completed && 'line-through'
                            )}
                          >
                            <LinkedText text={task.description} />
                          </p>
                        )}
                        <span className="block text-[11px] text-[#737373] dark:text-[#85858b] mt-1">
                          Added by {resolveUser({ uid: task.createdBy || task.userId })?.displayName || task.createdByName || 'Unknown'}
                          {(task.updatedBy || task.updatedByName) && (
                            <> · {task.completed ? 'Checked' : 'Unchecked'} by {resolveUser({ uid: task.updatedBy })?.displayName || task.updatedByName || 'Unknown'}</>
                          )}
                        </span>
                        {taskCommitmentLinks[task.id]?.status === 'linked' ? (
                          <Link
                            to={`/commitments?project=${encodeURIComponent(task.projectId)}&commitment=${encodeURIComponent(taskCommitmentLinks[task.id].commitment.id)}`}
                            className="mt-2 inline-flex items-center gap-1.5 rounded text-xs font-medium text-[#5E3A5C] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] dark:text-[#D2D2CC] dark:focus-visible:ring-[#A1A19A]"
                          >
                            <Link2 size={13} strokeWidth={1.5} aria-hidden="true" />
                            View commitment
                          </Link>
                        ) : taskCommitmentLinks[task.id]?.status === 'unavailable' ? (
                          <span className="mt-2 block text-xs text-[#686861] dark:text-[#9A9A93]">Commitment unavailable</span>
                        ) : taskCommitmentLinks[task.id]?.status === 'unlinked' ? (
                          <span className="mt-2 block text-xs text-[#686861]/80 dark:text-[#9A9A93]/80">No commitment linked</span>
                        ) : null}
                      </div>

                      {(isLeader || task.userId === user.uid) && (
                        <button
                          type="button"
                          onClick={() => deleteTask(task.id)}
                          aria-label="Delete task"
                          className="p-1.5 rounded-lg text-[#737373] dark:text-[#85858b] hover:text-[#8F2D42] dark:hover:text-[#E5A4B3] opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Trash2 size={14} strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </NotchCard>
            </div>

            {/* Standups & Members */}
            <div className="flex flex-col gap-6">
              <NotchCard
                corner="tr"
                notchWidth={54}
                notchHeight={46}
                notch={
                  <span className="w-9 h-9 rounded-full cut-box flex items-center justify-center text-[11px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                    {recentStandups.length}
                  </span>
                }
                contentClassName="p-5 flex flex-col gap-4"
              >
                <h2 className="text-[14px] font-medium text-[#20201F] dark:text-[#F3F3EE] pr-12">
                  Daily standup
                </h2>

                <input
                  type="text"
                  value={newStandupText}
                  onChange={(e) => setNewStandupText(e.target.value)}
                  onKeyDown={handlePostStandup}
                  maxLength={120}
                  placeholder="Share what you are working on"
                  className="w-full h-9 px-3 rounded-lg text-[13px] bg-[#F7F7F4]/80 dark:bg-[#292926]/80 border border-black/[0.08] dark:border-white/[0.08] text-[#20201F] dark:text-[#F3F3EE] placeholder:text-[#737373] dark:placeholder:text-[#85858b] focus:outline-none focus:border-[#5E3A5C]"
                />

                <div className="flex flex-col gap-3 max-h-[280px] overflow-y-auto pr-1">
                  {recentStandups.length === 0 ? (
                    <p className="text-[13px] text-[#737373] dark:text-[#85858b]">
                      No standups posted in the last 24h.
                    </p>
                  ) : (
                    recentStandups.map((s) => {
                      const author = resolveUser({ uid: s.uid, displayName: s.userName })
                      const tsDate = s.timestamp?.toDate ? s.timestamp.toDate() : null
                      const tsLabel = tsDate
                        ? tsDate.toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Just now'
                      return (
                        <div key={s.id} className="flex gap-2.5">
                          <UserAvatar user={author} size={24} className="mt-0.5" />
                          <div className="flex flex-col min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12px] font-medium text-[#525252] dark:text-[#a1a1a6] truncate">
                                {author?.displayName || s.userName}
                              </span>
                              <span className="text-[11px] font-mono-tabular text-[#686861] dark:text-[#9A9A93] shrink-0">
                                {tsLabel}
                              </span>
                            </div>
                            <p className="text-[13px] text-[#20201F] dark:text-[#F3F3EE] break-words mt-0.5">
                              <LinkedText text={s.text} />
                            </p>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </NotchCard>

              <NotchCard
                corner="tr"
                notchWidth={54}
                notchHeight={46}
                notch={
                  <button
                    type="button"
                    onClick={() => openInviteCard(activeProject)}
                    aria-label="Open shareable invite card"
                    className="w-9 h-9 rounded-full bg-[#5E3A5C] text-[#F3F3EE] flex items-center justify-center hover:bg-[#30242F] transition-colors cursor-pointer"
                  >
                    <Share2 size={14} strokeWidth={1.6} />
                  </button>
                }
                contentClassName="p-5 flex flex-col gap-4"
              >
                <h2 className="text-[14px] font-medium text-[#20201F] dark:text-[#F3F3EE] pr-12">
                  Team members
                </h2>

                <div className="flex flex-col gap-3">
                  {activeProject.members?.map((m, idx) => (
                    <div key={m.email || idx} className="flex flex-col gap-1 group">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-[#20201F] dark:text-[#F3F3EE] truncate">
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
                              className="opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 p-1 text-[#737373] hover:text-[#dc2626] transition-opacity cursor-pointer"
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
                          className="bg-transparent border-0 border-b border-black/[0.08] dark:border-white/[0.08] focus:border-[#5E3A5C] outline-none text-[12px] text-[#525252] dark:text-[#a1a1a6] py-0.5"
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
                    onSubmit={async (e) => {
                      const invited = newMemberEmail.trim()
                      await handleAddMember(e)
                      if (invited) openInviteCard(activeProject, invited)
                    }}
                    className="flex items-center gap-2 pt-3 border-t border-black/[0.08] dark:border-white/[0.08]"
                  >
                    <input
                      type="text"
                      required
                      value={newMemberEmail}
                      onChange={(e) => setNewMemberEmail(e.target.value)}
                      placeholder="Invite by email"
                      className="flex-1 h-9 px-2.5 rounded-lg bg-[#F7F7F4]/80 dark:bg-[#292926]/80 border border-black/[0.08] dark:border-white/[0.08] focus:border-[#5E3A5C] outline-none text-[13px] text-[#20201F] dark:text-[#F3F3EE] placeholder:text-[#737373]"
                    />
                    <Button type="submit" variant="accent" size="icon" className="h-9 w-9 shrink-0" aria-label="Invite member">
                      <Plus size={16} strokeWidth={1.5} />
                    </Button>
                  </form>
                )}
              </NotchCard>
            </div>
          </div>
        </div>

        {toastPortal}
        {isAddTaskOpen &&
          createPortal(
            <div
              className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-label="Add task"
              onKeyDown={(e) => {
                if (e.key === 'Escape') setIsAddTaskOpen(false)
              }}
            >
              <div className="fixed inset-0" onClick={() => setIsAddTaskOpen(false)} />
              <div className="relative z-10 w-full max-w-md rounded-2xl bg-white dark:bg-[#20201F] border border-[#30242F]/15 dark:border-[#A1A19A]/18 shadow-[0_20px_48px_-12px_rgba(0,0,0,0.35)] p-6 flex flex-col gap-4">
                <div>
                  <h2 className="text-[17px] font-semibold text-[#20201F] dark:text-[#F3F3EE]">
                    New task
                  </h2>
                  <p className="text-[12px] text-[#686861] dark:text-[#9A9A93] mt-0.5">
                    Add a heading and optional details or links.
                  </p>
                </div>

                <form onSubmit={handleAddTask} className="flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="new-task-heading" className="text-[13px] font-medium text-[#585853] dark:text-[#9A9A93]">
                      Task heading
                    </label>
                    <input
                      id="new-task-heading"
                      type="text"
                      autoFocus
                      required
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder="e.g. Raise PR for Mercury"
                      className="h-10 px-3 rounded-lg text-[14px] bg-[#F3F3EE]/70 dark:bg-[#292926] border border-[#30242F]/15 dark:border-[#A1A19A]/15 text-[#20201F] dark:text-[#F3F3EE] placeholder:text-[#686861] dark:placeholder:text-[#9A9A93] focus:outline-none focus:border-[#5E3A5C]"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="new-task-desc" className="text-[13px] font-medium text-[#585853] dark:text-[#9A9A93]">
                      Task description
                    </label>
                    <textarea
                      id="new-task-desc"
                      rows={3}
                      value={newTaskDescription}
                      onChange={(e) => setNewTaskDescription(e.target.value)}
                      placeholder="Add context, steps, or paste a link"
                      className="p-3 rounded-lg text-[13px] bg-[#F3F3EE]/70 dark:bg-[#292926] border border-[#30242F]/15 dark:border-[#A1A19A]/15 text-[#20201F] dark:text-[#F3F3EE] placeholder:text-[#686861] dark:placeholder:text-[#9A9A93] focus:outline-none focus:border-[#5E3A5C] resize-none"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setIsAddTaskOpen(false)}
                      disabled={addingTask}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant="accent"
                      disabled={!newTaskTitle.trim() || addingTask}
                    >
                      <Plus size={15} strokeWidth={1.6} />
                      <span>{addingTask ? 'Adding…' : 'Add task'}</span>
                    </Button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )}
        <InviteCardModal
          isOpen={!!inviteModalData}
          onClose={() => setInviteModalData(null)}
          projectTitle={inviteModalData?.projectTitle}
          hostName={inviteModalData?.hostName}
          role={inviteModalData?.role}
          joinCode={inviteModalData?.joinCode}
          inviteEmail={inviteModalData?.inviteEmail}
        />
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
  const visibleActivities = activities.filter((act) =>
    act.projectId ? myProjectIds.has(act.projectId) : act.userId === user?.uid
  )

  const healthCounts = {
    on_track: projects.filter((p) => (p.healthStatus || 'on_track') === 'on_track').length,
    review: projects.filter((p) => p.healthStatus === 'review').length,
    blocked: projects.filter((p) => p.healthStatus === 'blocked').length,
  }

  return (
    <div className="relative">
      <div className="relative z-10 flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] leading-[1.15] text-[#20201F] dark:text-[#F3F3EE]">
            Projects
          </h1>
          <span className="text-[12px] font-mono-tabular text-[#525252] dark:text-[#a1a1a6]">
            {projects.length} {projects.length === 1 ? 'workspace' : 'workspaces'}
          </span>
        </div>

        {/* Mobile Compact Summary Strip */}
        <div className="grid grid-cols-3 gap-2.5 xl:hidden">
          {[
            { label: 'Active', value: projects.length },
            { label: 'Open', value: openCount },
            { label: 'Done', value: completedCount },
          ].map((stat) => (
            <div
              key={stat.label}
              className="cut-box rounded-[18px] px-3 py-2.5 flex flex-col gap-1"
            >
              <span className="text-[12px] text-[#525252] dark:text-[#a1a1a6]">{stat.label}</span>
              <span className="text-[20px] font-medium font-mono-tabular leading-none text-[#20201F] dark:text-[#F3F3EE]">
                {stat.value}
              </span>
            </div>
          ))}
        </div>

        {/* Sculpted Bento Frame */}
        <div className="md:cut-frame rounded-[22px] md:rounded-[28px] p-0 md:p-4 grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4">
          {/* Main Left Panel: Transparent stage so Herbarium matrix backdrop shows through */}
          <div className="rounded-[22px] p-4 sm:p-6 flex flex-col bg-transparent border border-black/[0.08] dark:border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <div className="flex items-center justify-between mb-4 sm:mb-6">
              <span className="text-[14px] font-medium text-[#20201F] dark:text-[#F3F3EE]">
                Workspaces
              </span>
              <span className="text-[12px] text-[#525252] dark:text-[#a1a1a6]">
                Click + or select a folder
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-8 sm:gap-y-10 justify-items-center py-2">
              <GlassFolder
                label="New project"
                meta="Create workspace"
                tone={theme === 'dark' ? 'dark' : 'light'}
                art="none"
                action="add"
                width={272}
                appear={false}
                files={[{ name: 'Click + to create', meta: 'Project' }]}
                onAdd={() => {
                  setIsCreateModalOpen(true)
                }}
                onFileSelect={() => setIsCreateModalOpen(true)}
              />

              {projects.map((p, index) => {
                const artPreset = FOLDER_ARTS[index % FOLDER_ARTS.length]
                const { progress, completed, total } = getProjectStats(p.id)
                const projectTasks = tasksByProject.get(p.id) || []
                const isLeader = user.uid === p.leaderId
                const folderFiles =
                  projectTasks.length > 0
                    ? projectTasks.slice(0, 4).map((t) => ({
                        name: t.title,
                        meta: t.completed ? 'Done' : 'Open',
                      }))
                    : [{ name: 'No tasks yet', meta: STATUS_META[p.healthStatus]?.label || 'On track' }]

                const menuItems = [
                  { label: 'Open workspace', onSelect: () => setSelectedProjectId(p.id) },
                  { label: 'Copy join link', onSelect: () => handleCopyJoinLink(p.id) },
                  ...(isLeader
                    ? [
                        {
                          label: 'Delete project',
                          danger: true,
                          onSelect: () => handleDeleteProject(p.id, p.title),
                        },
                      ]
                    : []),
                ]

                return (
                  <GlassFolder
                    key={p.id}
                    label={p.title}
                    meta={total === 0 ? 'No tasks' : `${completed}/${total} tasks · ${progress}%`}
                    tone={theme === 'dark' ? 'dark' : 'light'}
                    art={artPreset}
                    seed={(index + 1) * 7}
                    action="more"
                    width={272}
                    appear={false}
                    files={folderFiles}
                    menu={menuItems}
                    onFileSelect={() => setSelectedProjectId(p.id)}
                  />
                )
              })}
            </div>
          </div>

          {/* Right Bento Column */}
          <div className="flex flex-col gap-4">
            {/* Stacked Stats with concave corner notch (desktop) */}
            <NotchCard
              className="hidden xl:block"
              notchWidth={54}
              notchHeight={46}
              notch={
                <span className="w-9 h-9 rounded-full cut-box flex items-center justify-center text-[11px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                  {projects.length}
                </span>
              }
              contentClassName="p-5 flex flex-col gap-3"
            >
              <div className="flex items-center justify-between pr-12">
                <span className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                  Summary
                </span>
              </div>
              <div className="grid grid-cols-3 xl:grid-cols-1 gap-2.5">
                {[
                  { label: 'Active projects', value: projects.length },
                  { label: 'Open tasks', value: openCount },
                  { label: 'Completed', value: completedCount },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-[14px] px-3.5 py-2.5 bg-white/60 dark:bg-[#151514]/60 border border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2"
                  >
                    <span className="text-[13px] text-[#525252] dark:text-[#a1a1a6] truncate">
                      {stat.label}
                    </span>
                    <span className="text-[18px] font-medium font-mono-tabular text-[#20201F] dark:text-[#F3F3EE]">
                      {stat.value}
                    </span>
                  </div>
                ))}
              </div>
            </NotchCard>

            {/* Health Breakdown with concave corner notch */}
            <NotchCard
              notchWidth={54}
              notchHeight={46}
              notch={
                <span className="w-9 h-9 rounded-full cut-box flex items-center justify-center">
                  <span className="w-2 h-2 rounded-full bg-[#16a34a] dark:bg-[#4cc38a]" />
                </span>
              }
              contentClassName="p-5 flex flex-col gap-3"
            >
              <span className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6] pr-12">
                Project health
              </span>
              <div className="flex flex-col gap-2">
                {Object.entries(STATUS_META).map(([key, meta]) => (
                  <div
                    key={key}
                    className="rounded-[14px] px-3.5 py-2 bg-white/60 dark:bg-[#151514]/60 border border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-2 text-[13px] text-[#20201F] dark:text-[#F3F3EE]">
                      <span className={cn('w-1.5 h-1.5 rounded-full', meta.dot)} />
                      <span>{meta.label}</span>
                    </span>
                    <span className="text-[13px] font-mono-tabular text-[#525252] dark:text-[#a1a1a6]">
                      {healthCounts[key]}
                    </span>
                  </div>
                ))}
              </div>
            </NotchCard>

            {/* Recent Activity with concave corner notch */}
            <NotchCard
              className="flex-1"
              notchWidth={54}
              notchHeight={46}
              notch={
                <button
                  type="button"
                  onClick={() => setIsActivityExpanded((prev) => !prev)}
                  aria-label="Toggle recent activity"
                  className="w-9 h-9 rounded-full cut-box flex items-center justify-center text-[#737373] dark:text-[#85858b] hover:text-[#20201F] dark:hover:text-[#F3F3EE] cursor-pointer"
                >
                  {isActivityExpanded ? (
                    <ChevronUp size={15} strokeWidth={1.5} />
                  ) : (
                    <ChevronDown size={15} strokeWidth={1.5} />
                  )}
                </button>
              }
              contentClassName="p-5 h-full flex flex-col min-h-[200px]"
            >
              <button
                type="button"
                onClick={() => setIsActivityExpanded((prev) => !prev)}
                className="w-full flex items-center justify-between text-left cursor-pointer mb-2 pr-12"
              >
                <span className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                  Recent activity
                </span>
              </button>

              <div className="flex flex-col divide-y divide-black/[0.06] dark:divide-white/[0.06] overflow-y-auto max-h-[220px]">
                {visibleActivities.length === 0 ? (
                  <p className="text-[13px] text-[#737373] dark:text-[#85858b] py-3">
                    No recent activity.
                  </p>
                ) : (
                  visibleActivities.slice(0, isActivityExpanded ? 10 : 4).map((act) => (
                    <div key={act.id} className="flex items-center gap-2.5 py-2">
                      <div className="w-6 h-6 rounded-md bg-[#ECECE8] dark:bg-[#292926] text-[10px] font-medium text-[#525252] dark:text-[#a1a1a6] flex items-center justify-center shrink-0">
                        {act.userName?.substring(0, 2).toUpperCase() || 'U'}
                      </div>
                      <div className="flex-1 min-w-0 text-[12px] truncate">
                        <span className="font-medium text-[#20201F] dark:text-[#F3F3EE]">
                          {act.userName}
                        </span>
                        <span className="text-[#525252] dark:text-[#a1a1a6]"> {act.action} </span>
                        <span className="font-medium text-[#20201F] dark:text-[#F3F3EE]">
                          {act.target}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono-tabular text-[#737373] dark:text-[#85858b] shrink-0">
                        {formatActivityTime(act.timestamp)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </NotchCard>
          </div>
        </div>

      {isCreateModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/50"
            role="dialog"
            aria-modal="true"
          >
            <div className="fixed inset-0" onClick={() => setIsCreateModalOpen(false)} />
            <form
              onSubmit={handleCreateProject}
              className="relative cut-box rounded-[22px] w-full max-w-sm p-6 flex flex-col gap-4"
            >
              <div>
                <h2 className="text-[16px] font-semibold text-[#20201F] dark:text-[#F3F3EE]">
                  New project
                </h2>
                <p className="text-[13px] text-[#525252] dark:text-[#a1a1a6] mt-1">
                  Name your project folder to start adding tasks and inviting teammates.
                </p>
              </div>
              <input
                type="text"
                autoFocus
                required
                value={newProjectTitle}
                onChange={(e) => setNewProjectTitle(e.target.value)}
                placeholder="Project name"
                className="h-10 px-3 rounded-lg text-[14px] bg-[#F7F7F4] dark:bg-[#292926] border border-black/[0.08] dark:border-white/[0.08] text-[#20201F] dark:text-[#F3F3EE] placeholder:text-[#737373] focus:outline-none focus:border-[#2563eb]"
              />
              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setIsCreateModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="accent" disabled={!newProjectTitle.trim()}>
                  Create project
                </Button>
              </div>
            </form>
          </div>,
          document.body
        )}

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
    </div>
  )
}
