import { useState, useEffect } from 'react'
import { db } from '../lib/firebase'
import { collection, query, onSnapshot, addDoc, serverTimestamp, doc, updateDoc, arrayUnion } from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { Plus, Folder } from 'lucide-react'
import FloatingActionMenu from '../components/ui/floating-action-menu'
import { cn } from '../lib/utils'

export default function TeamPage() {
  const { user } = useAuth()
  const [members, setMembers] = useState([])
  const [inviteEmail, setInviteEmail] = useState('')
  const [projects, setProjects] = useState([])
  const [selectedProjectId, setSelectedProjectId] = useState('')

  useEffect(() => {
    if (!user) return

    const qMem = query(collection(db, 'workspace_members'))
    const unsubMem = onSnapshot(qMem, (snapshot) => {
      const membersData = []
      snapshot.forEach((doc) => {
        if (doc.data().workspaceId === user.uid || doc.data().userId === user.uid) {
          membersData.push({ id: doc.id, ...doc.data() })
        }
      })
      
      membersData.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0
        return timeA - timeB
      })

      setMembers(membersData)
    })

    // Fetch user's projects
    const qProj = query(collection(db, 'projects'))
    const unsubProj = onSnapshot(qProj, (snapshot) => {
      const projData = []
      snapshot.forEach(d => {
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

  // Automatically add the current user as the Leader if not present in list
  // For UI representation in this simple implementation
  const displayMembers = [
    {
      id: 'current-user',
      email: user?.email,
      name: user?.displayName || user?.email?.split('@')[0],
      role: 'Leader',
      status: 'Active'
    },
    ...members
  ]

  const handleInvite = async (e) => {
    e.preventDefault()
    if (!inviteEmail.trim()) return

    try {
      // 1. Add to workspace
      await addDoc(collection(db, 'workspace_members'), {
        email: inviteEmail.trim(),
        role: 'Member',
        status: 'Pending',
        workspaceId: user.uid,
        createdAt: serverTimestamp()
      })

      // 2. Add to project if selected
      if (selectedProjectId) {
        const projRef = doc(db, 'projects', selectedProjectId)
        await updateDoc(projRef, {
          members: arrayUnion({
            email: inviteEmail.trim(),
            designation: 'Member',
            uid: null // Will be updated when they join
          })
        })
      }

      setInviteEmail('')
      setSelectedProjectId('')
    } catch (error) {
      console.error("Error inviting member: ", error)
    }
  }

  const getInitials = (nameOrEmail) => {
    if (!nameOrEmail) return 'U'
    return nameOrEmail.charAt(0).toUpperCase()
  }

  return (
    <div className="w-full h-full bg-steel-50 dark:bg-steel-900 flex flex-col items-center pt-8 transition-colors">
      <div className="w-full max-w-2xl px-4 flex flex-col gap-8">
        
        <div className="bg-white dark:bg-steel-800 rounded-lg p-6 border border-steel-200 dark:border-steel-700 shadow-sm transition-colors">
          <h2 className="text-lg font-semibold text-steel-800 dark:text-steel-100 mb-4 transition-colors">Invite Member</h2>
          <form onSubmit={handleInvite} className="flex flex-col gap-6">
            <div className="flex flex-col md:flex-row gap-4 items-end">
              <div className="flex-1 flex flex-col pt-1">
                <label className="text-[10px] font-bold uppercase tracking-widest text-steel-400 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="colleague@example.com"
                  className="w-full bg-transparent border-0 border-b border-steel-300 dark:border-steel-600 focus:border-steel-800 dark:focus:border-steel-300 focus:ring-0 outline-none text-steel-800 dark:text-steel-50 placeholder:text-steel-400 py-2 text-sm transition-colors"
                  autoComplete="off"
                />
              </div>

              <div className="flex-1 flex flex-col pt-1">
                <label className="text-[10px] font-bold uppercase tracking-widest text-steel-400 mb-1">Assign to Project (Optional)</label>
                <div className="flex items-center justify-between border-b border-steel-300 dark:border-steel-600 py-2">
                  <span className="text-sm text-steel-600 dark:text-steel-300 truncate max-w-[200px]">
                    {selectedProjectId ? projects.find(p => p.id === selectedProjectId)?.title : "Select a project..."}
                  </span>
                  <FloatingActionMenu
                    className="relative bottom-auto right-auto"
                    direction="down"
                    icon={Folder}
                    options={[
                      { label: "No Project", onClick: () => setSelectedProjectId('') },
                      ...projects.map(p => ({
                        label: p.title,
                        onClick: () => setSelectedProjectId(p.id)
                      }))
                    ]}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={!inviteEmail.trim()}
                className="bg-steel-800 dark:bg-steel-200 text-white dark:text-steel-900 px-8 py-2.5 rounded-md text-sm font-medium hover:bg-steel-700 dark:hover:bg-steel-300 disabled:opacity-50 transition-colors shrink-0"
              >
                Invite
              </button>
            </div>
          </form>
        </div>

        {/* Team List UI */}
        <div className="flex flex-col bg-white dark:bg-steel-800 rounded-lg border border-steel-200 dark:border-steel-700 shadow-sm overflow-hidden transition-colors">
          <div className="px-6 py-4 border-b border-steel-200 dark:border-steel-700 bg-steel-50/50 dark:bg-steel-900/50 transition-colors">
            <h3 className="font-semibold text-steel-800 dark:text-steel-100 transition-colors">Team Members</h3>
          </div>
          
          <div className="flex flex-col px-6">
            {displayMembers.map((member, index) => (
              <div 
                key={member.id} 
                className={cn(
                  "flex items-center justify-between py-4 transition-colors",
                  index !== displayMembers.length - 1 && "border-b border-steel-100 dark:border-steel-800"
                )}
              >
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center bg-steel-200 dark:bg-steel-700 text-steel-600 dark:text-steel-300 font-bold uppercase transition-colors shrink-0">
                    {getInitials(member.name || member.email)}
                  </div>
                  <div className="flex flex-col">
                    <span className="text-steel-800 dark:text-steel-100 font-medium text-sm transition-colors">
                      {member.name || (member.email ? member.email.split('@')[0] : 'Unknown')}
                    </span>
                    <span className="text-steel-500 dark:text-steel-400 text-xs transition-colors">
                      {member.email} {member.status === 'Pending' && '(Pending)'}
                    </span>
                  </div>
                </div>

                <div>
                  {member.role === 'Leader' ? (
                    <span className="text-[10px] uppercase tracking-wider border border-steel-300 dark:border-steel-600 px-2 py-1 rounded text-steel-500 dark:text-steel-400 transition-colors">
                      Leader
                    </span>
                  ) : (
                    <span className="text-steel-400 dark:text-steel-500 text-xs uppercase tracking-wider font-medium transition-colors">
                      Member
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        
      </div>
    </div>
  )
}
