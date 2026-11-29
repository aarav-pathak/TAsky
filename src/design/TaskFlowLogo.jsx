import { cn } from '../lib/utils'

export function TaskFlowMark({ size = 28, className }) {
  const iconSize = Math.round(size * 0.5)
  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        'rounded-lg bg-[#171717] dark:bg-[#ededed] text-white dark:text-[#141415] flex items-center justify-center shrink-0',
        className
      )}
    >
      <svg width={iconSize} height={iconSize} viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="5" height="5" rx="1" fill="currentColor" />
        <rect x="9" y="2" width="5" height="5" rx="1" fill="currentColor" opacity="0.45" />
        <rect x="2" y="9" width="5" height="5" rx="1" fill="currentColor" opacity="0.45" />
        <rect x="9" y="9" width="5" height="5" rx="1" fill="currentColor" />
      </svg>
    </span>
  )
}

export function TaskFlowLogo({ size = 28, showWordmark = true, className, textClassName }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <TaskFlowMark size={size} />
      {showWordmark && (
        <span
          className={cn(
            'text-[16px] font-semibold tracking-[-0.01em] text-[#171717] dark:text-[#ededed]',
            textClassName
          )}
        >
          TaskFlow
        </span>
      )}
    </span>
  )
}
