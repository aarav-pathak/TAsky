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
  // Use popup on all platforms — on Android Capacitor, Firebase opens a Chrome Custom Tab
  // which correctly redirects back to the app. signInWithRedirect breaks in WebView context.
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
