import { useState, useEffect } from 'react'
import { db } from '../lib/firebase'
import {
  collection,
  query,
  onSnapshot,
  addDoc,
  deleteDoc,
  serverTimestamp,
  doc,
  updateDoc,
  arrayUnion,
} from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { Trash2 } from 'lucide-react'
import { Button } from '../components/ui/button'

export default function TeamPage() {
  const { user } = useAuth()
  const [members, setMembers] = useState([])
  const [inviteEmail, setInviteEmail] = useState('')
  const [projects, setProjects] = useState([])
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [feedback, setFeedback] = useState(null)

  useEffect(() => {
    if (!user) return

    const unsubMem = onSnapshot(query(collection(db, 'workspace_members')), (snapshot) => {
      const membersData = []
      snapshot.forEach((d) => {
        if (d.data().workspaceId === user.uid || d.data().userId === user.uid) {
          membersData.push({ id: d.id, ...d.data() })
        }
      })
      membersData.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0
        return timeA - timeB
      })
      setMembers(membersData)
    })

    const unsubProj = onSnapshot(query(collection(db, 'projects')), (snapshot) => {
      const projData = []
      snapshot.forEach((d) => {
        if (d.data().leaderId === user.uid) {
          projData.push({ id: d.id, ...d.data() })
        }
      })
      setProjects(projData)
    })

    return () => {
      unsubMem()
      unsubProj()
    }
  }, [user])

  const handleInvite = async (e) => {
    e.preventDefault()
    const email = inviteEmail.trim().toLowerCase()
    if (!email) return
    setFeedback(null)

    const alreadyInWorkspace = members.some((m) => m.email?.toLowerCase() === email)

    try {
      if (!alreadyInWorkspace) {
        await addDoc(collection(db, 'workspace_members'), {
          email,
          role: 'Member',
          status: 'Pending',
          workspaceId: user.uid,
          createdAt: serverTimestamp(),
        })
      }

      if (selectedProjectId) {
        const targetProj = projects.find((p) => p.id === selectedProjectId)
        const alreadyInProject = targetProj?.members?.some(
          (m) => m.email?.toLowerCase() === email
        )
        if (!alreadyInProject) {
          await updateDoc(doc(db, 'projects', selectedProjectId), {
            members: arrayUnion({
              email,
              designation: 'Member',
              uid: `pending_${email}`,
            }),
          })
        }
      }

      setInviteEmail('')
      setFeedback({ type: 'success', text: `Invited ${email}.` })
    } catch (error) {
      console.error('Error inviting member:', error)
      setFeedback({ type: 'error', text: 'Failed to invite member.' })
    }
  }

  const handleRemoveWorkspaceMember = async (id) => {
    try {
      await deleteDoc(doc(db, 'workspace_members', id))
    } catch (error) {
      console.error('Error removing member:', error)
    }
  }

  return (
    <div className="max-w-3xl flex flex-col gap-6">
      <h1 className="text-[28px] font-semibold tracking-[-0.02em] leading-[1.15] text-[#171717] dark:text-[#ededed]">
        Team
      </h1>

      {/* Invite Card */}
      <div className="bg-white dark:bg-[#19191b] rounded-xl p-6 border border-black/[0.08] dark:border-white/[0.08]">
        <h2 className="text-[16px] font-medium text-[#171717] dark:text-[#ededed] mb-4">
          Invite member
        </h2>
        <form onSubmit={handleInvite} className="grid grid-cols-1 md:grid-cols-[1fr_200px_auto] gap-3 items-end">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="invite-email" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
              Email
            </label>
            <input
              id="invite-email"
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="colleague@company.com"
              autoComplete="off"
              className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] focus:outline-none focus:border-[#2563eb]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="invite-project" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
              Project (optional)
            </label>
            <select
              id="invite-project"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] focus:outline-none focus:border-[#2563eb] cursor-pointer"
            >
              <option value="">None</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          <Button type="submit" variant="accent" disabled={!inviteEmail.trim()} className="h-10 px-5">
            Invite
          </Button>
        </form>

        {feedback && (
          <p
            className={
              feedback.type === 'error'
                ? 'text-[13px] text-[#dc2626] dark:text-[#e5484d] mt-3'
                : 'text-[13px] text-[#16a34a] dark:text-[#4cc38a] mt-3'
            }
          >
            {feedback.text}
          </p>
        )}
      </div>

      {/* Team Members List */}
      <div className="bg-white dark:bg-[#19191b] rounded-xl border border-black/[0.08] dark:border-white/[0.08] overflow-hidden">
        <div className="px-6 py-4 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between">
          <h2 className="text-[15px] font-medium text-[#171717] dark:text-[#ededed]">
            Workspace members
          </h2>
          <span className="text-[12px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
            {members.length}
          </span>
        </div>

        <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
          {members.length === 0 ? (
            <div className="px-6 py-10 text-center text-[13px] text-[#737373] dark:text-[#85858b]">
              No workspace members invited yet.
            </div>
          ) : (
            members.map((member) => (
              <div
                key={member.id}
                className="px-6 py-3.5 flex items-center justify-between gap-4 group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-[#f4f4f5] dark:bg-[#232325] text-[#525252] dark:text-[#a1a1a6] text-[12px] font-medium shrink-0">
                    {(member.name || member.email || 'U').charAt(0).toUpperCase()}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[14px] font-medium text-[#171717] dark:text-[#ededed] truncate">
                      {member.name || (member.email ? member.email.split('@')[0] : 'Unknown')}
                    </span>
                    <span className="text-[12px] text-[#737373] dark:text-[#85858b] truncate">
                      {member.email}
                      {member.status === 'Pending' ? ' · Pending' : ''}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-[12px] text-[#525252] dark:text-[#a1a1a6]">
                    {member.role || 'Member'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveWorkspaceMember(member.id)}
                    aria-label="Remove member"
                    className="p-1.5 rounded-md text-[#737373] hover:text-[#dc2626] dark:hover:text-[#e5484d] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                  >
                    <Trash2 size={15} strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
