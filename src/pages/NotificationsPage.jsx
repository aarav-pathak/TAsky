import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCheck } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useNotifications } from '../hooks/useNotifications'
import { ChangelogTimeline } from '../components/ui/changelog-timeline'
import { Button } from '../components/ui/button'
import { cn } from '../lib/utils'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'improved', label: 'Updates' },
  { id: 'fixed', label: 'Done' },
]

export default function NotificationsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { entries, unreadCount, markAllRead } = useNotifications(user)
  const [filter, setFilter] = useState('all')
  const pinKey = user?.uid ? `taskflow_notif_pinned_${user.uid}` : null
  const [pinnedId, setPinnedId] = useState(() =>
    typeof window !== 'undefined' && pinKey ? localStorage.getItem(pinKey) : null
  )

  const handlePinnedChange = (id) => {
    setPinnedId(id)
    if (!pinKey) return
    if (id) localStorage.setItem(pinKey, id)
    else localStorage.removeItem(pinKey)
  }

  const filteredEntries =
    filter === 'all' ? entries : entries.filter((entry) => entry.category === filter)

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] leading-[1.15] text-[#16131A] dark:text-[#F3E9EC]">
            Notifications
          </h1>
          <p className="text-[13px] text-[#6A5F72] dark:text-[#8E8A98] mt-1">
            Workspace updates across projects, notes, meetings, and deadlines.
          </p>
        </div>

        {entries.length > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={markAllRead}
            className="h-9 px-3.5 gap-1.5"
          >
            <CheckCheck size={14} strokeWidth={1.6} />
            <span>Mark all read</span>
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={cn(
              'h-8 px-3 rounded-lg text-[12px] font-medium transition-colors cursor-pointer',
              filter === f.id
                ? 'bg-[#5E3A5C] text-[#F3E9EC]'
                : 'bg-white/80 dark:bg-[#0B0E1A]/80 border border-[#2C1B2F]/12 dark:border-[#B47A9A]/12 text-[#6A5F72] dark:text-[#8E8A98] hover:text-[#16131A] dark:hover:text-[#F3E9EC]'
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <ChangelogTimeline
        key={user?.uid || 'anon'}
        entries={filteredEntries}
        title="Activity stream"
        visibleEntries={12}
        defaultPinned={pinnedId}
        onPinnedChange={handlePinnedChange}
        status={{
          ref: 'workspace',
          commit: unreadCount > 0 ? `${unreadCount} unread` : 'all caught up',
          note: 'Hover to preview · Click to pin · Open to jump',
        }}
        onHistoryClick={entries.length > 0 ? markAllRead : undefined}
        historyLabel="Mark all read"
        onEntryAction={(entry) => {
          markAllRead()
          navigate(entry.href || '/dashboard')
        }}
        className="max-w-none w-full"
      />
    </div>
  )
}
