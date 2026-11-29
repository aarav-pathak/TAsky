import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useNotifications } from '../hooks/useNotifications'
import { cn } from '../lib/utils'
import { TaskFlowLogo, TaskFlowMark, UserAvatar } from '../design'
import HerbariumBackground from './HerbariumBackground'
import {
  Bell,
  FolderKanban,
  Calendar,
  FileText,
  Users,
  Video,
  Info,
} from 'lucide-react'

const NAV_ITEMS = [
  { label: 'Projects', path: '/dashboard', icon: FolderKanban },
  { label: 'Calendar', path: '/calendar', icon: Calendar },
  { label: 'Notes', path: '/notes', icon: FileText },
  { label: 'Team', path: '/team', icon: Users },
  { label: 'Meetings', path: '/meetings', icon: Video },
]

export default function Layout() {
  const { user, profile } = useAuth()
  const { unreadCount } = useNotifications(user)
  const avatarUser = profile
    ? {
        uid: user?.uid,
        email: user?.email,
        displayName: profile.displayName || user?.displayName,
        photoURL: profile.photoURL || user?.photoURL,
      }
    : user
  const navigate = useNavigate()
  const location = useLocation()

  const isProfile = location.pathname.startsWith('/profile')
  const activeNavIndex = Math.max(
    0,
    NAV_ITEMS.findIndex((item) => location.pathname.startsWith(item.path))
  )
  const isNavRoute = NAV_ITEMS.some((item) => location.pathname.startsWith(item.path))

  return (
    <div className="min-h-screen bg-[#EFEAEF] dark:bg-[#00030E] text-[#16131A] dark:text-[#F3E9EC] flex flex-col md:flex-row font-sans">
      {/* Desktop Icon Rail */}
      <aside className="hidden md:flex md:w-[60px] md:shrink-0 md:flex-col md:items-center md:justify-between md:sticky md:top-0 md:h-screen py-4 z-30 bg-[#EFEAEF] dark:bg-[#0B0E1A]">
        <div className="flex flex-col items-center gap-5">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            title="TaskFlow"
            aria-label="TaskFlow home"
            className="flex items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#235347] cursor-pointer"
          >
            <TaskFlowMark size={28} />
          </button>

          <nav className="flex flex-col items-center gap-2" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const isActive = location.pathname.startsWith(item.path)
              const NavIcon = item.icon
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'group relative w-9 h-9 rounded-full flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B47A9A] cursor-pointer',
                    isActive
                      ? 'bg-[#2C1B2F] text-[#F3E9EC] border border-[#B47A9A]/30'
                      : 'text-[#6A5F72] dark:text-[#8E8A98] hover:text-[#16131A] dark:hover:text-[#F3E9EC] hover:bg-black/[0.06] dark:hover:bg-[#15192B]'
                  )}
                >
                  <NavIcon size={17} strokeWidth={1.6} />
                  <span className="pointer-events-none absolute left-12 px-2 py-1 rounded-md bg-[#171717] dark:bg-[#ededed] text-white dark:text-[#080809] text-[11px] font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-sm">
                    {item.label}
                  </span>
                </button>
              )
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/notifications')}
            title="Notifications"
            aria-label="Notifications"
            aria-current={location.pathname.startsWith('/notifications') ? 'page' : undefined}
            className={cn(
              'group relative w-9 h-9 rounded-full flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B47A9A] cursor-pointer',
              location.pathname.startsWith('/notifications')
                ? 'bg-[#2C1B2F] text-[#F3E9EC] border border-[#B47A9A]/30'
                : 'text-[#6A5F72] dark:text-[#8E8A98] hover:text-[#16131A] dark:hover:text-[#F3E9EC] hover:bg-black/[0.06] dark:hover:bg-[#15192B]'
            )}
          >
            <Bell size={16} strokeWidth={1.6} />
            {unreadCount > 0 && (
              <span
                aria-label={`${unreadCount} unread notifications`}
                className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#5E3A5C] dark:bg-[#B47A9A] ring-2 ring-[#EFEAEF] dark:ring-[#0B0E1A]"
              />
            )}
            <span className="pointer-events-none absolute left-12 px-2 py-1 rounded-md bg-[#171717] dark:bg-[#ededed] text-white dark:text-[#080809] text-[11px] font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-sm">
              Notifications
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/about')}
            title="About & Policies"
            aria-label="About and policies"
            className={cn(
              'group relative w-9 h-9 rounded-full flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#235347] cursor-pointer',
              location.pathname.startsWith('/about')
                ? 'bg-[#171717] text-white dark:bg-[#ededed] dark:text-[#080809]'
                : 'text-[#737373] dark:text-[#85858b] hover:text-[#171717] dark:hover:text-[#ededed] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
            )}
          >
            <Info size={16} strokeWidth={1.6} />
            <span className="pointer-events-none absolute left-12 px-2 py-1 rounded-md bg-[#171717] dark:bg-[#ededed] text-white dark:text-[#080809] text-[11px] font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-sm">
              About
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/profile')}
            title={user?.displayName || user?.email?.split('@')[0] || 'Profile'}
            aria-label="Profile and settings"
            className={cn(
              'w-9 h-9 rounded-full flex items-center justify-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#235347] cursor-pointer',
              isProfile
                ? 'ring-2 ring-[#171717] dark:ring-[#ededed]'
                : 'ring-1 ring-black/[0.08] dark:ring-white/[0.12] hover:ring-black/[0.2] dark:hover:ring-white/[0.28]'
            )}
          >
            <UserAvatar user={avatarUser} size={28} />
          </button>
        </div>
      </aside>

      {/* Mobile Top Notch */}
      <header className="md:hidden sticky top-0 z-40 px-3.5 pt-[max(0.65rem,env(safe-area-inset-top))] pb-1 pointer-events-none">
        <div className="h-12 px-3 rounded-full bg-white/94 dark:bg-[#0B0E1A]/94 border border-[#2C1B2F]/12 dark:border-[#B47A9A]/15 shadow-sm flex items-center justify-between pointer-events-auto">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="flex items-center text-left pl-0.5 cursor-pointer"
          >
            <TaskFlowLogo size={24} textClassName="text-[14px]" />
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label="Notifications"
              aria-current={location.pathname.startsWith('/notifications') ? 'page' : undefined}
              className={cn(
                'relative w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer',
                location.pathname.startsWith('/notifications')
                  ? 'bg-[#2C1B2F] text-[#F3E9EC]'
                  : 'text-[#6A5F72] dark:text-[#8E8A98] hover:text-[#16131A] dark:hover:text-[#F3E9EC] hover:bg-black/[0.05] dark:hover:bg-[#15192B]'
              )}
            >
              <Bell size={16} strokeWidth={1.6} />
              {unreadCount > 0 && (
                <span
                  aria-label={`${unreadCount} unread notifications`}
                  className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#5E3A5C] dark:bg-[#B47A9A] ring-2 ring-white dark:ring-[#0B0E1A]"
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('/about')}
              aria-label="About and policies"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#737373] dark:text-[#85858b] hover:text-[#171717] dark:hover:text-[#ededed] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <Info size={16} strokeWidth={1.6} />
            </button>

            <button
              type="button"
              onClick={() => navigate('/profile')}
              aria-label="Profile and settings"
              className="w-8 h-8 rounded-full flex items-center justify-center ring-1 ring-black/[0.08] dark:ring-white/[0.12] hover:opacity-85 transition-opacity cursor-pointer"
            >
              <UserAvatar user={avatarUser} size={28} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 md:my-2 md:mr-2 md:rounded-[22px] bg-[#F7F4F6] dark:bg-[#00030E] md:border md:border-[#2C1B2F]/10 dark:md:border-[#B47A9A]/12 overflow-x-hidden relative">
        <HerbariumBackground />
        <div className="relative z-10 h-full w-full max-w-[1440px] mx-auto px-3.5 pt-3 pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:px-8 md:py-6 md:pb-8">
          <Outlet />
        </div>
      </main>

      {/* Mobile Sliding Concave-Cradle Navigation */}
      <nav
        className="md:hidden fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 w-[320px] h-[48px] z-40 select-none"
        aria-label="Mobile navigation"
      >
        {/* Thin SVG bar with smooth sliding concave cradle and breathing gap */}
        <svg
          width="320"
          height="48"
          viewBox="0 0 320 48"
          className="absolute inset-0 w-full h-full drop-shadow-[0_10px_24px_rgba(0,0,0,0.2)] pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <mask id="mobile-dock-cradle-mask">
              <rect x="0" y="0" width="320" height="48" rx="20" fill="white" />
              {isNavRoute && (
                <path
                  d="M 4 0 C 10 0, 10 27, 32 27 C 54 27, 54 0, 60 0 Z"
                  fill="black"
                  style={{
                    transform: `translateX(${activeNavIndex * 64}px)`,
                    transition: 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              )}
            </mask>
          </defs>
          <rect
            x="0"
            y="0"
            width="320"
            height="48"
            rx="20"
            mask="url(#mobile-dock-cradle-mask)"
            className="fill-white/92 dark:fill-[#18181b]/94 stroke-black/[0.08] dark:stroke-white/[0.1]"
            strokeWidth="1"
          />
        </svg>

        {/* Floating circular active pill with clean gap inside cradle */}
        {isNavRoute && (
          <span
            aria-hidden="true"
            style={{
              transform: `translateX(${activeNavIndex * 64}px)`,
              transition: 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="pointer-events-none absolute -top-[14px] left-[13px] w-[38px] h-[38px] rounded-full bg-[#5E3A5C] border border-[#B47A9A]/35 shadow-sm"
          />
        )}

        <div className="relative z-10 grid grid-cols-5 h-full items-center">
          {NAV_ITEMS.map((item, idx) => {
            const isActive = isNavRoute && idx === activeNavIndex
            const NavIcon = item.icon
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'h-full flex items-center justify-center cursor-pointer transition-transform duration-200',
                  isActive
                    ? '-translate-y-[19px] text-[#F3E9EC]'
                    : 'text-[#6A5F72] dark:text-[#8E8A98] hover:text-[#16131A] dark:hover:text-[#F3E9EC]'
                )}
              >
                <NavIcon size={17} strokeWidth={1.65} />
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
