import { useEffect, useRef, useState } from 'react'
import { cn } from '../lib/utils'

function buildNotchPath(w, h, r = 22, nw = 54, nh = 46, nr = 18) {
  if (w < nw + r * 2 || h < nh + r * 2) return ''
  const x0 = w - nw
  const y0 = nh
  return [
    `M ${r} 0`,
    `L ${x0 - nr} 0`,
    `A ${nr} ${nr} 0 0 1 ${x0} ${nr}`,
    `L ${x0} ${y0 - nr}`,
    `A ${nr} ${nr} 0 0 0 ${x0 + nr} ${y0}`,
    `L ${w - nr} ${y0}`,
    `A ${nr} ${nr} 0 0 1 ${w} ${y0 + nr}`,
    `L ${w} ${h - r}`,
    `A ${r} ${r} 0 0 1 ${w - r} ${h}`,
    `L ${r} ${h}`,
    `A ${r} ${r} 0 0 1 0 ${h - r}`,
    `L 0 ${r}`,
    `A ${r} ${r} 0 0 1 ${r} 0`,
    'Z',
  ].join(' ')
}

const CORNER_POSITIONS = {
  tr: 'top-0 right-0',
  tl: 'top-0 left-0',
  br: 'bottom-0 right-0',
  bl: 'bottom-0 left-0',
}

function getCornerTransform(corner, w, h) {
  switch (corner) {
    case 'tl':
      return `translate(${w}, 0) scale(-1, 1)`
    case 'br':
      return `translate(0, ${h}) scale(1, -1)`
    case 'bl':
      return `translate(${w}, ${h}) scale(-1, -1)`
    default:
      return undefined
  }
}

export function NotchCard({
  children,
  notch,
  corner = 'tr',
  notchWidth = 54,
  notchHeight = 46,
  radius = 22,
  notchRadius = 18,
  className,
  contentClassName,
}) {
  const ref = useRef(null)
  const [size, setSize] = useState({ w: 0, h: 0 })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const rect = el.getBoundingClientRect()
      const w = Math.round(rect.width)
      const h = Math.round(rect.height)
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const path = buildNotchPath(size.w, size.h, radius, notchWidth, notchHeight, notchRadius)
  const transform = getCornerTransform(corner, size.w, size.h)
  const maskUrl = path
    ? `url("data:image/svg+xml;utf8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${size.w}" height="${size.h}" viewBox="0 0 ${size.w} ${size.h}"><path d="${path}"${transform ? ` transform="${transform}"` : ''} fill="black"/></svg>`
      )}")`
    : undefined

  return (
    <div ref={ref} className={cn('relative', className)}>
      {path ? (
        <>
          <div
            style={{
              WebkitMaskImage: maskUrl,
              maskImage: maskUrl,
              WebkitMaskSize: '100% 100%',
              maskSize: '100% 100%',
              WebkitMaskRepeat: 'no-repeat',
              maskRepeat: 'no-repeat',
            }}
            className={cn(
              'relative bg-white/75 dark:bg-[#18181b]/68 backdrop-blur-xl',
              contentClassName
            )}
          >
            {children}
          </div>

          <svg
            width={size.w}
            height={size.h}
            viewBox={`0 0 ${size.w} ${size.h}`}
            className="absolute inset-0 pointer-events-none"
            aria-hidden="true"
          >
            <path
              d={path}
              transform={transform}
              fill="none"
              className="stroke-black/[0.09] dark:stroke-white/[0.1]"
              strokeWidth="1"
            />
          </svg>
        </>
      ) : (
        <div className={cn('relative cut-box rounded-[22px]', contentClassName)}>
          {children}
        </div>
      )}

      {notch && (
        <div
          style={{ width: notchWidth - 6, height: notchHeight - 6 }}
          className={cn(
            'absolute flex items-center justify-center z-10',
            CORNER_POSITIONS[corner] || CORNER_POSITIONS.tr
          )}
        >
          {notch}
        </div>
      )}
    </div>
  )
}
