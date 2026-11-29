import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../../lib/utils'

export default function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  destructive = false,
}) {
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/50"
      role="dialog"
      aria-modal="true"
    >
      <div className="fixed inset-0" onClick={onClose} />
      <div className="relative bg-white dark:bg-[#0B0E1A] rounded-xl border border-[#2C1B2F]/12 dark:border-[#B47A9A]/16 shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:shadow-none w-full max-w-sm overflow-hidden">
        <div className="p-6">
          <h3 className="text-[16px] font-semibold text-[#16131A] dark:text-[#F3E9EC] mb-1.5">
            {title}
          </h3>
          <p className="text-[14px] text-[#4A4150] dark:text-[#B8B2BF] leading-relaxed">
            {message}
          </p>
        </div>
        <div className="px-6 py-4 bg-[#F7F4F6] dark:bg-[#00030E]/60 flex items-center justify-end gap-2 border-t border-[#2C1B2F]/10 dark:border-[#B47A9A]/14">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg text-[13px] font-medium text-[#4A4150] dark:text-[#8E8A98] hover:bg-[#2C1B2F]/[0.06] dark:hover:bg-[#B47A9A]/[0.08] transition-colors cursor-pointer"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm?.()
              onClose()
            }}
            className={cn(
              'h-9 px-4 rounded-lg text-[13px] font-medium transition-colors cursor-pointer',
              destructive
                ? 'bg-[#8F2D42] text-[#F3E9EC] hover:bg-[#7A2437] dark:bg-[#5E2336] dark:text-[#F3E9EC] dark:border dark:border-[#B47A9A]/30 dark:hover:bg-[#732B42]'
                : 'bg-[#5E3A5C] text-[#F3E9EC] hover:bg-[#7A4D78]'
            )}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
