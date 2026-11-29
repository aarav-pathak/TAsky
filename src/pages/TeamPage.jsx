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
import { useUserProfiles } from '../hooks/useUserProfiles'
import { Share2, Trash2, Users } from 'lucide-react'
import { Button } from '../components/ui/button'
import { Select } from '../components/ui/select'
import InviteCardModal from '../components/InviteCardModal'
import { NotchCard, UserAvatar } from '../design'
import { cn } from '../lib/utils'

const generateJoinCode = () => crypto.randomUUID().slice(0, 6).toUpperCase()

export default function TeamPage() {
  const { user, profile } = useAuth()
  const { resolveUser } = useUserProfiles(Boolean(user))
  const [members, setMembers] = useState([])
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState('Collaborator')
  const [inviting, setInviting] = useState(false)
  const [projects, setProjects] = useState([])
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [inviteModalData, setInviteModalData] = useState(null)
  const [hoveredMember, setHoveredMember] = useState(null)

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

    return () => {
      unsubMem()
      unsubProj()
    }
  }, [user])

  const selectedProject = projects.find((p) => p.id === selectedProjectId) || null
  const projectMembers = selectedProject?.members || []

  const openInviteCard = async (email = '', role = '') => {
    const targetProj = selectedProject || projects[0]
    let joinCode = targetProj?.joinCode || ''
    if (targetProj && !joinCode) {
      joinCode = generateJoinCode()
      try {
        await updateDoc(doc(db, 'projects', targetProj.id), { joinCode })
      } catch (err) {
        console.error(err)
      }
    }
    const isHost = targetProj ? targetProj.leaderId === user?.uid : true
    const defaultRole = email
      ? inviteRole || 'Collaborator'
      : isHost
        ? 'Collaborator'
        : 'Team Member'

    setInviteModalData({
      projectTitle: targetProj?.title || 'TaskFlow Workspace',
      hostName: profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Workspace Lead',
      role: role || defaultRole,
      joinCode,
      inviteEmail: email,
    })
  }

  const handleInvite = async (e) => {
    e.preventDefault()
    if (inviting) return
    const email = inviteEmail.trim().toLowerCase()
    if (!email) return
    setInviting(true)
    setFeedback(null)

    const assignedRole = inviteRole.trim() || 'Collaborator'
    const alreadyInWorkspace = members.some((m) => m.email?.toLowerCase() === email)

    try {
      if (!alreadyInWorkspace) {
        await addDoc(collection(db, 'workspace_members'), {
          email,
          role: assignedRole,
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
              designation: assignedRole,
              uid: `pending_${email}`,
            }),
          })
        }
      }

      setInviteEmail('')
      setFeedback({ type: 'success', text: `Invited ${email} as ${assignedRole}.` })
      await openInviteCard(email, assignedRole)
    } catch (error) {
      console.error('Error inviting member:', error)
      setFeedback({ type: 'error', text: 'Failed to invite member.' })
    } finally {
      setInviting(false)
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
    <div className="max-w-5xl flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] leading-[1.15] text-[#171717] dark:text-[#ededed]">
            Team
          </h1>
          <p className="text-[13px] text-[#737373] dark:text-[#85858b] mt-1">
            Invite collaborators and inspect project rosters.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => openInviteCard()}
          className="h-9 rounded-full px-4 gap-1.5"
        >
          <Share2 size={14} strokeWidth={1.6} />
          <span>Share invite card</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-5 items-start">
        <div className="flex flex-col gap-5">
          {/* Invite Card */}
          <NotchCard
            corner="tr"
            notchWidth={54}
            notchHeight={46}
            notch={
              <span
                className="w-9 h-9 rounded-full cut-box flex items-center justify-center text-[#737373] dark:text-[#85858b]"
                aria-hidden="true"
              >
                <Users size={15} strokeWidth={1.5} />
              </span>
            }
            contentClassName="grain-surface p-6"
          >
            <h2 className="text-[16px] font-medium text-[#171717] dark:text-[#ededed] mb-4 pr-14">
              Invite member
            </h2>
            <form onSubmit={handleInvite} className="flex flex-col gap-3.5">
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
                  className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa]/80 dark:bg-[#232325]/80 border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] focus:outline-none focus:border-[#235347]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="invite-role" className="text-[13px] font-medium text-[#525252] dark:text-[#94A89E]">
                  Role
                </label>
                <Select
                  id="invite-role"
                  value={inviteRole}
                  onChange={setInviteRole}
                  ariaLabel="Invited role"
                  className="h-10 w-full"
                  options={[
                    { value: 'Collaborator', label: 'Collaborator' },
                    { value: 'Engineering', label: 'Engineering' },
                    { value: 'Design', label: 'Design' },
                    { value: 'Product', label: 'Product' },
                    { value: 'Project Lead', label: 'Project Lead' },
                  ]}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="invite-project" className="text-[13px] font-medium text-[#525252] dark:text-[#94A89E]">
                  Project (optional)
                </label>
                <Select
                  id="invite-project"
                  value={selectedProjectId}
                  onChange={(val) => {
                    setSelectedProjectId(val)
                    setHoveredMember(null)
                  }}
                  ariaLabel="Project"
                  className="h-10 w-full"
                  options={[
                    { value: '', label: 'Workspace general' },
                    ...projects.map((p) => ({ value: p.id, label: p.title })),
                  ]}
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <Button type="submit" variant="accent" disabled={!inviteEmail.trim() || inviting} className="flex-1 h-10">
                  {inviting ? 'Inviting…' : 'Invite & generate card'}
                </Button>
              </div>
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
          </NotchCard>

          {/* Hover / Active Member Detail Card */}
          {hoveredMember && (
            <NotchCard
              corner="tr"
              notchWidth={92}
              notchHeight={40}
              notch={
                <span
                  className={cn(
                    'px-2.5 h-7 rounded-full text-[11px] font-mono-tabular flex items-center justify-center border',
                    hoveredMember.status === 'Pending'
                      ? 'bg-[#d97706]/12 border-[#d97706]/25 text-[#d97706] dark:text-[#f59e0b]'
                      : 'bg-[#235347]/15 border-[#235347]/30 text-[#163832] dark:text-[#DAF1DE]'
                  )}
                >
                  {hoveredMember.status}
                </span>
              }
              contentClassName="grain-surface p-4 flex items-center gap-3.5"
            >
              <UserAvatar
                user={hoveredMember.resolvedUser || (hoveredMember.isSelf ? { ...user, photoURL: profile?.photoURL || user?.photoURL } : { email: hoveredMember.email, displayName: hoveredMember.name })}
                size={42}
              />
              <div className="min-w-0 flex-1 pr-20">
                <div className="text-[14px] font-medium text-[#171717] dark:text-[#ededed] truncate">
                  {hoveredMember.name}
                </div>
                <div className="text-[12px] text-[#737373] dark:text-[#85858b] truncate">
                  {hoveredMember.email}
                </div>
                <div className="flex items-center gap-2 mt-1.5 text-[11px] font-mono-tabular text-[#525252] dark:text-[#a1a1a6]">
                  <span className="truncate">{hoveredMember.project}</span>
                  <span>·</span>
                  <span className="text-[#163832] dark:text-[#8EB69B] truncate">
                    {hoveredMember.role}
                  </span>
                </div>
              </div>
            </NotchCard>
          )}
        </div>

        <div className="flex flex-col gap-5">
          {/* Selected Project Folder with Fanned Member Cards */}
          {selectedProject && (
            <div className="relative pt-12">
              {/* Fanned Member Cards peeking from folder */}
              <div className="absolute top-0 inset-x-4 flex items-end justify-center gap-2 pointer-events-none">
                {projectMembers.slice(0, 3).map((m, idx) => {
                  const rot = idx === 0 ? '-rotate-6 translate-y-2' : idx === 2 ? 'rotate-6 translate-y-2' : 'z-10'
                  const label = m.email?.split('@')[0] || 'Member'
                  const isPending = !m.uid || m.uid.startsWith('pending_')
                  return (
                    <div
                      key={m.email || idx}
                      className={cn(
                        'w-24 sm:w-28 h-20 rounded-t-2xl cut-box grain-surface p-2.5 flex flex-col justify-between shadow-sm transition-transform',
                        rot
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="w-5 h-5 rounded-full bg-[#235347] text-[#DAF1DE] text-[10px] font-medium flex items-center justify-center">
                          {label.charAt(0).toUpperCase()}
                        </span>
                        <span className="text-[9px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                          {isPending ? 'Pending' : 'Joined'}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-[#171717] dark:text-[#ededed] truncate">
                        {label}
                      </span>
                    </div>
                  )
                })}
              </div>

              {/* Front Frosted Folder */}
              <NotchCard
                corner="br"
                notchWidth={selectedProject.leaderId === user?.uid ? 56 : 0}
                notchHeight={selectedProject.leaderId === user?.uid ? 50 : 0}
                notch={
                  selectedProject.leaderId === user?.uid ? (
                    <button
                      type="button"
                      onClick={() => openInviteCard()}
                      aria-label="Share project invite card"
                      className="w-10 h-10 rounded-full bg-[#2D6A4F] text-[#F1F5F2] flex items-center justify-center hover:bg-[#1B4335] transition-colors cursor-pointer"
                    >
                      <Share2 size={15} strokeWidth={1.6} />
                    </button>
                  ) : null
                }
                contentClassName="grain-surface relative z-10 overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-mono-tabular text-[#235347] dark:text-[#8EB69B]">
                      Project folder
                    </div>
                    <h3 className="text-[16px] font-semibold text-[#171717] dark:text-[#ededed]">
                      {selectedProject.title}
                    </h3>
                  </div>
                  <span className="text-[12px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                    {projectMembers.length} {projectMembers.length === 1 ? 'member' : 'members'}
                  </span>
                </div>

                <div className="p-3 pr-14 flex flex-col gap-1.5">
                  {projectMembers.length === 0 ? (
                    <p className="text-[13px] text-[#737373] dark:text-[#85858b] px-2 py-3">
                      No members in this project yet.
                    </p>
                  ) : (
                    projectMembers.map((m, idx) => {
                      const isPending = !m.uid || m.uid.startsWith('pending_')
                      const resolved = resolveUser(m)
                      const name = resolved?.displayName || m.email?.split('@')[0] || 'Member'
                      const detail = {
                        name,
                        email: m.email,
                        initial: name.charAt(0).toUpperCase(),
                        project: selectedProject.title,
                        role: m.designation || 'Collaborator',
                        status: isPending ? 'Pending' : 'Joined',
                        isSelf: m.uid === user?.uid,
                        resolvedUser: resolved,
                      }
                      return (
                        <div
                          key={m.email || idx}
                          tabIndex={0}
                          onMouseEnter={() => setHoveredMember(detail)}
                          onFocus={() => setHoveredMember(detail)}
                          onClick={() => setHoveredMember(detail)}
                          className="px-3 py-2 rounded-xl bg-white/55 dark:bg-[#141415]/55 border border-black/[0.05] dark:border-white/[0.06] hover:border-[#2D6A4F]/45 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <UserAvatar
                              user={detail.isSelf ? { ...user, photoURL: profile?.photoURL || user?.photoURL } : resolved}
                              size={26}
                            />
                            <div className="min-w-0">
                              <div className="text-[13px] font-medium text-[#171717] dark:text-[#ededed] truncate">
                                {m.email}
                              </div>
                              <div className="text-[11px] text-[#737373] dark:text-[#85858b] truncate">
                                {detail.role}
                              </div>
                            </div>
                          </div>
                          <span className="text-[11px] font-mono-tabular text-[#737373] dark:text-[#85858b] shrink-0">
                            {detail.status}
                          </span>
                        </div>
                      )
                    })
                  )}
                </div>
              </NotchCard>
            </div>
          )}

          {/* Team Members List */}
          <NotchCard
            corner="br"
            notchWidth={54}
            notchHeight={46}
            notch={
              <span className="w-9 h-9 rounded-full cut-box flex items-center justify-center text-[12px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                {members.length}
              </span>
            }
            contentClassName="grain-surface overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between">
              <h2 className="text-[15px] font-medium text-[#171717] dark:text-[#ededed]">
                Workspace members
              </h2>
            </div>

            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
              {members.length === 0 ? (
                <div className="px-6 py-12 text-center text-[13px] text-[#737373] dark:text-[#85858b]">
                  No workspace members invited yet.
                </div>
              ) : (
                members.map((member) => {
                  const resolved = resolveUser({ email: member.email, displayName: member.name })
                  const name = resolved?.displayName || member.name || (member.email ? member.email.split('@')[0] : 'Unknown')
                  const detail = {
                    name,
                    email: member.email || '',
                    initial: name.charAt(0).toUpperCase(),
                    project: selectedProject?.title || 'TaskFlow Workspace',
                    role: member.role || 'Collaborator',
                    status: member.status === 'Pending' ? 'Pending' : 'Joined',
                    isSelf: member.email?.toLowerCase() === user?.email?.toLowerCase(),
                    resolvedUser: resolved,
                  }
                  return (
                    <div
                      key={member.id}
                      onMouseEnter={() => setHoveredMember(detail)}
                      onClick={() => setHoveredMember(detail)}
                      className="px-6 py-3.5 flex items-center justify-between gap-4 group hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar user={resolved} size={36} />
                        <div className="flex flex-col min-w-0">
                          <span className="text-[14px] font-medium text-[#171717] dark:text-[#ededed] truncate">
                            {name}
                          </span>
                          <span className="text-[12px] text-[#737373] dark:text-[#85858b] truncate">
                            {member.email}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pr-8 sm:pr-6">
                        <span className="px-2.5 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[11px] font-mono-tabular text-[#525252] dark:text-[#a1a1a6]">
                          {member.status === 'Pending' ? 'Pending' : member.role || 'Member'}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            openInviteCard(member.email || '', member.role || 'Collaborator')
                          }}
                          aria-label="Share invite card"
                          className="p-1.5 rounded-md text-[#737373] hover:text-[#2D6A4F] dark:hover:text-[#95D5B2] opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Share2 size={14} strokeWidth={1.5} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleRemoveWorkspaceMember(member.id)
                          }}
                          aria-label="Remove member"
                          className="p-1.5 rounded-md text-[#737373] hover:text-[#dc2626] dark:hover:text-[#e5484d] opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Trash2 size={14} strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </NotchCard>
        </div>
      </div>

      <InviteCardModal
        isOpen={!!inviteModalData}
        onClose={() => setInviteModalData(null)}
        projectTitle={inviteModalData?.projectTitle}
        hostName={inviteModalData?.hostName}
        role={inviteModalData?.role}
        joinCode={inviteModalData?.joinCode}
        inviteEmail={inviteModalData?.inviteEmail}
      />
    </div>
  )
}
