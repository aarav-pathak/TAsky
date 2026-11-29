import { useEffect, useRef } from 'react'
import { useTheme } from '../contexts/ThemeContext'
import imgSrc from '../assets/image.png'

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

// ponytail: static pre-rendered diamond raster pass on resize/theme change (zero rAF lag)
export default function DiamondBackground() {
  const canvasRef = useRef(null)
  const { theme } = useTheme()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let disposed = false
    const img = new Image()
    img.src = imgSrc

    const render = () => {
      if (disposed || !img.complete || !img.naturalWidth) return
      const width = Math.max(320, window.innerWidth)
      const height = Math.max(320, window.innerHeight)
      canvas.width = width
      canvas.height = height

      ctx.clearRect(0, 0, width, height)
      ctx.filter =
        theme === 'light'
          ? 'blur(10px) brightness(1.2) contrast(0.95) saturate(0.85)'
          : 'blur(10px) contrast(1.1) brightness(0.9)'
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

      const isLight = theme === 'light'
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const idx = (y * cols + x) * 4
          const r = data[idx]
          const g = data[idx + 1]
          const b = data[idx + 2]
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
          if (lum < 0.16) continue

          const half = Math.max(1.2, lum * cellSize * 0.44)
          const cx = x * cellSize + cellSize * 0.5
          const cy = y * cellSize + cellSize * 0.5

          ctx.beginPath()
          ctx.moveTo(cx, cy - half)
          ctx.lineTo(cx + half, cy)
          ctx.lineTo(cx, cy + half)
          ctx.lineTo(cx - half, cy)
          ctx.closePath()
          ctx.fillStyle = isLight
            ? `rgba(44, 27, 47, ${Math.min(0.36, lum * 0.32)})`
            : `rgba(${Math.min(255, r + 28)}, ${Math.min(255, g + 22)}, ${Math.min(255, b + 36)}, ${Math.min(0.45, lum * 0.4)})`
          ctx.fill()
        }
      }
    }

    img.onload = render
    if (img.complete) render()

    let rafResize = 0
    const onResize = () => {
      cancelAnimationFrame(rafResize)
      rafResize = requestAnimationFrame(render)
    }
    window.addEventListener('resize', onResize)
    return () => {
      disposed = true
      cancelAnimationFrame(rafResize)
      window.removeEventListener('resize', onResize)
    }
  }, [theme])

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <canvas ref={canvasRef} className="w-full h-full block opacity-60 dark:opacity-65" />
      <div className="absolute inset-0 bg-[#F7F4F6]/35 dark:bg-[#00030E]/55" />
    </div>
  )
}
