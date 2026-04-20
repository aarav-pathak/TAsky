// src/lib/firebase.js
// ─────────────────────────────────────────────────────────────────
// Firebase initialisation. Replace the firebaseConfig values with
// your project's config from the Firebase console.
// Requires a .env file — copy .env.example → .env and fill in values.
// ─────────────────────────────────────────────────────────────────
import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getAnalytics } from "firebase/analytics"
import { getFirestore } from 'firebase/firestore'

const apiKey = import.meta.env.VITE_FIREBASE_API_KEY

console.log("FIREBASE API KEY AT RUNTIME:", apiKey)

// Export a flag so the app can show a setup screen instead of crashing.
export const isFirebaseConfigured =
  Boolean(apiKey) && apiKey !== 'your_api_key_here'

// Only initialise Firebase when credentials are present.
let auth            = null
let googleProvider  = null
let analytics       = null
let db              = null

// Always configure Firebase
const firebaseConfig = {
  apiKey,
  authDomain:        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId:         import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket:     import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId:             import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId:     import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
}
const app   = initializeApp(firebaseConfig)
auth          = getAuth(app)
googleProvider = new GoogleAuthProvider()
db = getFirestore(app)

if (firebaseConfig.measurementId) {
  analytics = getAnalytics(app)
}

export { auth, googleProvider, analytics, db }
