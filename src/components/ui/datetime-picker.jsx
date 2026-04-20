import React, { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Calendar as CalendarIcon, Clock, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { cn } from '../../lib/utils'

export default function DateTimePicker({ value, onChange, className }) {
  const [isOpen, setIsOpen] = useState(false)
  const [mode, setMode] = useState('date') // 'date' | 'time'
  const containerRef = useRef(null)

  // Parse initial value or default to now
  const initialDate = value ? new Date(value) : new Date()
  const [currentViewDate, setCurrentViewDate] = useState(new Date(initialDate.getFullYear(), initialDate.getMonth(), 1))
  const [selectedDate, setSelectedDate] = useState(initialDate)

  // Sync state when value prop changes externally
  useEffect(() => {
    if (value) {
      const d = new Date(value)
      setSelectedDate(d)
      setCurrentViewDate(new Date(d.getFullYear(), d.getMonth(), 1))
    }
  }, [value])

  // Handle click outside to close
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ]

  const daysOfWeek = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

  const getDaysInMonth = (year, month) => new Date(year, month + 1, 0).getDate()
  const getFirstDayOfMonth = (year, month) => new Date(year, month, 1).getDay()

  const handlePrevMonth = () => {
    setCurrentViewDate(new Date(currentViewDate.getFullYear(), currentViewDate.getMonth() - 1, 1))
  }

  const handleNextMonth = () => {
    setCurrentViewDate(new Date(currentViewDate.getFullYear(), currentViewDate.getMonth() + 1, 1))
  }

  const handleDateSelect = (day) => {
    const newDate = new Date(selectedDate)
    newDate.setFullYear(currentViewDate.getFullYear())
    newDate.setMonth(currentViewDate.getMonth())
    newDate.setDate(day)
    setSelectedDate(newDate)
    setMode('time') // Auto-switch to time for better flow
  }

  const handleTimeChange = (type, val) => {
    const newDate = new Date(selectedDate)
    if (type === 'hour') newDate.setHours(parseInt(val))
    if (type === 'minute') newDate.setMinutes(parseInt(val))
    setSelectedDate(newDate)
  }

  const handleApply = () => {
    // Format to YYYY-MM-DDTHH:mm for datetime-local compatibility
    const year = selectedDate.getFullYear()
    const month = String(selectedDate.getMonth() + 1).padStart(2, '0')
    const day = String(selectedDate.getDate()).padStart(2, '0')
    const hours = String(selectedDate.getHours()).padStart(2, '0')
    const minutes = String(selectedDate.getMinutes()).padStart(2, '0')
    
    const formatted = `${year}-${month}-${day}T${hours}:${minutes}`
    onChange(formatted)
    setIsOpen(false)
  }

  const daysInMonth = getDaysInMonth(currentViewDate.getFullYear(), currentViewDate.getMonth())
  const firstDay = getFirstDayOfMonth(currentViewDate.getFullYear(), currentViewDate.getMonth())
  
  const days = []
  // Empty slots for first week
  for (let i = 0; i < firstDay; i++) days.push(null)
  // Month days
  for (let i = 1; i <= daysInMonth; i++) days.push(i)

  const isSelected = (day) => {
    return day && 
           selectedDate.getDate() === day && 
           selectedDate.getMonth() === currentViewDate.getMonth() && 
           selectedDate.getFullYear() === currentViewDate.getFullYear()
  }

  const isToday = (day) => {
    const today = new Date()
    return day && 
           today.getDate() === day && 
           today.getMonth() === currentViewDate.getMonth() && 
           today.getFullYear() === currentViewDate.getFullYear()
  }

  return (
    <div className={cn("relative w-full", className)} ref={containerRef}>
      {/* Trigger */}
      <div 
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-3 w-full bg-steel-50 dark:bg-steel-900 border border-steel-200 dark:border-steel-700 rounded-xl px-4 py-3 text-sm text-steel-800 dark:text-steel-100 cursor-pointer hover:border-steel-400 focus-within:ring-2 focus-within:ring-steel-200 dark:focus-within:ring-steel-800 transition-all shadow-sm"
      >
        <CalendarIcon className="w-4 h-4 text-steel-400" />
        <span className="flex-1 truncate">
          {value ? new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : "Pick Date & Time"}
        </span>
        <Clock className="w-4 h-4 text-steel-400" />
      </div>

      {/* Popover */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            className="absolute z-[100] mt-1 left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:right-0 w-[240px] bg-white dark:bg-steel-800 border border-steel-200 dark:border-steel-700 rounded-xl shadow-2xl overflow-hidden shadow-black/20"
          >
            {/* Header / Tabs */}
            <div className="flex items-center justify-between p-1 bg-steel-50/50 dark:bg-steel-900/50 border-b border-steel-100 dark:border-steel-700/50">
              <div className="flex gap-0.5 p-0.5 bg-steel-100 dark:bg-steel-800 rounded-lg">
                <button
                  onClick={() => setMode('date')}
                  className={cn(
                    "px-1.5 py-0.5 rounded-md text-[8px] font-bold uppercase tracking-wider transition-all",
                    mode === 'date' ? "bg-white dark:bg-steel-700 text-steel-900 dark:text-steel-100 shadow-sm" : "text-steel-400 hover:text-steel-600"
                  )}
                >
                  Date
                </button>
                <button
                  onClick={() => setMode('time')}
                  className={cn(
                    "px-1.5 py-0.5 rounded-md text-[8px] font-bold uppercase tracking-wider transition-all",
                    mode === 'time' ? "bg-white dark:bg-steel-700 text-steel-900 dark:text-steel-100 shadow-sm" : "text-steel-400 hover:text-steel-600"
                  )}
                >
                  Time
                </button>
              </div>
              <button 
                onClick={() => setIsOpen(false)}
                className="p-1.5 hover:bg-steel-100 dark:hover:bg-steel-700 rounded-lg text-steel-400 transition-colors"
                type="button"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2 bg-white dark:bg-steel-800">
              <motion.div
                key={mode}
                initial={{ opacity: 0, x: mode === 'date' ? -10 : 10 }}
                animate={{ opacity: 1, x: 0 }}
                className="min-h-[180px]"
              >
                {mode === 'date' ? (
                  <div className="flex flex-col gap-1.5">
                    {/* Month Picker */}
                    <div className="flex items-center justify-between px-0.5">
                      <button onClick={handlePrevMonth} type="button" className="p-0.5 hover:bg-steel-100 dark:hover:bg-steel-700 rounded transition-colors">
                        <ChevronLeft className="w-3 h-3 text-steel-600 dark:text-steel-300" />
                      </button>
                      <h4 className="text-[10px] font-bold text-steel-800 dark:text-steel-100">
                        {months[currentViewDate.getMonth()]} {currentViewDate.getFullYear()}
                      </h4>
                      <button onClick={handleNextMonth} type="button" className="p-0.5 hover:bg-steel-100 dark:hover:bg-steel-700 rounded transition-colors">
                        <ChevronRight className="w-3 h-3 text-steel-600 dark:text-steel-300" />
                      </button>
                    </div>

                    {/* Grid Header */}
                    <div className="grid grid-cols-7 gap-0.5">
                      {daysOfWeek.map(d => (
                        <div key={d} className="text-[7px] font-bold text-steel-400 text-center py-0.5 uppercase">{d}</div>
                      ))}
                    </div>

                    {/* Day Grid */}
                    <div className="grid grid-cols-7 gap-0.5">
                      {days.map((day, idx) => (
                        <div key={idx} className="aspect-square flex items-center justify-center p-0.5">
                          {day && (
                            <button
                              type="button"
                              onClick={() => handleDateSelect(day)}
                              className={cn(
                                "w-full h-full rounded-lg text-xs font-medium transition-all",
                                isSelected(day) 
                                  ? "bg-steel-800 dark:bg-steel-100 text-white dark:text-steel-900 shadow-md shadow-black/10 scale-105" 
                                  : isToday(day)
                                    ? "bg-steel-100 dark:bg-steel-700 text-steel-900 dark:text-steel-100 border border-steel-200 dark:border-steel-600"
                                    : "text-steel-600 dark:text-steel-400 hover:bg-steel-100 dark:hover:bg-steel-700/50"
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
                  <div className="flex flex-col items-center justify-center gap-3 h-full py-2">
                    <div className="flex items-center gap-1 bg-steel-50/50 dark:bg-steel-900/50 p-2 rounded-xl border border-steel-100 dark:border-steel-700/50">
                      {/* Hours Picker */}
                      <div className="flex flex-col items-center gap-1">
                        <span className="text-[7px] font-bold text-steel-400 uppercase tracking-widest mb-1">Hour</span>
                        <div className="h-24 w-10 overflow-y-auto scrollbar-hide flex flex-col items-center bg-white dark:bg-steel-800 rounded-lg border border-steel-100 dark:border-steel-700 snap-y snap-mandatory">
                          {Array.from({ length: 24 }).map((_, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => handleTimeChange('hour', i)}
                              className={cn(
                                "flex-shrink-0 w-full h-8 flex items-center justify-center text-xs font-bold transition-all snap-center",
                                selectedDate.getHours() === i 
                                  ? "bg-steel-800 dark:bg-steel-100 text-white dark:text-steel-900 scale-110 z-10" 
                                  : "text-steel-400 hover:bg-steel-50 dark:hover:bg-steel-700"
                              )}
                            >
                              {String(i).padStart(2, '0')}
                            </button>
                          ))}
                        </div>
                      </div>

                      <span className="text-sm font-bold text-steel-200 dark:text-steel-700 mt-4">:</span>

                      {/* Minutes Picker */}
                      <div className="flex flex-col items-center gap-1">
                        <span className="text-[7px] font-bold text-steel-400 uppercase tracking-widest mb-1">Min</span>
                        <div className="h-24 w-10 overflow-y-auto scrollbar-hide flex flex-col items-center bg-white dark:bg-steel-800 rounded-lg border border-steel-100 dark:border-steel-700 snap-y snap-mandatory">
                          {Array.from({ length: 60 }).map((_, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => handleTimeChange('minute', i)}
                              className={cn(
                                "flex-shrink-0 w-full h-8 flex items-center justify-center text-xs font-bold transition-all snap-center",
                                selectedDate.getMinutes() === i 
                                  ? "bg-steel-800 dark:bg-steel-100 text-white dark:text-steel-900 scale-110 z-10" 
                                  : "text-steel-400 hover:bg-steel-50 dark:hover:bg-steel-700"
                              )}
                            >
                              {String(i).padStart(2, '0')}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    
                    <div className="flex flex-col items-center gap-0.5">
                      <p className="text-[9px] text-steel-800 dark:text-steel-200 font-bold">
                        {selectedDate.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                      </p>
                      <p className="text-[10px] text-steel-400 font-medium italic">
                        at {selectedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
                      </p>
                    </div>
                  </div>
                )}
              </motion.div>
            </div>

            {/* Footer */}
            <div className="p-3 bg-steel-50/50 dark:bg-steel-900/50 border-t border-steel-100 dark:border-steel-700/50 flex gap-2">
               <button
                 type="button"
                 onClick={() => setIsOpen(false)}
                 className="flex-1 px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-steel-500 hover:text-steel-700 dark:hover:text-steel-300 transition-colors"
               >
                 Cancel
               </button>
               <button
                 type="button"
                 onClick={handleApply}
                 className="flex-1 px-4 py-2 text-[10px] font-bold uppercase tracking-widest bg-steel-800 dark:bg-steel-100 text-white dark:text-steel-900 rounded-lg hover:scale-[1.02] active:scale-95 transition-all shadow-md shadow-black/10"
               >
                 Set Date & Time
               </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
