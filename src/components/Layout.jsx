import { useEffect, useState } from 'react'
import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { auth, db } from '../lib/firebase'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { signOut } from 'firebase/auth'
import { cn } from '../lib/utils'
import { LayoutDashboard, Calendar, FileText, Users, LogOut, Sun, Moon, Video } from 'lucide-react'

export default function Layout() {
  const { user } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const [isLeader, setIsLeader] = useState(false)

  useEffect(() => {
    if (!user) return

    const checkLeaderStatus = async () => {
      const userRef = doc(db, 'users', user.uid)
      const userSnap = await getDoc(userRef)

      if (userSnap.exists()) {
        setIsLeader(userSnap.data().isLeader === true)
      } else {
        // For demonstration, if no user doc exists, create it with a 50% chance of being a leader
        // In a real app, this logic would be handled during workspace/signup flow.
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

  const navItems = [
    { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
    { name: 'Calendar', path: '/calendar', icon: Calendar },
    { name: 'Notes', path: '/notes', icon: FileText },
    { name: 'Team', path: '/team', icon: Users },
    { name: 'Meetings', path: '/meetings', icon: Video },
  ]

  return (
    <div className="min-h-screen bg-steel-50 dark:bg-steel-900 flex flex-col font-sans transition-colors">
      {/* Top Navigation */}
      <nav className="bg-white dark:bg-steel-800 border-b border-steel-200 dark:border-steel-700 sticky top-0 z-10 px-6 h-16 flex items-center justify-between transition-colors">
        <div className="flex items-center gap-8">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-steel-800 dark:bg-steel-50 rounded-md flex items-center justify-center transition-colors">
              <span className="text-white dark:text-steel-800 font-bold text-lg">T</span>
            </div>
            <span className="font-semibold text-steel-800 dark:text-steel-50 text-lg transition-colors">TaskManager</span>
          </div>

          <div className="hidden md:flex gap-6">
            {navItems.map((item) => (
              <NavLink
                key={item.name}
                to={item.path}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-2 text-sm transition-colors",
                    isActive
                      ? "text-steel-800 dark:text-steel-50 font-medium"
                      : "text-steel-500 dark:text-steel-400 hover:text-steel-800 dark:hover:text-steel-50"
                  )
                }
              >
                <item.icon className="w-4 h-4" />
                {item.name}
              </NavLink>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button 
            onClick={toggleTheme}
            className="text-xs font-medium text-steel-500 dark:text-steel-400 hover:text-steel-800 dark:hover:text-steel-50 transition-colors flex items-center gap-1"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {theme === 'dark' ? 'LIGHT' : 'DARK'}
          </button>
          
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-end">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-steel-800 dark:text-steel-50 transition-colors">
                  {user?.displayName || user?.email?.split('@')[0]}
                </span>
                {isLeader && (
                  <span className="text-[10px] uppercase tracking-wider border border-steel-300 dark:border-steel-700 px-1.5 py-0.5 rounded text-steel-500 dark:text-steel-400 transition-colors">
                    Leader
                  </span>
                )}
              </div>
            </div>
            <div className="w-8 h-8 rounded-full bg-steel-800 dark:bg-steel-50 flex items-center justify-center text-white dark:text-steel-800 text-xs font-bold uppercase transition-colors">
              {(user?.displayName || user?.email || 'U').charAt(0)}
            </div>
          </div>
          
          <button 
            onClick={handleSignOut}
            className="p-2 text-steel-500 dark:text-steel-400 hover:text-steel-800 dark:hover:text-steel-50 transition-colors"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto p-6">
        <Outlet />
      </main>
    </div>
  )
}
