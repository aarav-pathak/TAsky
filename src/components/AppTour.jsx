import { useState } from 'react'
import {
  Bell,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderKanban,
  Users,
} from 'lucide-react'
import { cn } from '../lib/utils'

const TOUR_STEPS = [
  {
    id: 'projects',
    title: 'Projects & Roles',
    icon: FolderKanban,
    summary:
      'Create project folders on the dashboard and track completion with the progress ring.',
    points: [
      'Only the Project Lead can rename, delete, or change project status.',
      'Share an invite card or join code so teammates land directly in the folder.',
    ],
  },
  {
    id: 'tasks',
    title: 'Tasks & Daily Standups',
    icon: CheckSquare,
    summary:
      'Click Add a task to open the task window with a heading, description, and clickable links.',
    points: [
      'URLs pasted in tasks, standups, or notes highlight automatically.',
      'Post a quick daily standup from the project sidebar—timestamps appear for the team.',
    ],
  },
  {
    id: 'calendar',
    title: 'Calendar & Meetings',
    icon: Calendar,
    summary:
      'View deadlines across the month and schedule Zoom, Google Meet, or Teams calls.',
    points: [
      'Pick a date and time cleanly from the popup calendar without clipping.',
      'Set meeting visibility to Private, Project team, or Public.',
    ],
  },
  {
    id: 'notes',
    title: 'Notes & Whiteboard',
    icon: FileText,
    summary:
      'Write personal or shared team notes, or switch to the Canvas view for visual diagrams.',
    points: [
      'Click any highlighted URL inside a note to open it in a new tab.',
      'Team notes and agenda edits notify collaborators automatically.',
    ],
  },
  {
    id: 'notifications',
    title: 'Team & Notifications',
    icon: Bell,
    summary:
      'Check the bell icon (green dot when unread) for a live timeline of workspace updates.',
    points: [
      'Click any update to pin it or jump straight to that project, note, or meeting.',
      'Update your avatar in Profile so teammates see it everywhere.',
    ],
  },
]

export default function AppTour({ compact = false, className }) {
  const [index, setIndex] = useState(0)
  const step = TOUR_STEPS[index]
  const Icon = step.icon

  return (
    <div className={cn('flex flex-col gap-3.5', className)}>
      {/* Step Pills */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="App tour steps">
        {TOUR_STEPS.map((item, idx) => {
          const active = idx === index
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setIndex(idx)}
              className={cn(
                'h-7 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer',
                active
                  ? 'bg-[#5E3A5C] text-[#F3E9EC]'
                  : 'bg-[#2C1B2F]/[0.06] dark:bg-[#B47A9A]/[0.08] text-[#4A4150] dark:text-[#8E8A98] hover:text-[#16131A] dark:hover:text-[#F3E9EC]'
              )}
            >
              <span className="font-mono-tabular opacity-75">{idx + 1}</span>
              <span className={compact ? 'hidden sm:inline' : 'inline'}>{item.title.split(' ')[0]}</span>
            </button>
          )
        })}
      </div>

      {/* Active Step Card */}
      <div className="rounded-xl p-4 bg-[#F3E9EC]/80 dark:bg-[#00030E]/70 border border-[#2C1B2F]/12 dark:border-[#B47A9A]/14 flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-[#5E3A5C]/15 dark:bg-[#5E3A5C]/40 text-[#2C1B2F] dark:text-[#B47A9A] flex items-center justify-center shrink-0">
            <Icon size={17} strokeWidth={1.6} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-semibold text-[#16131A] dark:text-[#F3E9EC]">
                {step.title}
              </h3>
              <span className="text-[11px] font-mono-tabular text-[#6A5F72] dark:text-[#8E8A98] shrink-0">
                {index + 1}/{TOUR_STEPS.length}
              </span>
            </div>
            <p className="text-[13px] text-[#4A4150] dark:text-[#B8B2BF] leading-relaxed mt-1">
              {step.summary}
            </p>
          </div>
        </div>

        <ul className="flex flex-col gap-1.5 pl-12 text-[12px] text-[#6A5F72] dark:text-[#8E8A98]">
          {step.points.map((pt) => (
            <li key={pt} className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#5E3A5C] dark:bg-[#B47A9A] shrink-0 mt-1.5" />
              <span>{pt}</span>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-between pt-1 pl-12">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6A5F72] dark:text-[#8E8A98]">
            <Users size={12} strokeWidth={1.6} />
            <span>Revisit anytime in About</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              disabled={index === 0}
              aria-label="Previous tour step"
              className="w-7 h-7 rounded-md border border-[#2C1B2F]/15 dark:border-[#B47A9A]/15 flex items-center justify-center text-[#4A4150] dark:text-[#8E8A98] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft size={14} strokeWidth={1.6} />
            </button>
            <button
              type="button"
              onClick={() => setIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
              disabled={index === TOUR_STEPS.length - 1}
              aria-label="Next tour step"
              className="w-7 h-7 rounded-md border border-[#2C1B2F]/15 dark:border-[#B47A9A]/15 flex items-center justify-center text-[#4A4150] dark:text-[#8E8A98] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronRight size={14} strokeWidth={1.6} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
