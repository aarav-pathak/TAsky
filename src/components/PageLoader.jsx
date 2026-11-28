import { useEffect, useState } from 'react'
import { TaskFlowLogo } from '../design'

const STATIONS = [100, 200, 300, 400, 500, 600, 700, 800, 900]
const TICKS = Array.from({ length: 45 }, (_, i) => i)

export default function PageLoader() {
  const [dial, setDial] = useState(0)

  useEffect(() => {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) return

    let rafId = 0
    const start = performance.now()

    const tick = (now) => {
      const elapsed = (now - start) / 1000
      // Slow-mo station sweep: linear drift + sinusoidal dwell at each 100-unit mark
      const continuous = elapsed * 1.15
      const eased = continuous - Math.sin(continuous * Math.PI * 2) * 0.14
      setDial(eased)
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [])

  const stationIndex = Math.floor(dial) % STATIONS.length
  const frac = dial - Math.floor(dial)
  // Smooth S-curve transition between adjacent station labels
  const smoothFrac = frac * frac * (3 - 2 * frac)

  const prevVal = STATIONS[(stationIndex - 1 + STATIONS.length) % STATIONS.length]
  const currVal = STATIONS[stationIndex]
  const nextVal = STATIONS[(stationIndex + 1) % STATIONS.length]

  const liveNumber = Math.round(currVal + smoothFrac * 100)
  const tickOffset = -(frac * 60) % 60

  return (
    <div
      className="min-h-screen w-full bg-[#fafafa] dark:bg-[#0c0d0e] text-[#171717] dark:text-[#ededed] flex flex-col items-center justify-center px-6 select-none overflow-hidden"
      role="status"
      aria-label="Loading"
    >
      <div className="w-full max-w-[420px] flex flex-col items-center gap-7">
        <TaskFlowLogo size={24} textClassName="text-[14px]" />

        {/* Radio Dial Numbers */}
        <div
          className="relative w-full h-20 flex items-center justify-center overflow-hidden"
          style={{
            WebkitMaskImage:
              'linear-gradient(to right, transparent 0%, black 22%, black 78%, transparent 100%)',
            maskImage:
              'linear-gradient(to right, transparent 0%, black 22%, black 78%, transparent 100%)',
          }}
        >
          <span
            aria-hidden="true"
            style={{ transform: `translateX(${-128 - smoothFrac * 36}px)` }}
            className="absolute text-[36px] sm:text-[44px] font-semibold font-mono-tabular tracking-[-0.03em] text-black/20 dark:text-white/20 blur-[1.2px] transition-none"
          >
            {prevVal}
          </span>

          <span className="relative z-10 text-[52px] sm:text-[62px] font-semibold font-mono-tabular tracking-[-0.04em] leading-none text-[#171717] dark:text-white">
            {liveNumber}
          </span>

          <span
            aria-hidden="true"
            style={{ transform: `translateX(${128 - smoothFrac * 36}px)` }}
            className="absolute text-[36px] sm:text-[44px] font-semibold font-mono-tabular tracking-[-0.03em] text-black/20 dark:text-white/20 blur-[1.2px] transition-none"
          >
            {nextVal}
          </span>
        </div>

        {/* Horizontal Tick Ruler + Center Needle */}
        <div
          className="relative w-full h-9 flex items-center justify-center overflow-hidden"
          style={{
            WebkitMaskImage:
              'linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%)',
            maskImage:
              'linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%)',
          }}
        >
          <div
            style={{ transform: `translateX(${tickOffset}px)` }}
            className="flex items-center gap-[10px]"
          >
            {TICKS.map((i) => {
              const isMajor = i % 5 === 0
              return (
                <span
                  key={i}
                  className={
                    isMajor
                      ? 'w-[1.5px] h-5 bg-black/40 dark:bg-white/45 shrink-0'
                      : 'w-[1px] h-2.5 bg-black/15 dark:bg-white/20 shrink-0'
                  }
                />
              )
            })}
          </div>

          {/* Fixed Center Needle */}
          <span
            aria-hidden="true"
            className="absolute left-1/2 -translate-x-1/2 w-[2px] h-8 rounded-full bg-[#235347] dark:bg-[#DAF1DE] shadow-[0_0_12px_rgba(35,83,71,0.45)] dark:shadow-[0_0_12px_rgba(218,241,222,0.4)]"
          />
        </div>

        <p className="text-[12px] font-mono-tabular text-[#737373] dark:text-[#85858b] tracking-wide">
          Loading workspace
        </p>
      </div>
    </div>
  )
}
