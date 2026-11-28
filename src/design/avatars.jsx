import { cn } from '../lib/utils'
import { getAvatarById } from './avatarData'

export function UserAvatar({ user, size = 28, className }) {
  const saved = user?.photoURL || (typeof window !== 'undefined' ? localStorage.getItem(`taskflow_avatar_${user?.uid}`) : null)
  const avatar = getAvatarById(saved)
  const initial = (user?.displayName || user?.email || 'U').charAt(0).toUpperCase()

  if (avatar) {
    return (
      <span
        style={{ width: size, height: size }}
        className={cn('rounded-full flex items-center justify-center shrink-0', avatar.bg, className)}
      >
        {avatar.render(Math.round(size * 0.78))}
      </span>
    )
  }

  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        'rounded-full bg-[#171717] dark:bg-[#232325] text-white dark:text-[#ededed] text-[12px] font-medium flex items-center justify-center shrink-0',
        className
      )}
    >
      {initial}
    </span>
  )
}
