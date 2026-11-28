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

// ponytail: render static blurred photo + matrix glyph pass once per resize/theme change (zero rAF lag)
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
          ? 'blur(10px) brightness(1.22) contrast(0.92) saturate(0.85)'
          : 'blur(10px)'
      drawImageCover(ctx, img, width, height)
      ctx.filter = 'none'

      const cellSize = 14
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
        for (let y = 0; y < rows; y++) {
          const i = (y * cols + x) * 4
          const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255
          if (lum < 0.22) continue
          const ch = GLYPHS[(x * 17 + y * 31) % GLYPHS.length]
          const alpha = Math.min(0.55, (lum - 0.15) * 0.45)
          ctx.fillStyle =
            theme === 'light'
              ? `rgba(27, 67, 53, ${alpha})`
              : `rgba(149, 213, 178, ${alpha * 0.72})`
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
      <canvas ref={canvasRef} className="w-full h-full block opacity-65 dark:opacity-55" />
      <div className="absolute inset-0 bg-[#F1F5F2]/25 dark:bg-[#102B24]/40" />
    </div>
  )
}
