import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { auth } from '../lib/firebase'
import { signOut } from 'firebase/auth'
import { cn } from '../lib/utils'
import {
  FolderKanban,
  Calendar,
  FileText,
  Users,
  Video,
  LogOut,
  Sun,
  Moon,
} from 'lucide-react'

const NAV_ITEMS = [
  { label: 'Projects', path: '/dashboard', icon: FolderKanban },
  { label: 'Calendar', path: '/calendar', icon: Calendar },
  { label: 'Notes', path: '/notes', icon: FileText },
  { label: 'Team', path: '/team', icon: Users },
  { label: 'Meetings', path: '/meetings', icon: Video },
]

export default function Layout() {
  const { user } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()

  const handleSignOut = async () => {
    await signOut(auth)
    navigate('/auth')
  }

  const displayName = user?.displayName || user?.email?.split('@')[0] || 'Account'
  const initials = displayName.charAt(0).toUpperCase()

  return (
    <div className="min-h-screen bg-[#fafafa] dark:bg-[#141415] text-[#171717] dark:text-[#ededed] flex flex-col md:flex-row font-sans">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-[240px] md:shrink-0 md:flex-col md:sticky md:top-0 md:h-screen bg-[#f4f4f5] dark:bg-[#0f0f10] border-r border-black/[0.08] dark:border-white/[0.08] p-4">
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="flex items-center gap-2.5 px-2 py-2 mb-6 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] cursor-pointer"
        >
          <span className="w-7 h-7 rounded-md bg-[#171717] dark:bg-[#ededed] text-white dark:text-[#141415] flex items-center justify-center shrink-0">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="5" height="5" rx="1" fill="currentColor" />
              <rect x="9" y="2" width="5" height="5" rx="1" fill="currentColor" opacity="0.45" />
              <rect x="2" y="9" width="5" height="5" rx="1" fill="currentColor" opacity="0.45" />
              <rect x="9" y="9" width="5" height="5" rx="1" fill="currentColor" />
            </svg>
          </span>
          <span className="text-[16px] font-semibold tracking-[-0.01em] text-[#171717] dark:text-[#ededed]">
            TaskFlow
          </span>
        </button>

        <nav className="flex flex-col gap-1 flex-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = location.pathname.startsWith(item.path)
            const NavIcon = item.icon
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'h-9 px-2.5 rounded-lg flex items-center gap-2.5 text-[14px] transition-colors duration-150 text-left w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] cursor-pointer',
                  isActive
                    ? 'bg-white dark:bg-[#19191b] text-[#171717] dark:text-[#ededed] font-medium border border-black/[0.08] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                    : 'text-[#525252] dark:text-[#a1a1a6] hover:text-[#171717] dark:hover:text-[#ededed] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] border border-transparent'
                )}
              >
                <NavIcon
                  size={16}
                  strokeWidth={1.5}
                  className={cn(
                    'shrink-0',
                    isActive ? 'text-[#2563eb] dark:text-[#3b82f6]' : 'text-[#737373] dark:text-[#85858b]'
                  )}
                />
                <span className="truncate">{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="pt-4 border-t border-black/[0.08] dark:border-white/[0.08] flex flex-col gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="h-9 px-2.5 rounded-lg flex items-center gap-2.5 text-[13px] text-[#525252] dark:text-[#a1a1a6] hover:text-[#171717] dark:hover:text-[#ededed] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun size={16} strokeWidth={1.5} className="text-[#85858b] shrink-0" />
            ) : (
              <Moon size={16} strokeWidth={1.5} className="text-[#737373] shrink-0" />
            )}
            <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
          </button>

          <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white/80 dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-md bg-[#171717] dark:bg-[#232325] text-white dark:text-[#ededed] text-[11px] font-medium flex items-center justify-center shrink-0">
                {initials}
              </span>
              <span className="text-[13px] font-medium text-[#171717] dark:text-[#ededed] truncate">
                {displayName}
              </span>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 rounded-md text-[#737373] dark:text-[#85858b] hover:text-[#dc2626] dark:hover:text-[#e5484d] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] cursor-pointer"
            >
              <LogOut size={15} strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="md:hidden sticky top-0 z-40 h-14 px-4 bg-[#fafafa]/95 dark:bg-[#141415]/95 backdrop-blur-sm border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="flex items-center gap-2 text-left"
        >
          <span className="w-6 h-6 rounded-md bg-[#171717] dark:bg-[#ededed] text-white dark:text-[#141415] flex items-center justify-center">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="5" height="5" rx="1" fill="currentColor" />
              <rect x="9" y="2" width="5" height="5" rx="1" fill="currentColor" opacity="0.45" />
              <rect x="2" y="9" width="5" height="5" rx="1" fill="currentColor" opacity="0.45" />
              <rect x="9" y="9" width="5" height="5" rx="1" fill="currentColor" />
            </svg>
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.01em]">TaskFlow</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#525252] dark:text-[#a1a1a6] border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#19191b]"
          >
            {theme === 'dark' ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#525252] dark:text-[#a1a1a6] border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#19191b]"
          >
            <LogOut size={16} strokeWidth={1.5} />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 w-full max-w-[1440px] mx-auto px-4 md:px-8 py-6 pb-24 md:pb-8">
        <div key={location.pathname} className="h-full w-full">
          <Outlet />
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#fafafa]/95 dark:bg-[#0f0f10]/95 backdrop-blur-sm border-t border-black/[0.08] dark:border-white/[0.08] px-2 flex items-center justify-around"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = location.pathname.startsWith(item.path)
          const NavIcon = item.icon
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-[11px] transition-colors duration-150',
                isActive
                  ? 'text-[#2563eb] dark:text-[#3b82f6] font-medium'
                  : 'text-[#737373] dark:text-[#85858b]'
              )}
            >
              <NavIcon size={18} strokeWidth={1.5} />
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}
