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
      <div className="relative bg-white dark:bg-[#19191b] rounded-xl border border-black/[0.08] dark:border-white/[0.08] shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:shadow-none w-full max-w-sm overflow-hidden">
        <div className="p-6">
          <h3 className="text-[16px] font-semibold text-[#171717] dark:text-[#ededed] mb-1.5">
            {title}
          </h3>
          <p className="text-[14px] text-[#525252] dark:text-[#a1a1a6] leading-relaxed">
            {message}
          </p>
        </div>
        <div className="px-6 py-4 bg-[#fafafa] dark:bg-[#141415] flex items-center justify-end gap-2 border-t border-black/[0.08] dark:border-white/[0.08]">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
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
              'h-9 px-4 rounded-lg text-[13px] font-medium text-white transition-colors cursor-pointer',
              destructive
                ? 'bg-[#dc2626] hover:bg-[#b91c1c]'
                : 'bg-[linear-gradient(135deg,#235347_0%,#163832_58%,#051F20_100%)] text-[#DAF1DE] hover:brightness-110'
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
