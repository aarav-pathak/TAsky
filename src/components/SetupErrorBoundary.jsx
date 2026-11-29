import { Component } from 'react'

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

  handleRecover = () => {
    this.setState({ hasError: false })
    if (window.location.pathname !== '/dashboard') {
      window.location.assign('/dashboard')
    } else {
      window.location.reload()
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F1F5F2] dark:bg-[#102B24] text-[#141917] dark:text-[#F1F5F2] p-6 font-sans">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#171B19] border border-[#1B4335]/15 dark:border-[#95D5B2]/15 p-7 text-center flex flex-col items-center gap-4 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-[#2D6A4F]/15 dark:bg-[#2D6A4F]/35 text-[#1B4335] dark:text-[#95D5B2] flex items-center justify-center font-semibold text-[16px]">
            TF
          </div>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[18px] font-semibold tracking-[-0.01em]">
              Let&apos;s get you back to your workspace
            </h1>
            <p className="text-[13px] text-[#5C6B64] dark:text-[#94A89E] leading-relaxed">
              This view hit a temporary hiccup. Refresh or return to Projects to continue normally.
            </p>
          </div>
          <div className="flex items-center gap-2.5 w-full pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex-1 h-10 rounded-lg border border-[#1B4335]/15 dark:border-[#95D5B2]/15 bg-white dark:bg-[#1E2824] text-[13px] font-medium hover:bg-[#F1F5F2] dark:hover:bg-[#26332E] transition-colors cursor-pointer"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={this.handleRecover}
              className="flex-1 h-10 rounded-lg bg-[#2D6A4F] text-[#F1F5F2] text-[13px] font-medium hover:bg-[#1B4335] transition-colors cursor-pointer"
            >
              Go to Projects
            </button>
          </div>
        </div>
      </div>
    )
  }
}
