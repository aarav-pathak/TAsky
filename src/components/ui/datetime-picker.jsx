import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Calendar as CalendarIcon, Clock, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../../lib/utils'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const DAYS_OF_WEEK = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function parseDateSafe(value) {
  if (!value) return new Date()
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed
}

export default function DateTimePicker({ value, onChange, disablePast = true, className }) {
  const [isOpen, setIsOpen] = useState(false)
  const [mode, setMode] = useState('date')
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 280 })
  const triggerRef = useRef(null)
  const popupRef = useRef(null)

  const [draftDate, setDraftDate] = useState(() => parseDateSafe(value))
  const [viewDate, setViewDate] = useState(() => {
    const d = parseDateSafe(value)
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })

  useEffect(() => {
    if (!isOpen) return

    const updatePos = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const popupW = Math.min(288, window.innerWidth - 24)
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - popupW - 12))
      const estimatedH = 340
      const spaceBelow = window.innerHeight - rect.bottom
      const top =
        spaceBelow < estimatedH && rect.top > estimatedH
          ? Math.max(12, rect.top - estimatedH - 6)
          : Math.min(window.innerHeight - estimatedH - 12, rect.bottom + 6)
      setCoords({ top: Math.max(12, top), left, width: popupW })
    }

    updatePos()

    const handlePointerDown = (event) => {
      if (
        !triggerRef.current?.contains(event.target) &&
        !popupRef.current?.contains(event.target)
      ) {
        setIsOpen(false)
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', updatePos)
    window.addEventListener('scroll', updatePos, true)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', updatePos)
      window.removeEventListener('scroll', updatePos, true)
    }
  }, [isOpen])

  const openPicker = () => {
    const base = parseDateSafe(value)
    setDraftDate(base)
    setViewDate(new Date(base.getFullYear(), base.getMonth(), 1))
    setMode('date')
    setIsOpen((prev) => !prev)
  }

  const daysInMonth = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 0).getDate()
  const firstDay = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1).getDay()
  const days = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]

  const todayMidnight = new Date()
  todayMidnight.setHours(0, 0, 0, 0)

  const isPastDay = (day) => {
    if (!disablePast || !day) return false
    const d = new Date(viewDate.getFullYear(), viewDate.getMonth(), day)
    return d < todayMidnight
  }

  const handleDateSelect = (day) => {
    if (isPastDay(day)) return
    const next = new Date(draftDate)
    next.setFullYear(viewDate.getFullYear())
    next.setMonth(viewDate.getMonth())
    next.setDate(day)
    setDraftDate(next)
    setMode('time')
  }

  const handleTimeChange = (type, val) => {
    const next = new Date(draftDate)
    if (type === 'hour') next.setHours(val)
    if (type === 'minute') next.setMinutes(val)
    setDraftDate(next)
  }

  const handleApply = () => {
    const year = draftDate.getFullYear()
    const month = String(draftDate.getMonth() + 1).padStart(2, '0')
    const day = String(draftDate.getDate()).padStart(2, '0')
    const hours = String(draftDate.getHours()).padStart(2, '0')
    const minutes = String(draftDate.getMinutes()).padStart(2, '0')
    onChange(`${year}-${month}-${day}T${hours}:${minutes}`)
    setIsOpen(false)
  }

  const isSelected = (day) =>
    Boolean(day) &&
    draftDate.getDate() === day &&
    draftDate.getMonth() === viewDate.getMonth() &&
    draftDate.getFullYear() === viewDate.getFullYear()

  const isToday = (day) => {
    const today = new Date()
    return (
      Boolean(day) &&
      today.getDate() === day &&
      today.getMonth() === viewDate.getMonth() &&
      today.getFullYear() === viewDate.getFullYear()
    )
  }

  const displayLabel = value
    ? parseDateSafe(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
    : 'Select date and time'

  return (
    <div className={cn('relative w-full', className)}>
      <button
        ref={triggerRef}
        type="button"
        onClick={openPicker}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="h-10 w-full flex items-center gap-2.5 bg-[#fafafa] dark:bg-[#1E2824] border border-[#1B4335]/15 dark:border-[#95D5B2]/15 rounded-lg px-3 text-[14px] text-[#141917] dark:text-[#F1F5F2] cursor-pointer hover:border-[#2D6A4F]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2D6A4F] transition-colors text-left"
      >
        <CalendarIcon size={16} strokeWidth={1.5} className="text-[#5C6B64] dark:text-[#94A89E] shrink-0" />
        <span className={cn('flex-1 truncate font-mono-tabular text-[13px]', !value && 'text-[#5C6B64] dark:text-[#94A89E] font-sans')}>
          {displayLabel}
        </span>
        <Clock size={16} strokeWidth={1.5} className="text-[#5C6B64] dark:text-[#94A89E] shrink-0" />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={popupRef}
            role="dialog"
            aria-label="Choose date and time"
            style={{ top: coords.top, left: coords.left, width: coords.width }}
            className="fixed z-[9999] bg-white dark:bg-[#171B19] border border-[#1B4335]/15 dark:border-[#95D5B2]/20 rounded-xl shadow-[0_16px_40px_-10px_rgba(0,0,0,0.22)] dark:shadow-[0_18px_44px_-10px_rgba(0,0,0,0.65)] overflow-hidden"
          >
            <div className="flex items-center justify-between p-2 border-b border-[#1B4335]/10 dark:border-[#95D5B2]/12 bg-[#F1F5F2] dark:bg-[#102B24]">
              <div className="flex gap-1 p-0.5 bg-white/80 dark:bg-[#171B19] rounded-lg border border-[#1B4335]/10 dark:border-[#95D5B2]/10">
                {['date', 'time'].map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setMode(tab)}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors cursor-pointer',
                      mode === tab
                        ? 'bg-[#2D6A4F] text-[#F1F5F2]'
                        : 'text-[#5C6B64] dark:text-[#94A89E] hover:text-[#141917] dark:hover:text-[#F1F5F2]'
                    )}
                  >
                    {tab === 'date' ? 'Date' : 'Time'}
                  </button>
                ))}
              </div>
              <span className="text-[12px] font-mono-tabular text-[#5C6B64] dark:text-[#95D5B2] pr-1">
                {String(draftDate.getHours()).padStart(2, '0')}:{String(draftDate.getMinutes()).padStart(2, '0')}
              </span>
            </div>

            <div className="p-3">
              {mode === 'date' ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))}
                      aria-label="Previous month"
                      className="p-1.5 rounded-md hover:bg-[#1B4335]/[0.06] dark:hover:bg-[#95D5B2]/[0.08] text-[#3E4C46] dark:text-[#94A89E] cursor-pointer"
                    >
                      <ChevronLeft size={16} strokeWidth={1.5} />
                    </button>
                    <span className="text-[13px] font-medium text-[#141917] dark:text-[#F1F5F2]">
                      {MONTHS[viewDate.getMonth()]} {viewDate.getFullYear()}
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))}
                      aria-label="Next month"
                      className="p-1.5 rounded-md hover:bg-[#1B4335]/[0.06] dark:hover:bg-[#95D5B2]/[0.08] text-[#3E4C46] dark:text-[#94A89E] cursor-pointer"
                    >
                      <ChevronRight size={16} strokeWidth={1.5} />
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {DAYS_OF_WEEK.map((d) => (
                      <div key={d} className="text-[11px] font-medium text-[#5C6B64] dark:text-[#94A89E] text-center py-1">
                        {d}
                      </div>
                    ))}
                    {days.map((day, idx) => {
                      const disabled = isPastDay(day)
                      return (
                        <div key={idx} className="aspect-square flex items-center justify-center">
                          {day && (
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => handleDateSelect(day)}
                              className={cn(
                                'w-8 h-8 rounded-lg text-[12px] font-mono-tabular transition-colors',
                                disabled
                                  ? 'text-[#5C6B64]/35 dark:text-[#94A89E]/30 cursor-not-allowed'
                                  : 'cursor-pointer',
                                !disabled && isSelected(day)
                                  ? 'bg-[#2D6A4F] text-[#F1F5F2] font-medium'
                                  : !disabled && isToday(day)
                                    ? 'bg-[#E7EDE9] dark:bg-[#1E2824] text-[#141917] dark:text-[#F1F5F2] font-medium'
                                    : !disabled && 'text-[#3E4C46] dark:text-[#B7C7BF] hover:bg-[#1B4335]/[0.08] dark:hover:bg-[#95D5B2]/[0.1]'
                              )}
                            >
                              {day}
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-3 py-2">
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[12px] text-[#5C6B64] dark:text-[#94A89E]">Hour</span>
                    <div className="h-36 w-14 overflow-y-auto no-scrollbar rounded-lg border border-[#1B4335]/12 dark:border-[#95D5B2]/12 bg-[#F1F5F2] dark:bg-[#102B24]">
                      {Array.from({ length: 24 }, (_, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => handleTimeChange('hour', i)}
                          className={cn(
                            'w-full h-8 flex items-center justify-center text-[13px] font-mono-tabular transition-colors cursor-pointer',
                            draftDate.getHours() === i
                              ? 'bg-[#2D6A4F] text-[#F1F5F2] font-medium'
                              : 'text-[#3E4C46] dark:text-[#B7C7BF] hover:bg-[#1B4335]/[0.08] dark:hover:bg-[#95D5B2]/[0.1]'
                          )}
                        >
                          {String(i).padStart(2, '0')}
                        </button>
                      ))}
                    </div>
                  </div>
                  <span className="text-[14px] font-mono-tabular text-[#5C6B64] dark:text-[#94A89E] mt-5">:</span>
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[12px] text-[#5C6B64] dark:text-[#94A89E]">Min</span>
                    <div className="h-36 w-14 overflow-y-auto no-scrollbar rounded-lg border border-[#1B4335]/12 dark:border-[#95D5B2]/12 bg-[#F1F5F2] dark:bg-[#102B24]">
                      {Array.from({ length: 12 }, (_, i) => i * 5).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => handleTimeChange('minute', m)}
                          className={cn(
                            'w-full h-8 flex items-center justify-center text-[13px] font-mono-tabular transition-colors cursor-pointer',
                            draftDate.getMinutes() === m
                              ? 'bg-[#2D6A4F] text-[#F1F5F2] font-medium'
                              : 'text-[#3E4C46] dark:text-[#B7C7BF] hover:bg-[#1B4335]/[0.08] dark:hover:bg-[#95D5B2]/[0.1]'
                          )}
                        >
                          {String(m).padStart(2, '0')}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="p-2.5 bg-[#F1F5F2] dark:bg-[#102B24] border-t border-[#1B4335]/10 dark:border-[#95D5B2]/12 flex gap-2">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="flex-1 h-8 rounded-lg text-[13px] font-medium text-[#3E4C46] dark:text-[#94A89E] hover:bg-[#1B4335]/[0.06] dark:hover:bg-[#95D5B2]/[0.08] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="flex-1 h-8 rounded-lg text-[13px] font-medium bg-[#2D6A4F] text-[#F1F5F2] hover:bg-[#1B4335] transition-colors cursor-pointer"
              >
                Apply
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
