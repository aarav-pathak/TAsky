import { useEffect, useState } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { auth, db } from '../lib/firebase'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { signOut } from 'firebase/auth'
import { cn } from '../lib/utils'
import { LogOut, Sun, Moon } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import GradientMenu from './ui/gradient-menu'

export default function Layout() {
  const { user } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const [isLeader, setIsLeader] = useState(false)

  useEffect(() => {
    if (!user) return

    const checkLeaderStatus = async () => {
      const userRef = doc(db, 'users', user.uid)
      const userSnap = await getDoc(userRef)

      if (userSnap.exists()) {
        setIsLeader(userSnap.data().isLeader === true)
      } else {
        const isDefaultLeader = true 
        await setDoc(userRef, {
          email: user.email,
          displayName: user.displayName,
          isLeader: isDefaultLeader,
        })
        setIsLeader(isDefaultLeader)
      }
    }

    checkLeaderStatus()
  }, [user])

  const handleSignOut = async () => {
    await signOut(auth)
    navigate('/auth')
  }

  return (
    <div className="min-h-screen bg-steel-50 dark:bg-[#050505] flex flex-col font-sans transition-colors relative overflow-x-hidden">
      
      {/* Top Banner for Identity & Theme Toggle (Minimalist) */}
      <div className="absolute top-4 right-6 z-40 flex items-center gap-4">
        <button 
          onClick={toggleTheme}
          className="p-2 rounded-full bg-white/50 dark:bg-black/40 border border-steel-200 dark:border-white/10 hover:bg-steel-200/50 dark:hover:bg-white/20 text-steel-500 dark:text-gray-400 transition-colors shadow-sm backdrop-blur-md"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        
        <div className="flex items-center gap-2 p-1.5 pr-4 rounded-full bg-white/50 dark:bg-black/40 border border-steel-200 dark:border-white/10 shadow-sm backdrop-blur-md">
          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-steel-200 to-steel-300 dark:from-white/10 dark:to-white/5 flex items-center justify-center text-steel-800 dark:text-white text-[10px] font-bold uppercase shadow-inner">
            {(user?.displayName || user?.email || 'U').charAt(0)}
          </div>
          <span className="text-xs font-semibold text-steel-600 dark:text-steel-300 truncate max-w-[120px]">
            {user?.displayName || user?.email?.split('@')[0]}
          </span>
          <div className="w-px h-4 bg-steel-300 dark:bg-white/20 mx-1"></div>
          <button 
            onClick={handleSignOut}
            className="text-steel-500 hover:text-red-500 dark:text-gray-400 dark:hover:text-red-400 transition-colors"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Content with Framer Motion Transitions and Extra Bottom Padding */}
      <main className="flex-1 w-full max-w-6xl mx-auto pt-20 md:pt-24 pb-28 md:pb-8 px-4 md:px-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3 }}
            className="h-full w-full"
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Floating Gradient Menu */}
      <GradientMenu />
      
    </div>
  )
}
