import { cn } from '../lib/utils'

export function TaskFlowMark({ size = 28, className }) {
  const iconSize = Math.round(size * 0.62)
  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        'rounded-lg bg-[#1B4335] dark:bg-[#171B19] text-[#F1F5F2] border border-[#2D6A4F]/40 dark:border-[#95D5B2]/25 flex items-center justify-center shrink-0',
        className
      )}
    >
      <svg width={iconSize} height={iconSize} viewBox="0 0 20 20" fill="none" aria-hidden="true">
        {/* Precision architectural T + flow step mark */}
        <path
          d="M3.5 5.25C3.5 4.56 4.06 4 4.75 4H15.25C15.94 4 16.5 4.56 16.5 5.25C16.5 5.94 15.94 6.5 15.25 6.5H11.25V15.25C11.25 15.94 10.69 16.5 10 16.5C9.31 16.5 8.75 15.94 8.75 15.25V6.5H4.75C4.06 6.5 3.5 5.94 3.5 5.25Z"
          fill="currentColor"
        />
        <rect x="3.5" y="9.5" width="3.25" height="3.25" rx="0.9" fill="#95D5B2" />
        <rect x="13.25" y="13" width="3.25" height="3.25" rx="0.9" fill="#95D5B2" fillOpacity="0.65" />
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
            'text-[16px] font-semibold tracking-[-0.02em] text-[#141917] dark:text-[#F1F5F2]',
            textClassName
          )}
        >
          TaskFlow
        </span>
      )}
    </span>
  )
}
