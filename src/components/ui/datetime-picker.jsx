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
        className="h-10 w-full flex items-center gap-2.5 bg-[#fafafa] dark:bg-[#15192B] border border-[#2C1B2F]/15 dark:border-[#B47A9A]/15 rounded-lg px-3 text-[14px] text-[#16131A] dark:text-[#F3E9EC] cursor-pointer hover:border-[#5E3A5C]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E3A5C] transition-colors text-left"
      >
        <CalendarIcon size={16} strokeWidth={1.5} className="text-[#6A5F72] dark:text-[#8E8A98] shrink-0" />
        <span className={cn('flex-1 truncate font-mono-tabular text-[13px]', !value && 'text-[#6A5F72] dark:text-[#8E8A98] font-sans')}>
          {displayLabel}
        </span>
        <Clock size={16} strokeWidth={1.5} className="text-[#6A5F72] dark:text-[#8E8A98] shrink-0" />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={popupRef}
            role="dialog"
            aria-label="Choose date and time"
            style={{ top: coords.top, left: coords.left, width: coords.width }}
            className="fixed z-[9999] bg-white dark:bg-[#0B0E1A] border border-[#2C1B2F]/15 dark:border-[#B47A9A]/20 rounded-xl shadow-[0_16px_40px_-10px_rgba(0,0,0,0.22)] dark:shadow-[0_18px_44px_-10px_rgba(0,0,0,0.65)] overflow-hidden"
          >
            <div className="flex items-center justify-between p-2 border-b border-[#2C1B2F]/10 dark:border-[#B47A9A]/12 bg-[#F3E9EC] dark:bg-[#00030E]">
              <div className="flex gap-1 p-0.5 bg-white/80 dark:bg-[#0B0E1A] rounded-lg border border-[#2C1B2F]/10 dark:border-[#B47A9A]/10">
                {['date', 'time'].map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setMode(tab)}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors cursor-pointer',
                      mode === tab
                        ? 'bg-[#5E3A5C] text-[#F3E9EC]'
                        : 'text-[#6A5F72] dark:text-[#8E8A98] hover:text-[#16131A] dark:hover:text-[#F3E9EC]'
                    )}
                  >
                    {tab === 'date' ? 'Date' : 'Time'}
                  </button>
                ))}
              </div>
              <span className="text-[12px] font-mono-tabular text-[#6A5F72] dark:text-[#B47A9A] pr-1">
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
                      className="p-1.5 rounded-md hover:bg-[#2C1B2F]/[0.06] dark:hover:bg-[#B47A9A]/[0.08] text-[#4A4150] dark:text-[#8E8A98] cursor-pointer"
                    >
                      <ChevronLeft size={16} strokeWidth={1.5} />
                    </button>
                    <span className="text-[13px] font-medium text-[#16131A] dark:text-[#F3E9EC]">
                      {MONTHS[viewDate.getMonth()]} {viewDate.getFullYear()}
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))}
                      aria-label="Next month"
                      className="p-1.5 rounded-md hover:bg-[#2C1B2F]/[0.06] dark:hover:bg-[#B47A9A]/[0.08] text-[#4A4150] dark:text-[#8E8A98] cursor-pointer"
                    >
                      <ChevronRight size={16} strokeWidth={1.5} />
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {DAYS_OF_WEEK.map((d) => (
                      <div key={d} className="text-[11px] font-medium text-[#6A5F72] dark:text-[#8E8A98] text-center py-1">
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
                                  ? 'text-[#6A5F72]/35 dark:text-[#8E8A98]/30 cursor-not-allowed'
                                  : 'cursor-pointer',
                                !disabled && isSelected(day)
                                  ? 'bg-[#5E3A5C] text-[#F3E9EC] font-medium'
                                  : !disabled && isToday(day)
                                    ? 'bg-[#EFEAEF] dark:bg-[#15192B] text-[#16131A] dark:text-[#F3E9EC] font-medium'
                                    : !disabled && 'text-[#4A4150] dark:text-[#B8B2BF] hover:bg-[#2C1B2F]/[0.08] dark:hover:bg-[#B47A9A]/[0.1]'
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
                    <span className="text-[12px] text-[#6A5F72] dark:text-[#8E8A98]">Hour</span>
                    <div className="h-36 w-14 overflow-y-auto no-scrollbar rounded-lg border border-[#2C1B2F]/12 dark:border-[#B47A9A]/12 bg-[#F3E9EC] dark:bg-[#00030E]">
                      {Array.from({ length: 24 }, (_, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => handleTimeChange('hour', i)}
                          className={cn(
                            'w-full h-8 flex items-center justify-center text-[13px] font-mono-tabular transition-colors cursor-pointer',
                            draftDate.getHours() === i
                              ? 'bg-[#5E3A5C] text-[#F3E9EC] font-medium'
                              : 'text-[#4A4150] dark:text-[#B8B2BF] hover:bg-[#2C1B2F]/[0.08] dark:hover:bg-[#B47A9A]/[0.1]'
                          )}
                        >
                          {String(i).padStart(2, '0')}
                        </button>
                      ))}
                    </div>
                  </div>
                  <span className="text-[14px] font-mono-tabular text-[#6A5F72] dark:text-[#8E8A98] mt-5">:</span>
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[12px] text-[#6A5F72] dark:text-[#8E8A98]">Min</span>
                    <div className="h-36 w-14 overflow-y-auto no-scrollbar rounded-lg border border-[#2C1B2F]/12 dark:border-[#B47A9A]/12 bg-[#F3E9EC] dark:bg-[#00030E]">
                      {Array.from({ length: 12 }, (_, i) => i * 5).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => handleTimeChange('minute', m)}
                          className={cn(
                            'w-full h-8 flex items-center justify-center text-[13px] font-mono-tabular transition-colors cursor-pointer',
                            draftDate.getMinutes() === m
                              ? 'bg-[#5E3A5C] text-[#F3E9EC] font-medium'
                              : 'text-[#4A4150] dark:text-[#B8B2BF] hover:bg-[#2C1B2F]/[0.08] dark:hover:bg-[#B47A9A]/[0.1]'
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

            <div className="p-2.5 bg-[#F3E9EC] dark:bg-[#00030E] border-t border-[#2C1B2F]/10 dark:border-[#B47A9A]/12 flex gap-2">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="flex-1 h-8 rounded-lg text-[13px] font-medium text-[#4A4150] dark:text-[#8E8A98] hover:bg-[#2C1B2F]/[0.06] dark:hover:bg-[#B47A9A]/[0.08] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="flex-1 h-8 rounded-lg text-[13px] font-medium bg-[#5E3A5C] text-[#F3E9EC] hover:bg-[#2C1B2F] transition-colors cursor-pointer"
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
