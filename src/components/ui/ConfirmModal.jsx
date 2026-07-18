import { cn } from '../../lib/utils'
import { createPortal } from 'react-dom'

export default function ConfirmModal({ isOpen, onClose, onConfirm, title, message, confirmText = "Confirm", cancelText = "Cancel", destructive = false }) {
  if (!isOpen) return null

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/60">
      <div 
        className="fixed inset-0" 
        onClick={onClose}
      />
      <div className="relative bg-white dark:bg-steel-800 rounded-2xl shadow-xl border border-steel-200 dark:border-steel-700 w-full max-w-sm overflow-hidden">
        <div className="p-6">
          <h3 className="text-lg font-bold text-steel-900 dark:text-steel-100 mb-2">{title}</h3>
          <p className="text-sm text-steel-500 dark:text-steel-400">{message}</p>
        </div>
        <div className="px-6 py-4 bg-steel-50 dark:bg-steel-900/50 flex items-center justify-end gap-3 border-t border-steel-100 dark:border-steel-700">
          <button 
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-bold text-steel-600 dark:text-steel-300 hover:bg-steel-200 dark:hover:bg-steel-700 transition-colors"
          >
            {cancelText}
          </button>
          <button 
            onClick={() => { onConfirm(); onClose(); }}
            className={cn(
              "px-4 py-2 rounded-xl text-sm font-bold text-white transition-colors shadow-sm",
              destructive 
                ? "bg-rose-500 hover:bg-rose-600" 
                : "bg-emerald-500 hover:bg-emerald-600"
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
