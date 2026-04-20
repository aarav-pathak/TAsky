// src/lib/auth.js
// ─────────────────────────────────────────────
// Pure Firebase Auth helpers — no UI logic here.
// ─────────────────────────────────────────────
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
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
  return signInWithPopup(auth, googleProvider)
}

export const logOut = () => {
  if (!auth) throw new Error('Firebase not configured.')
  return signOut(auth)
}
