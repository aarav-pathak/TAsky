import { cn } from '../lib/utils'
import { getAvatarById } from './avatarData'

export function UserAvatar({ user, size = 28, className }) {
  const saved =
    user?.photoURL ||
    (typeof window !== 'undefined' && user?.uid
      ? localStorage.getItem(`taskflow_avatar_${user.uid}`)
      : null)
  const avatar = getAvatarById(saved)
  const initial = (user?.displayName || user?.name || user?.email || 'U').charAt(0).toUpperCase()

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

  if (saved && /^https?:\/\//i.test(saved)) {
    return (
      <img
        src={saved}
        alt={user?.displayName || user?.email || 'User avatar'}
        style={{ width: size, height: size }}
        className={cn('rounded-full object-cover shrink-0 bg-[#2C1B2F]/20', className)}
        referrerPolicy="no-referrer"
      />
    )
  }

  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        'rounded-full bg-[#2C1B2F] dark:bg-[#15192B] text-[#F3E9EC] text-[12px] font-medium flex items-center justify-center shrink-0 border border-[#B47A9A]/20',
        className
      )}
    >
      {initial}
    </span>
  )
}
