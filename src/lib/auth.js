import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth'
import { auth, googleProvider } from './firebase'

export const signUpWithEmail = (email, password) => {
  if (!auth) throw new Error('Firebase not configured.')
  return createUserWithEmailAndPassword(auth, email, password)
}

export const signInWithEmail = (email, password) => {
  if (!auth) throw new Error('Firebase not configured.')
  return signInWithEmailAndPassword(auth, email, password)
}

export const resetPassword = (email) => {
  if (!auth) throw new Error('Firebase not configured.')
  return sendPasswordResetEmail(auth, email)
}

export const signInWithGoogle = () => {
  if (!auth) throw new Error('Firebase not configured.')
  googleProvider.setCustomParameters({ prompt: 'select_account' })
  // Popup only — redirect causes "missing initial state" on Safari/Brave/Helium
  // because cross-origin sessionStorage is partitioned (ITP). Never use signInWithRedirect.
  return signInWithPopup(auth, googleProvider)
}

// No-op kept so AuthPage's useEffect doesn't throw if called — popup flow needs no redirect result.
export const handleGoogleRedirectResult = () => Promise.resolve(null)

export const logOut = () => {
  if (!auth) throw new Error('Firebase not configured.')
  return signOut(auth)
}
