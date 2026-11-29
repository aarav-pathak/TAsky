import { useState } from 'react'
import { Download, Smartphone, X } from 'lucide-react'
import { NotchCard, TaskFlowMark } from '../design'
import { cn } from '../lib/utils'

const HIDE_KEY = 'taskflow_hide_apk_card'
const APK_URL = import.meta.env.VITE_ANDROID_APK_URL

export default function DownloadAppCard({ dismissible = false, className }) {
  const isNative =
    typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.())

  const [dismissed, setDismissed] = useState(() => {
    if (!dismissible || typeof window === 'undefined') return false
    try {
      return localStorage.getItem(HIDE_KEY) === '1'
    } catch {
      return false
    }
  })

  if (isNative || dismissed || !APK_URL) return null

  const handleDismiss = () => {
    setDismissed(true)
    try {
      localStorage.setItem(HIDE_KEY, '1')
    } catch {
      // Ignore storage errors
    }
  }

  return (
    <NotchCard
      corner="tr"
      notchWidth={96}
      notchHeight={42}
      notch={
        <span className="px-3 h-7 rounded-full bg-[#20201F] dark:bg-[#292926] border border-black/[0.08] dark:border-white/[0.1] text-[#F3F3EE] text-[11px] font-mono-tabular font-medium inline-flex items-center gap-1.5">
          <Smartphone size={12} strokeWidth={1.6} aria-hidden="true" />
          <span>ANDROID</span>
        </span>
      }
      className={cn('w-full', className)}
      contentClassName="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div className="flex items-start sm:items-center gap-3.5 pr-20 sm:pr-4">
        <TaskFlowMark size={38} className="rounded-xl" />
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#20201F] dark:text-[#F3F3EE]">
            Get TaskFlow for Android
          </h2>
          <p className="text-[13px] text-[#525252] dark:text-[#a1a1a6] mt-0.5 leading-snug">
            Install the native APK for offline local cache, instant launch, and full workspace sync.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 sm:pr-24">
        <a
          href={APK_URL}
          download="TaskFlow.apk"
          className="h-9 px-4 rounded-lg bg-[#5E3A5C] text-[#F3F3EE] text-[13px] font-medium inline-flex items-center justify-center gap-2 hover:bg-[#7A4D78] transition-colors"
        >
          <Download size={15} strokeWidth={1.6} aria-hidden="true" />
          <span>Download APK</span>
          <span className="text-[11px] font-mono-tabular opacity-75">15 MB</span>
        </a>

        {dismissible && (
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss Android app download card"
            className="w-9 h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center text-[#737373] dark:text-[#85858b] hover:text-[#20201F] dark:hover:text-[#F3F3EE] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <X size={15} strokeWidth={1.6} />
          </button>
        )}
      </div>
    </NotchCard>
  )
}
