import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut,
} from 'firebase/auth'
import { auth, googleProvider } from './firebase'

let activeRecaptcha = null

export const signUpWithEmail = (email, password) => {
  if (!auth) throw new Error('Firebase not configured.')
  return createUserWithEmailAndPassword(auth, email, password)
}

export const signInWithEmail = (email, password) => {
  if (!auth) throw new Error('Firebase not configured.')
  return signInWithEmailAndPassword(auth, email, password)
}

export const signInWithGoogle = async () => {
  if (!auth) throw new Error('Firebase not configured.')
  googleProvider.setCustomParameters({ prompt: 'select_account' })
  try {
    return await signInWithPopup(auth, googleProvider)
  } catch (err) {
    if (err?.code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, googleProvider)
      return null
    }
    throw err
  }
}

export const handleGoogleRedirectResult = () => {
  if (!auth) return Promise.resolve(null)
  return getRedirectResult(auth)
}

export const initRecaptcha = (containerId = 'recaptcha-container') => {
  if (!auth) throw new Error('Firebase not configured.')
  if (activeRecaptcha) return activeRecaptcha
  activeRecaptcha = new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
  })
  return activeRecaptcha
}

export const clearRecaptcha = () => {
  if (activeRecaptcha) {
    try {
      activeRecaptcha.clear()
    } catch {
      // ignore if DOM node already removed
    }
    activeRecaptcha = null
  }
}

export const sendPhoneOtp = async (e164Phone, containerId = 'recaptcha-container') => {
  if (!auth) throw new Error('Firebase not configured.')
  const verifier = initRecaptcha(containerId)
  try {
    return await signInWithPhoneNumber(auth, e164Phone, verifier)
  } catch (err) {
    clearRecaptcha()
    throw err
  }
}

export const verifyPhoneOtp = (confirmationResult, code) => {
  if (!confirmationResult) throw new Error('No pending verification.')
  return confirmationResult.confirm(code)
}

export const logOut = () => {
  if (!auth) throw new Error('Firebase not configured.')
  return signOut(auth)
}
