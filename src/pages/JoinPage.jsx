import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { db } from '../lib/firebase'
import { collection, query, where, getDocs, updateDoc, doc } from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'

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
        const q = query(collection(db, 'projects'), where('joinCode', '==', code))
        const snapshot = await getDocs(q)

        if (snapshot.empty) {
          setStatus('Invalid or expired join link.')
          timerId = setTimeout(() => navigate('/dashboard', { replace: true }), 2500)
          return
        }

        const projectDoc = snapshot.docs[0]
        const projectData = projectDoc.data()
        const members = projectData.members || []

        const existingIndex = members.findIndex(
          (m) => m.uid === user.uid || m.email?.toLowerCase() === user.email?.toLowerCase()
        )

        const updatedMembers = [...members]
        let needsUpdate = false

        if (existingIndex === -1) {
          updatedMembers.push({ uid: user.uid, email: user.email, designation: 'Member' })
          needsUpdate = true
        } else if (!updatedMembers[existingIndex].uid || updatedMembers[existingIndex].uid.startsWith('pending_')) {
          updatedMembers[existingIndex] = { ...updatedMembers[existingIndex], uid: user.uid }
          needsUpdate = true
        }

        if (needsUpdate) {
          await updateDoc(doc(db, 'projects', projectDoc.id), { members: updatedMembers })
        }

        setStatus(`Joined ${projectData.title || 'project'}. Redirecting…`)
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
      <div className="bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-8 max-w-sm w-full text-center">
        <h1 className="text-[18px] font-semibold tracking-[-0.01em] text-[#171717] dark:text-[#ededed] mb-2">
          TaskFlow
        </h1>
        <p className="text-[14px] text-[#525252] dark:text-[#a1a1a6]">{status}</p>
      </div>
    </div>
  )
}
