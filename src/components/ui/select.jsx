import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '../../lib/utils'

export function Select({
  id,
  value,
  onChange,
  options = [],
  placeholder = 'Select',
  disabled = false,
  className,
  ariaLabel,
}) {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 180 })
  const triggerRef = useRef(null)
  const menuRef = useRef(null)

  const selected = options.find((opt) => opt.value === value)

  useEffect(() => {
    if (!open) return
    const updatePos = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const menuW = Math.max(rect.width, 190)
      const left = Math.min(rect.left, window.innerWidth - menuW - 12)
      const spaceBelow = window.innerHeight - rect.bottom
      const top = spaceBelow < 220 ? Math.max(12, rect.top - 210) : rect.bottom + 6
      setCoords({ top, left: Math.max(12, left), width: menuW })
    }
    updatePos()

    const handleClickOutside = (e) => {
      if (
        !triggerRef.current?.contains(e.target) &&
        !menuRef.current?.contains(e.target)
      ) {
        setOpen(false)
      }
    }
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKey)
    window.addEventListener('resize', updatePos)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKey)
      window.removeEventListener('resize', updatePos)
    }
  }, [open])

  return (
    <>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={cn(
          'h-9 px-3 rounded-xl text-[13px] font-medium bg-[#fafafa]/85 dark:bg-[#232325]/85 border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] flex items-center justify-between gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#235347] disabled:opacity-60 disabled:cursor-not-allowed',
          className
        )}
      >
        <span className="inline-flex items-center gap-2 truncate">
          {selected?.dot && <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', selected.dot)} />}
          <span className="truncate">{selected ? selected.label : placeholder}</span>
        </span>
        <ChevronDown
          size={14}
          strokeWidth={1.6}
          className={cn(
            'text-[#737373] dark:text-[#85858b] shrink-0 transition-transform duration-150',
            open && 'rotate-180'
          )}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{ top: coords.top, left: coords.left, width: coords.width }}
            className="fixed z-[9999] bg-white/95 dark:bg-[#1c1c1e]/95 backdrop-blur-xl border border-black/[0.08] dark:border-white/[0.1] grain-surface rounded-[18px] p-1.5 flex flex-col gap-1 max-h-[240px] overflow-y-auto no-scrollbar shadow-[0_16px_40px_-10px_rgba(0,0,0,0.22)] dark:shadow-[0_18px_44px_-10px_rgba(0,0,0,0.65)]"
          >
            {options.map((opt) => {
              const isSelected = opt.value === value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value)
                    setOpen(false)
                  }}
                  className={cn(
                    'w-full min-h-[36px] px-3 py-1.5 rounded-[12px] text-[13px] font-medium flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-[#235347]/15 dark:bg-[#235347]/40 text-[#163832] dark:text-[#DAF1DE]'
                      : 'bg-black/[0.03] dark:bg-white/[0.05] text-[#171717] dark:text-[#ededed] hover:bg-black/[0.07] dark:hover:bg-white/[0.1]'
                  )}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    {opt.dot && <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', opt.dot)} />}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {isSelected && (
                    <Check size={14} strokeWidth={2} className="text-[#235347] dark:text-[#8EB69B] shrink-0" />
                  )}
                </button>
              )
            })}
          </div>,
          document.body
        )}
    </>
  )
}
