import { useEffect, useState } from 'react'
import { collection, onSnapshot, query } from 'firebase/firestore'
import { db } from '../lib/firebase'

/**
 * Subscribes to Firestore `users` profiles and returns lookup helpers
 * so any member's avatar (`photoURL`) and `displayName` are shown consistently
 * to all collaborators, not just the currently signed-in user.
 */
export function useUserProfiles(enabled = true) {
  const [byUid, setByUid] = useState({})
  const [byEmail, setByEmail] = useState({})

  useEffect(() => {
    if (!enabled || !db) return
    const unsub = onSnapshot(
      query(collection(db, 'users')),
      (snapshot) => {
        const uidMap = {}
        const emailMap = {}
        snapshot.forEach((docSnap) => {
          const data = docSnap.data()
          const profile = { uid: docSnap.id, ...data }
          uidMap[docSnap.id] = profile
          if (data.email) {
            emailMap[data.email.toLowerCase()] = profile
          }
        })
        setByUid(uidMap)
        setByEmail(emailMap)
      },
      (err) => {
        console.error('Failed to sync user profiles:', err)
      }
    )
    return unsub
  }, [enabled])

  const resolveUser = (member) => {
    if (!member) return null
    const uidMatch = member.uid && !String(member.uid).startsWith('pending_') ? byUid[member.uid] : null
    const emailMatch = member.email ? byEmail[member.email.toLowerCase()] : null
    const profile = uidMatch || emailMatch
    return profile
      ? {
          uid: profile.uid || member.uid,
          email: profile.email || member.email,
          displayName: profile.displayName || member.displayName || member.name,
          photoURL: profile.photoURL || member.photoURL || null,
        }
      : member
  }

  return { byUid, byEmail, resolveUser }
}
