/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(auth ? undefined : null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(Boolean(auth))

  useEffect(() => {
    if (!auth) return
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser)
      setProfile(null)
      setLoading(false)
    })
    return unsubscribe
  }, [])

  // Sync current user's Firestore profile so photoURL/displayName updates propagate live
  useEffect(() => {
    if (!user?.uid || !db) return
    const profileUserId = user.uid
    const userRef = doc(db, 'users', user.uid)
    const unsub = onSnapshot(userRef, (snap) => {
      if (auth.currentUser?.uid !== profileUserId) return
      if (snap.exists()) {
        const data = snap.data()
        setProfile(data)
        setDoc(
          doc(db, 'public_profiles', user.uid),
          { displayName: data.displayName || '', photoURL: data.photoURL || null },
          { merge: true }
        ).catch(() => {})
      } else {
        const data = {
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || user.email?.split('@')[0] || '',
            photoURL: user.photoURL || null,
            updatedAt: serverTimestamp(),
          }
        Promise.all([
          setDoc(userRef, data, { merge: true }),
          setDoc(doc(db, 'public_profiles', user.uid), { displayName: data.displayName, photoURL: data.photoURL }, { merge: true }),
        ]).catch(() => {})
      }
    })
    return unsub
  }, [user?.uid, user?.email, user?.displayName, user?.photoURL])

  return (
    <AuthContext.Provider value={{ user, profile, loading }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
