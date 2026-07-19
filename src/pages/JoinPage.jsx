import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { db } from '../lib/firebase'
import { collection, query, where, getDocs, updateDoc, doc } from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'

export default function JoinPage() {
  const { code } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  
  const [status, setStatus] = useState('Joining project...')

  useEffect(() => {
    if (!user || !code) return

    const joinProject = async () => {
      try {
        const q = query(collection(db, 'projects'), where('joinCode', '==', code))
        const snapshot = await getDocs(q)

        if (snapshot.empty) {
          setStatus('Invalid or expired join link.')
          setTimeout(() => navigate('/dashboard'), 3000)
          return
        }

        const projectDoc = snapshot.docs[0]
        const projectData = projectDoc.data()

        // Check if user is already a member (either fully joined or pending)
        const existingMemberIndex = projectData.members?.findIndex(
          m => m.uid === user.uid || m.email?.toLowerCase() === user.email?.toLowerCase()
        )

        let updatedMembers = [...(projectData.members || [])]
        let needsUpdate = false

        if (existingMemberIndex === -1) {
          // New member completely joining via link
          const newMember = { uid: user.uid, email: user.email, designation: 'Member' }
          updatedMembers.push(newMember)
          needsUpdate = true
        } else {
          // Already in the list, check if they are pending and convert them to joined
          const existingMember = updatedMembers[existingMemberIndex]
          if (existingMember.uid.startsWith('pending_')) {
            updatedMembers[existingMemberIndex] = {
              ...existingMember,
              uid: user.uid // Promote from pending to fully joined
            }
            needsUpdate = true
          }
        }

        if (needsUpdate) {
          await updateDoc(doc(db, 'projects', projectDoc.id), {
            members: updatedMembers
          })
        }

        setStatus('Successfully joined project! Redirecting...')
        setTimeout(() => navigate('/dashboard'), 1500)
      } catch (error) {
        console.error('Error joining project:', error)
        setStatus('Failed to join project. Please try again.')
        setTimeout(() => navigate('/dashboard'), 3000)
      }
    }

    joinProject()
  }, [code, user, navigate])

  return (
    <div className="w-full h-full flex flex-col items-center justify-center bg-steel-50 dark:bg-steel-900 transition-colors pt-20">
      <div className="bg-white dark:bg-steel-800 p-8 rounded-xl shadow-sm border border-steel-200 dark:border-steel-700 max-w-md w-full text-center">
        <h2 className="text-xl font-bold text-steel-800 dark:text-steel-100 mb-4">TaskFlow</h2>
        <p className="text-steel-600 dark:text-steel-400">{status}</p>
      </div>
    </div>
  )
}
