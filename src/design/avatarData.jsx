export const AVATARS = [
  {
    id: 'orbit',
    label: 'Orbit',
    bg: 'bg-[#1f2937] text-[#f3f4f6]',
    render: (s) => (
      <svg width={s} height={s} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="7" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="21" cy="11" r="2" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'monolith',
    label: 'Monolith',
    bg: 'bg-[#27272a] text-[#F7F7F4]',
    render: (s) => (
      <svg width={s} height={s} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="11" y="7" width="10" height="18" rx="2" stroke="currentColor" strokeWidth="1.5" />
        <line x1="11" y1="13" x2="21" y2="13" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    id: 'arch',
    label: 'Arch',
    bg: 'bg-[#3f3f46] text-[#F7F7F4]',
    render: (s) => (
      <svg width={s} height={s} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path d="M10 24V15a6 6 0 0 1 12 0v9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="16" cy="15" r="2" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'prism',
    label: 'Prism',
    bg: 'bg-[#1e293b] text-[#e2e8f0]',
    render: (s) => (
      <svg width={s} height={s} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <polygon points="16,7 24,22 8,22" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <line x1="16" y1="7" x2="16" y2="22" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    id: 'horizon',
    label: 'Horizon',
    bg: 'bg-[#292524] text-[#f5f5f4]',
    render: (s) => (
      <svg width={s} height={s} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path d="M9 19a7 7 0 0 1 14 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="7" y1="22" x2="25" y2="22" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'grid',
    label: 'Grid',
    bg: 'bg-[#18181b] text-[#e4e4e7]',
    render: (s) => (
      <svg width={s} height={s} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="9" y="9" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <rect x="17" y="9" width="6" height="6" rx="1.5" fill="currentColor" opacity="0.45" />
        <rect x="9" y="17" width="6" height="6" rx="1.5" fill="currentColor" opacity="0.45" />
        <rect x="17" y="17" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    id: 'ring',
    label: 'Ring',
    bg: 'bg-[#262626] text-[#F3F3EE]',
    render: (s) => (
      <svg width={s} height={s} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="8" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="16" cy="16" r="3.5" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    id: 'compass',
    label: 'Compass',
    bg: 'bg-[#1c1917] text-[#e7e5e4]',
    render: (s) => (
      <svg width={s} height={s} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <polygon points="16,7 19,16 16,25 13,16" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    ),
  },
]

export function getAvatarById(photoURL) {
  if (!photoURL || !photoURL.startsWith('avatar:')) return null
  const id = photoURL.slice('avatar:'.length)
  return AVATARS.find((a) => a.id === id) || null
}
