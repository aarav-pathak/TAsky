// src/lib/auth.js
// ─────────────────────────────────────────────
// Pure Firebase Auth helpers — no UI logic here.
// Uses signInWithRedirect for Google to avoid popup-blocked errors.
// ─────────────────────────────────────────────
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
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

export const signInWithGoogle = () => {
  if (!auth) throw new Error('Firebase not configured.')
  // Use popup instead of redirect — provides immediate feedback and works better on Vercel/localhost
  return signInWithPopup(auth, googleProvider)
}

export const handleGoogleRedirectResult = () => {
  if (!auth) return Promise.resolve(null)
  return getRedirectResult(auth)
}

export const logOut = () => {
  if (!auth) throw new Error('Firebase not configured.')
  return signOut(auth)
}
