import { Component } from 'react'
import { ArrowUpRight, RotateCw } from 'lucide-react'
import Herbarium404Background from './Herbarium404Background'
import errorImg from '../assets/error.png'
import { TaskFlowLogo } from '../design'

export function ErrorFallback({ onGoProjects } = {}) {
  const handleProjects = onGoProjects || (() => window.location.assign('/dashboard'))

  return (
    <div className="dark min-h-[100dvh] pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] relative overflow-hidden bg-[#0e0e0f] text-[#F3F3EE] flex flex-col justify-between p-5 md:p-10 font-sans">
      <Herbarium404Background imageSrc={errorImg} />

      {/* Top Bar */}
      <header className="relative z-10 flex items-center justify-between max-w-5xl w-full mx-auto">
        <button
          type="button"
          onClick={handleProjects}
          className="px-3.5 py-2 rounded-full bg-[#151514]/60 border border-white/[0.1] flex items-center cursor-pointer hover:border-white/[0.2] transition-colors"
        >
          <TaskFlowLogo size={24} textClassName="text-[14px] text-[#F3F3EE]" />
        </button>

        <span className="px-3 py-1.5 rounded-full bg-[#151514]/60 border border-white/[0.1] text-[12px] font-mono-tabular text-[#d8b46a]">
          Interrupted
        </span>
      </header>

      {/* Center Typography (no card box, matching 404 page) */}
      <main className="relative z-10 flex-1 flex items-center justify-center py-8">
        <div className="relative flex flex-col items-center text-center max-w-lg px-4">
          <div
            className="pointer-events-none absolute -inset-16 rounded-full bg-[radial-gradient(circle,rgba(14,14,15,0.74)_0%,rgba(14,14,15,0)_72%)]"
            aria-hidden="true"
          />

          <div className="relative flex flex-col items-center gap-4">
            <div className="font-mono-tabular text-[68px] sm:text-[88px] font-medium tracking-[-0.04em] leading-none text-[#f4efe4] drop-shadow-[0_4px_28px_rgba(216,180,106,0.22)] select-none">
              Oops
            </div>

            <h1 className="text-[22px] sm:text-[26px] font-medium tracking-[-0.02em] text-[#F3F3EE] drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)]">
              Something went wrong
            </h1>

            <p className="text-[14px] text-[#c4c4c8] max-w-sm leading-relaxed drop-shadow-[0_1px_8px_rgba(0,0,0,0.65)]">
              This view hit a temporary interruption. Refresh the page or return to your workspace.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleProjects}
                className="h-10 px-5 rounded-full bg-[#f4efe4] text-[#151514] text-[13px] font-medium inline-flex items-center gap-1.5 hover:bg-white transition-colors shadow-[0_6px_24px_rgba(0,0,0,0.35)] cursor-pointer"
              >
                <span>Back to projects</span>
                <ArrowUpRight size={15} strokeWidth={1.5} />
              </button>

              <button
                type="button"
                onClick={() => window.location.reload()}
                className="h-10 px-5 rounded-full bg-[#151514]/65 border border-white/[0.14] text-[#F3F3EE] text-[13px] font-medium inline-flex items-center gap-1.5 hover:bg-white/[0.1] transition-colors cursor-pointer"
              >
                <RotateCw size={14} strokeWidth={1.5} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>
      </main>

      <div className="relative z-10 h-4" />
    </div>
  )
}

export default class SetupErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error, info) {
    console.error('Recovered from UI error:', error, info)
  }

  handleGoProjects = () => {
    this.setState({ hasError: false })
    window.location.assign('/dashboard')
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return <ErrorFallback onGoProjects={this.handleGoProjects} />
  }
}
