import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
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
  // Invoke signInWithPopup synchronously inside the user click gesture so Brave/Safari do not block it
  return signInWithPopup(auth, googleProvider).catch((err) => {
    if (err?.code === 'auth/popup-blocked' || err?.code === 'auth/operation-not-supported-in-this-environment') {
      return signInWithRedirect(auth, googleProvider).then(() => null)
    }
    throw err
  })
}

export const handleGoogleRedirectResult = () => {
  if (!auth) return Promise.resolve(null)
  return getRedirectResult(auth)
}

export const logOut = () => {
  if (!auth) throw new Error('Firebase not configured.')
  return signOut(auth)
}
