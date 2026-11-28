import { useState, useEffect, useRef } from 'react'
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

export default function DateTimePicker({ value, onChange, className }) {
  const [isOpen, setIsOpen] = useState(false)
  const [mode, setMode] = useState('date')
  const containerRef = useRef(null)

  const [draftDate, setDraftDate] = useState(() => parseDateSafe(value))
  const [viewDate, setViewDate] = useState(() => {
    const d = parseDateSafe(value)
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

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

  const handleDateSelect = (day) => {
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
    <div className={cn('relative w-full', className)} ref={containerRef}>
      <button
        type="button"
        onClick={openPicker}
        className="h-10 w-full flex items-center gap-2.5 bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] rounded-lg px-3 text-[14px] text-[#171717] dark:text-[#ededed] cursor-pointer hover:border-black/20 dark:hover:border-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#235347] transition-colors text-left"
      >
        <CalendarIcon size={16} strokeWidth={1.5} className="text-[#737373] dark:text-[#85858b] shrink-0" />
        <span className={cn('flex-1 truncate font-mono-tabular text-[13px]', !value && 'text-[#737373] dark:text-[#85858b] font-sans')}>
          {displayLabel}
        </span>
        <Clock size={16} strokeWidth={1.5} className="text-[#737373] dark:text-[#85858b] shrink-0" />
      </button>

      {isOpen && (
        <div className="absolute z-50 mt-2 left-0 w-[272px] bg-white dark:bg-[#19191b] border border-black/[0.08] dark:border-white/[0.08] rounded-xl shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:shadow-none overflow-hidden">
          <div className="flex items-center justify-between p-2 border-b border-black/[0.08] dark:border-white/[0.08] bg-[#fafafa] dark:bg-[#141415]">
            <div className="flex gap-1 p-0.5 bg-[#f4f4f5] dark:bg-[#232325] rounded-lg">
              {['date', 'time'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setMode(tab)}
                  className={cn(
                    'px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors cursor-pointer',
                    mode === tab
                      ? 'bg-white dark:bg-[#19191b] text-[#171717] dark:text-[#ededed] shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                      : 'text-[#737373] dark:text-[#85858b] hover:text-[#171717] dark:hover:text-[#ededed]'
                  )}
                >
                  {tab === 'date' ? 'Date' : 'Time'}
                </button>
              ))}
            </div>
            <span className="text-[12px] font-mono-tabular text-[#737373] dark:text-[#85858b] pr-1">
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
                    className="p-1 rounded-md hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#525252] dark:text-[#a1a1a6] cursor-pointer"
                  >
                    <ChevronLeft size={16} strokeWidth={1.5} />
                  </button>
                  <span className="text-[13px] font-medium text-[#171717] dark:text-[#ededed]">
                    {MONTHS[viewDate.getMonth()]} {viewDate.getFullYear()}
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))}
                    className="p-1 rounded-md hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#525252] dark:text-[#a1a1a6] cursor-pointer"
                  >
                    <ChevronRight size={16} strokeWidth={1.5} />
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {DAYS_OF_WEEK.map((d) => (
                    <div key={d} className="text-[11px] font-medium text-[#737373] dark:text-[#85858b] text-center py-1">
                      {d}
                    </div>
                  ))}
                  {days.map((day, idx) => (
                    <div key={idx} className="aspect-square flex items-center justify-center">
                      {day && (
                        <button
                          type="button"
                          onClick={() => handleDateSelect(day)}
                          className={cn(
                            'w-8 h-8 rounded-lg text-[12px] font-mono-tabular transition-colors cursor-pointer',
                            isSelected(day)
                              ? 'bg-[linear-gradient(135deg,#235347_0%,#051F20_100%)] text-[#DAF1DE] font-medium'
                              : isToday(day)
                                ? 'bg-[#f4f4f5] dark:bg-[#232325] text-[#171717] dark:text-[#ededed] font-medium'
                                : 'text-[#525252] dark:text-[#a1a1a6] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                          )}
                        >
                          {day}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-3 py-2">
                <div className="flex flex-col items-center gap-1">
                  <span className="text-[12px] text-[#737373] dark:text-[#85858b]">Hour</span>
                  <div className="h-36 w-14 overflow-y-auto no-scrollbar rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#fafafa] dark:bg-[#141415]">
                    {Array.from({ length: 24 }, (_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleTimeChange('hour', i)}
                        className={cn(
                          'w-full h-8 flex items-center justify-center text-[13px] font-mono-tabular transition-colors cursor-pointer',
                          draftDate.getHours() === i
                            ? 'bg-[linear-gradient(135deg,#235347_0%,#051F20_100%)] text-[#DAF1DE] font-medium'
                            : 'text-[#525252] dark:text-[#a1a1a6] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                        )}
                      >
                        {String(i).padStart(2, '0')}
                      </button>
                    ))}
                  </div>
                </div>
                <span className="text-[14px] font-mono-tabular text-[#737373] dark:text-[#85858b] mt-5">:</span>
                <div className="flex flex-col items-center gap-1">
                  <span className="text-[12px] text-[#737373] dark:text-[#85858b]">Min</span>
                  <div className="h-36 w-14 overflow-y-auto no-scrollbar rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#fafafa] dark:bg-[#141415]">
                    {Array.from({ length: 12 }, (_, i) => i * 5).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleTimeChange('minute', m)}
                        className={cn(
                          'w-full h-8 flex items-center justify-center text-[13px] font-mono-tabular transition-colors cursor-pointer',
                          draftDate.getMinutes() === m
                            ? 'bg-[linear-gradient(135deg,#235347_0%,#051F20_100%)] text-[#DAF1DE] font-medium'
                            : 'text-[#525252] dark:text-[#a1a1a6] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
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

          <div className="p-2.5 bg-[#fafafa] dark:bg-[#141415] border-t border-black/[0.08] dark:border-white/[0.08] flex gap-2">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="flex-1 h-8 rounded-lg text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="flex-1 h-8 rounded-lg text-[13px] font-medium bg-[#171717] dark:bg-[#ededed] text-white dark:text-[#141415] hover:opacity-90 transition-opacity cursor-pointer"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
