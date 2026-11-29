import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import Herbarium404Background from '../components/Herbarium404Background'
import { TaskFlowLogo } from '../design'

export default function NotFoundPage() {
  const navigate = useNavigate()

  return (
    <div className="dark min-h-[100dvh] pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] relative overflow-hidden bg-[#0e0e0f] text-[#F3F3EE] flex flex-col justify-between p-5 md:p-10 font-sans">
      <Herbarium404Background />

      {/* Top Bar */}
      <header className="relative z-10 flex items-center justify-between max-w-5xl w-full mx-auto">
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="px-3.5 py-2 rounded-full bg-[#151514]/55 backdrop-blur-xl border border-white/[0.09] flex items-center cursor-pointer hover:border-white/[0.18] transition-colors"
        >
          <TaskFlowLogo size={24} textClassName="text-[14px] text-[#F3F3EE]" />
        </button>

        <span className="px-3 py-1.5 rounded-full bg-[#151514]/55 backdrop-blur-xl border border-white/[0.09] text-[12px] font-mono-tabular text-[#d8b46a]">
          Error 404
        </span>
      </header>

      {/* Center Typography (no card container) */}
      <main className="relative z-10 flex-1 flex items-center justify-center py-8">
        <div className="relative flex flex-col items-center text-center max-w-lg px-4">
          {/* Soft radial scrim for text legibility without any box */}
          <div
            className="pointer-events-none absolute -inset-16 rounded-full bg-[radial-gradient(circle,rgba(14,14,15,0.72)_0%,rgba(14,14,15,0)_72%)]"
            aria-hidden="true"
          />

          <div className="relative flex flex-col items-center gap-4">
            <div className="font-mono-tabular text-[72px] sm:text-[96px] font-medium tracking-[-0.04em] leading-none text-[#f4efe4] drop-shadow-[0_4px_28px_rgba(216,180,106,0.22)] select-none">
              404
            </div>

            <h1 className="text-[22px] sm:text-[26px] font-medium tracking-[-0.02em] text-[#F3F3EE] drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)]">
              404 Not Found
            </h1>

            <p className="text-[14px] text-[#c4c4c8] max-w-sm leading-relaxed drop-shadow-[0_1px_8px_rgba(0,0,0,0.65)]">
              The route you requested does not exist or has been moved.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="h-10 px-5 rounded-full bg-[#f4efe4] text-[#151514] text-[13px] font-medium inline-flex items-center gap-1.5 hover:bg-white transition-colors shadow-[0_6px_24px_rgba(0,0,0,0.35)] cursor-pointer"
              >
                <span>Back to projects</span>
                <ArrowUpRight size={15} strokeWidth={1.5} />
              </button>

              <button
                type="button"
                onClick={() => navigate(-1)}
                className="h-10 px-5 rounded-full bg-[#151514]/60 backdrop-blur-xl border border-white/[0.14] text-[#F3F3EE] text-[13px] font-medium inline-flex items-center gap-1.5 hover:bg-white/[0.1] transition-colors cursor-pointer"
              >
                <ArrowLeft size={15} strokeWidth={1.5} />
                <span>Go back</span>
              </button>
            </div>
          </div>
        </div>
      </main>

      <div className="relative z-10 h-4" />
    </div>
  )
}
