import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Cookie, FileText, Film, Info, ShieldCheck } from 'lucide-react'
import { NotchCard, EvolvmLogo } from '../design'
import DownloadAppCard from '../components/DownloadAppCard'
import AppTour from '../components/AppTour'
import { cn } from '../lib/utils'

const SECTIONS = [
  {
    id: 'about',
    label: 'About',
    title: 'About Evolvm',
    icon: Info,
    items: [
      'Evolvm is a focused workspace for projects, task checklists, calendars, collaborative notes, and scheduled meetings.',
      'Built for speed and visual calm across desktop and phone, with real-time synchronization powered by Firebase.',
    ],
  },
  {
    id: 'terms',
    label: 'Terms',
    title: 'Terms of service',
    icon: FileText,
    items: [
      'By accessing Evolvm, you agree to use the workspace lawfully and respect the access permissions of shared projects and team members.',
      'You retain ownership of all tasks, notes, canvases, and meeting metadata you create within your workspace.',
      'Service availability is provided on a best-effort basis; avoid storing regulated secrets or sensitive credentials inside plain notes.',
    ],
  },
  {
    id: 'privacy',
    label: 'Privacy',
    title: 'Privacy policy',
    icon: ShieldCheck,
    items: [
      'We collect only the account information required for authentication and collaboration (display name, email address, and selected avatar).',
      'Workspace data is scoped to project leaders and invited members. Private notes and private meetings remain visible only to their creator.',
      'We do not sell personal data or share workspace contents with third-party advertisers.',
    ],
  },
  {
    id: 'cookies',
    label: 'Cookies',
    title: 'Cookie & local storage policy',
    icon: Cookie,
    items: [
      'Evolvm uses essential authentication tokens and browser localStorage strictly to keep you signed in and remember your theme and avatar preferences.',
      'No third-party advertising or cross-site tracking cookies are used.',
    ],
  },
]

export default function AboutPage({ initialTab = 'all' }) {
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState(initialTab)

  const visibleSections =
    activeTab === 'all' ? SECTIONS : SECTIONS.filter((s) => s.id === activeTab)

  return (
    <div className="min-h-screen relative overflow-hidden bg-[#F7F7F4] dark:bg-[#151514] text-[#20201F] dark:text-[#F3F3EE] font-sans">
      <div className="relative z-10 max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col gap-5">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="h-9 px-3.5 rounded-full cut-box inline-flex items-center gap-2 text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6] hover:text-[#20201F] dark:hover:text-[#F3F3EE] transition-colors cursor-pointer"
          >
            <ArrowLeft size={15} strokeWidth={1.6} />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="px-3.5 py-1.5 rounded-full cut-box flex items-center cursor-pointer"
          >
            <EvolvmLogo size={22} textClassName="text-[14px]" />
          </button>
        </header>

        {/* Credits & Founder Card */}
        <NotchCard
          corner="tr"
          notchWidth={96}
          notchHeight={42}
          notch={
            <span className="px-3 h-7 rounded-full bg-[#5E3A5C] text-[#F3F3EE] text-[11px] font-mono-tabular font-medium flex items-center justify-center">
              CREDITS
            </span>
          }
          contentClassName="p-6 flex flex-col gap-4"
        >
          <div className="pr-24">
            <span className="text-[11px] font-mono-tabular text-[#5E3A5C] dark:text-[#A1A19A]">
              Evolvm Workspace
            </span>
            <h1 className="text-[24px] sm:text-[28px] font-semibold tracking-[-0.02em] text-[#20201F] dark:text-[#F3F3EE] mt-0.5">
              Credits, about &amp; policies
            </h1>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-black/[0.07] dark:border-white/[0.08]">
            <div className="rounded-xl px-3.5 py-2.5 bg-white/60 dark:bg-[#151514]/60 border border-black/[0.05] dark:border-white/[0.06]">
              <div className="text-[11px] text-[#737373] dark:text-[#85858b]">Founder</div>
              <div className="text-[14px] font-semibold text-[#20201F] dark:text-[#F3F3EE] mt-0.5">
                Aarav
              </div>
            </div>
            <div className="rounded-xl px-3.5 py-2.5 bg-white/60 dark:bg-[#151514]/60 border border-black/[0.05] dark:border-white/[0.06]">
              <div className="text-[11px] text-[#737373] dark:text-[#85858b]">Product</div>
              <div className="text-[14px] font-medium text-[#20201F] dark:text-[#F3F3EE] mt-0.5">
                Evolvm
              </div>
            </div>
            <div className="rounded-xl px-3.5 py-2.5 bg-white/60 dark:bg-[#151514]/60 border border-black/[0.05] dark:border-white/[0.06]">
              <div className="text-[11px] text-[#737373] dark:text-[#85858b]">Design &amp; Eng</div>
              <div className="text-[14px] font-medium text-[#20201F] dark:text-[#F3F3EE] mt-0.5">
                Aarav
              </div>
            </div>
          </div>
        </NotchCard>

        {/* Section Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[{ id: 'all', label: 'All' }, ...SECTIONS.map((s) => ({ id: s.id, label: s.label }))].map(
            (tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'h-8 px-3.5 rounded-full text-[12px] font-medium transition-all cursor-pointer',
                  activeTab === tab.id
                    ? 'bg-[#5E3A5C] text-[#F3F3EE]'
                    : 'cut-box text-[#525252] dark:text-[#a1a1a6] hover:text-[#20201F] dark:hover:text-[#F3F3EE]'
                )}
              >
                {tab.label}
              </button>
            )
          )}
        </div>

        {/* Policy & About Sections */}
        <div className="flex flex-col gap-4 pb-8">
          {(activeTab === 'all' || activeTab === 'about') && (
            <>
              <NotchCard
            corner="tr"
            notchWidth={112}
            notchHeight={42}
            notch={
              <span className="px-3 h-7 rounded-full bg-[#5E3A5C] text-[#F3F3EE] text-[11px] font-mono-tabular font-medium inline-flex items-center gap-1.5">
                <Film size={12} strokeWidth={1.6} aria-hidden="true" />
                <span>0:20 FILM</span>
              </span>
            }
            contentClassName="p-5 sm:p-6 flex flex-col gap-3.5"
          >
            <div className="pr-24">
              <h2 className="text-[16px] font-semibold text-[#20201F] dark:text-[#F3F3EE]">
                Evolvm in 20 seconds
              </h2>
              <p className="text-[13px] text-[#525252] dark:text-[#a1a1a6] mt-0.5">
                Workspaces, checklists, daily standups, calendar, notes, and Android APK.
              </p>
            </div>
            <video
              controls
              playsInline
              preload="metadata"
              poster="/evolvm-launch.jpg"
              src="/evolvm-launch.mp4"
              className="w-full aspect-video rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-[#151514]"
            />
          </NotchCard>
          <DownloadAppCard />
          <NotchCard
            corner="tr"
            notchWidth={96}
            notchHeight={42}
            notch={
              <span className="px-3 h-7 rounded-full bg-[#5E3A5C] text-[#F3F3EE] text-[11px] font-mono-tabular font-medium flex items-center justify-center">
                GUIDE
              </span>
            }
            contentClassName="p-5 sm:p-6 flex flex-col gap-3.5"
          >
            <div className="pr-24">
              <h2 className="text-[16px] font-semibold text-[#20201F] dark:text-[#F3F3EE]">
                How to use Evolvm
              </h2>
              <p className="text-[13px] text-[#525252] dark:text-[#a1a1a6] mt-0.5">
                Step-by-step tour of projects, tasks, calendar, notes, and notifications.
              </p>
            </div>
                <AppTour />
              </NotchCard>
            </>
          )}
          {visibleSections.map((section) => {
            const Icon = section.icon
            return (
              <NotchCard
                key={section.id}
                corner="tr"
                notchWidth={52}
                notchHeight={44}
                notch={
                  <span
                    className="w-8 h-8 rounded-full cut-box flex items-center justify-center text-[#5E3A5C] dark:text-[#A1A19A]"
                    aria-hidden="true"
                  >
                    <Icon size={14} strokeWidth={1.6} />
                  </span>
                }
                contentClassName="p-5 sm:p-6 flex flex-col gap-3"
              >
                <h2 className="text-[16px] font-semibold text-[#20201F] dark:text-[#F3F3EE] pr-12">
                  {section.title}
                </h2>
                <div className="flex flex-col gap-2">
                  {section.items.map((line, i) => (
                    <p
                      key={i}
                      className="text-[13px] leading-relaxed text-[#525252] dark:text-[#a1a1a6]"
                    >
                      {line}
                    </p>
                  ))}
                </div>
              </NotchCard>
            )
          })}
        </div>
      </div>
    </div>
  )
}
