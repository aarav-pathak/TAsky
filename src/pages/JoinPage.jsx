import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { db } from '../lib/firebase'
import { arrayUnion, doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { TaskFlowLogo } from '../design'

export default function JoinPage() {
  const { code } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [status, setStatus] = useState('Joining project…')

  useEffect(() => {
    if (!user || !code) return
    let timerId

    const joinProject = async () => {
      try {
        const invite = await getDoc(doc(db, 'project_invites', code.toUpperCase()))
        if (!invite.exists()) {
          setStatus('Invalid or expired join link.')
          timerId = setTimeout(() => navigate('/dashboard', { replace: true }), 2500)
          return
        }
        const { projectId, workspaceId } = invite.data()
        const projectRef = doc(db, 'projects', projectId)
        const joinRef = doc(db, 'project_joins', `${projectId}_${user.uid}`)
        const batch = writeBatch(db)
        batch.set(joinRef, {
          projectId,
          userId: user.uid,
          joinCode: invite.id,
          createdAt: serverTimestamp(),
        })
        batch.update(projectRef, {
          memberIds: arrayUnion(user.uid),
          members: arrayUnion({
            uid: user.uid,
            email: user.email || '',
            designation: 'Member',
          }),
        })
        if (workspaceId && workspaceId !== user.uid) {
          batch.set(doc(db, 'workspace_members', `${workspaceId}_${user.uid}`), {
            workspaceId,
            projectId,
            userId: user.uid,
            email: user.email || '',
            role: 'Member',
            status: 'Accepted',
            createdAt: serverTimestamp(),
          })
        }
        await batch.commit()

        setStatus('Joined project. Redirecting…')
        timerId = setTimeout(() => navigate('/dashboard', { replace: true }), 1200)
      } catch (error) {
        console.error('Error joining project:', error)
        setStatus('Failed to join project. Redirecting…')
        timerId = setTimeout(() => navigate('/dashboard', { replace: true }), 2500)
      }
    }

    joinProject()
    return () => {
      if (timerId) clearTimeout(timerId)
    }
  }, [code, user, navigate])

  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="bg-white dark:bg-[#20201F] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-8 max-w-sm w-full text-center flex flex-col items-center gap-3">
        <TaskFlowLogo size={32} textClassName="text-[18px]" />
        <p className="text-[14px] text-[#525252] dark:text-[#a1a1a6]">{status}</p>
      </div>
    </div>
  )
}
