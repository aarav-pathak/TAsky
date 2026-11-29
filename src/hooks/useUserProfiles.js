import { useEffect, useMemo, useState } from 'react'
import { collection, documentId, limit, onSnapshot, query, where } from 'firebase/firestore'
import { db } from '../lib/firebase'

const chunks = (items, size = 30) => {
  const result = []
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size))
  return result
}

/**
 * Subscribes to public profile documents in bounded UID batches and returns lookup helpers
 * so any member's avatar (`photoURL`) and `displayName` are shown consistently
 * to all collaborators, not just the currently signed-in user.
 */
export function useUserProfiles(memberIds = [], enabled = true) {
  const [byUid, setByUid] = useState({})
  const idsKey = useMemo(() => [...new Set(memberIds)].sort().join(','), [memberIds])

  useEffect(() => {
    if (!enabled || !db) return
    const ids = idsKey ? idsKey.split(',') : []
    const unsubscribes = chunks(ids).map((group) =>
      onSnapshot(query(collection(db, 'public_profiles'), where(documentId(), 'in', group), limit(group.length)),
        (snapshot) => {
          setByUid((current) => Object.assign(
            Object.fromEntries(Object.entries(current).filter(([uid]) => ids.includes(uid))),
            Object.fromEntries(snapshot.docs.map((profile) => [profile.id, { uid: profile.id, ...profile.data() }]))
          ))
        },
        (error) => console.error('Failed to sync teammate profiles:', error)
      )
    )
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
  }, [enabled, idsKey])

  const resolveUser = (member) => {
    if (!member) return null
    const uidMatch = member.uid && !String(member.uid).startsWith('pending_') ? byUid[member.uid] : null
    return {
      ...member,
      uid: uidMatch?.uid || member.uid,
      displayName: uidMatch?.displayName || member.displayName || member.name,
      photoURL: uidMatch?.photoURL || member.photoURL || null,
    }
  }

  return { byUid, resolveUser }
}
