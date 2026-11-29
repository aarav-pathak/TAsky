import { useEffect, useRef } from 'react'
import { useTheme } from '../contexts/ThemeContext'
import bgImageSrc from '../assets/image.png'

const GLYPHS = '0123456789ABCDEF'

function drawImageCover(ctx, img, width, height) {
  const imgRatio = img.naturalWidth / img.naturalHeight
  const boxRatio = width / height
  let drawW = width
  let drawH = height
  let offsetX = 0
  let offsetY = 0

  if (imgRatio > boxRatio) {
    drawW = height * imgRatio
    offsetX = (width - drawW) * 0.5
  } else {
    drawH = width / imgRatio
    offsetY = (height - drawH) * 0.5
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH)
}

// ponytail: static pre-rendered matrix glyph filter on resize/theme change (zero rAF lag)
export default function HerbariumBackground({ imageSrc = bgImageSrc, fullScreen = false } = {}) {
  const canvasRef = useRef(null)
  const { theme } = useTheme()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let disposed = false
    const img = new Image()
    img.src = imageSrc

    const render = () => {
      if (disposed || !img.complete || !img.naturalWidth) return
      const rect = canvas.parentElement?.getBoundingClientRect()
      const width = Math.max(320, Math.floor(rect?.width || window.innerWidth))
      const height = Math.max(320, Math.floor(rect?.height || window.innerHeight))
      canvas.width = width
      canvas.height = height

      ctx.clearRect(0, 0, width, height)
      ctx.filter =
        theme === 'light'
          ? 'blur(8px) brightness(1.18) contrast(0.95) saturate(0.85)'
          : 'blur(8px) contrast(1.06) brightness(0.9)'
      drawImageCover(ctx, img, width, height)
      ctx.filter = 'none'

      const cellSize = 13
      const cols = Math.ceil(width / cellSize)
      const rows = Math.ceil(height / cellSize)
      const sample = document.createElement('canvas')
      sample.width = cols
      sample.height = rows
      const sCtx = sample.getContext('2d')
      if (!sCtx) return
      drawImageCover(sCtx, img, cols, rows)
      const { data } = sCtx.getImageData(0, 0, cols, rows)

      ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      for (let x = 0; x < cols; x++) {
        // Deterministic rain-drop head per column for authentic matrix cadence
        const dropHead = ((x * 53 + 11) % (rows + 12))
        for (let y = 0; y < rows; y++) {
          const i = (y * cols + x) * 4
          const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255
          if (lum < 0.18) continue

          const distToHead = dropHead - y
          const isTrail = distToHead >= 0 && distToHead < 9
          const trailBoost = isTrail ? (1 - distToHead / 9) * 0.34 : 0
          const ch = GLYPHS[(x * 17 + y * 31) % GLYPHS.length]

          if (theme === 'light') {
            if (isTrail && distToHead < 1.2) {
              ctx.fillStyle = `rgba(20, 25, 23, ${Math.min(0.75, lum * 0.55 + 0.22)})`
            } else {
              const alpha = Math.min(0.48, (lum - 0.12) * 0.38 + trailBoost * 0.7)
              ctx.fillStyle = `rgba(38, 46, 42, ${alpha})`
            }
          } else if (isTrail && distToHead < 1.2) {
            ctx.fillStyle = `rgba(237, 242, 239, ${Math.min(0.78, lum * 0.6 + 0.2)})`
          } else {
            const alpha = Math.min(0.5, (lum - 0.14) * 0.38 + trailBoost)
            ctx.fillStyle = `rgba(185, 198, 190, ${alpha})`
          }

          ctx.fillText(ch, x * cellSize + cellSize * 0.5, y * cellSize + cellSize * 0.5)
        }
      }
    }

    img.onload = render
    if (img.complete) render()

    let rafResize = 0
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafResize)
      rafResize = requestAnimationFrame(render)
    })
    if (canvas.parentElement) ro.observe(canvas.parentElement)

    return () => {
      disposed = true
      cancelAnimationFrame(rafResize)
      ro.disconnect()
    }
  }, [imageSrc, theme])

  return (
    <div
      className={
        fullScreen
          ? 'pointer-events-none fixed inset-0 z-0 overflow-hidden'
          : 'pointer-events-none fixed inset-0 md:left-[60px] md:inset-y-2 md:right-2 md:rounded-[22px] z-0 overflow-hidden'
      }
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="w-full h-full block opacity-70 dark:opacity-60" />
      <div className="absolute inset-0 bg-[#fafafa]/25 dark:bg-[#141415]/35" />
    </div>
  )
}
