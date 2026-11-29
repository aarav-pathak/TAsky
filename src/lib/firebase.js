// src/lib/firebase.js
import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getAnalytics } from 'firebase/analytics'
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'

const firebaseConfig = {
  apiKey: "AIzaSyAldGbzzgqUQiR3-HCB0lZf5uFrpJ1YLb8",
  // Keep firebaseapp.com — this is the Google OAuth redirect URI
  // We use signInWithPopup only (no redirect) so ITP/storage-partitioning never fires.
  authDomain: "taskmanager-1f579.firebaseapp.com",
  projectId: "taskmanager-1f579",
  storageBucket: "taskmanager-1f579.firebasestorage.app",
  messagingSenderId: "637387980387",
  appId: "1:637387980387:web:31707eaff34319c3160256",
  measurementId: "G-FEPXVEB2QC"
}

export const isFirebaseConfigured = true

const app = initializeApp(firebaseConfig)
const auth = getAuth(app)
const googleProvider = new GoogleAuthProvider()

// Persistent IndexedDB local cache for instant loads & offline resilience
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
})

let analytics = null
if (firebaseConfig.measurementId) {
  analytics = getAnalytics(app)
}

export { auth, googleProvider, analytics, db }
