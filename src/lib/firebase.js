// src/lib/firebase.js
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getAnalytics } from 'firebase/analytics'
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'

const useFirebaseEmulators = import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true'

const firebaseConfig = {
  apiKey: "AIzaSyAldGbzzgqUQiR3-HCB0lZf5uFrpJ1YLb8",
  // Matches Vercel canonical domain (evolvm.tech 307-redirects to www.evolvm.tech)
  authDomain: "www.evolvm.tech",
  projectId: useFirebaseEmulators ? 'demo-tasky' : 'taskmanager-1f579',
  storageBucket: "taskmanager-1f579.firebasestorage.app",
  messagingSenderId: "637387980387",
  appId: "1:637387980387:web:31707eaff34319c3160256",
  measurementId: "G-FEPXVEB2QC"
}

const app = initializeApp(firebaseConfig)
const auth = getAuth(app)
const googleProvider = new GoogleAuthProvider()

// Persistent IndexedDB local cache for instant loads & offline resilience
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
})

if (useFirebaseEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}

let analytics = null
if (firebaseConfig.measurementId && !useFirebaseEmulators) {
  analytics = getAnalytics(app)
}

export { auth, googleProvider, analytics, db }
