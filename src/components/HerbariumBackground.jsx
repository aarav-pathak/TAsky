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

// Optimized static rendering: renders blurred photo + subtle structural glyph texture ONCE
// (Zero continuous CPU/GPU loops = butter-smooth 60fps scrolling and UI interactions)
export default function HerbariumBackground({ imageSrc = bgImageSrc, fullScreen = false } = {}) {
  const canvasRef = useRef(null)
  const { theme } = useTheme()
  const themeRef = useRef(theme)
  const drawRef = useRef(null)

  useEffect(() => {
    themeRef.current = theme
    drawRef.current?.()
  }, [theme])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const sampleCanvas = document.createElement('canvas')
    const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true })

    const cellSize = 14
    let width = 0
    let height = 0
    let imageReady = false

    const img = new Image()
    img.src = imageSrc

    const render = () => {
      if (!imageReady) return
      const rect = canvas.parentElement?.getBoundingClientRect()
      width = Math.max(320, Math.floor(rect?.width || window.innerWidth))
      height = Math.max(320, Math.floor(rect?.height || window.innerHeight))

      canvas.width = width
      canvas.height = height

      const isLight = themeRef.current === 'light'
      ctx.clearRect(0, 0, width, height)

      // Background image with blur and color grade
      ctx.filter = isLight
        ? 'blur(8px) brightness(1.18) contrast(0.95) saturate(0.85)'
        : 'blur(8px) contrast(1.06) brightness(0.9)'
      drawImageCover(ctx, img, width, height)
      ctx.filter = 'none'

      // Subtle static structural glyph texture
      const cols = Math.ceil(width / cellSize)
      const rows = Math.ceil(height / cellSize)
      sampleCanvas.width = cols
      sampleCanvas.height = rows

      if (sampleCtx) {
        sampleCtx.clearRect(0, 0, cols, rows)
        drawImageCover(sampleCtx, img, cols, rows)
        const { data } = sampleCtx.getImageData(0, 0, cols, rows)

        ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'

        for (let x = 0; x < cols; x++) {
          for (let y = 0; y < rows; y++) {
            const idx = (y * cols + x) * 4
            const lum = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255
            if (lum < 0.22) continue

            const ch = GLYPHS[(x * 17 + y * 31) % GLYPHS.length]
            const alpha = Math.min(0.22, (lum - 0.2) * 0.26)
            ctx.fillStyle = isLight
              ? `rgba(38, 46, 42, ${alpha})`
              : `rgba(185, 198, 190, ${alpha})`
            ctx.fillText(ch, x * cellSize + cellSize * 0.5, y * cellSize + cellSize * 0.5)
          }
        }
      }
    }

    drawRef.current = render

    img.onload = () => {
      imageReady = true
      render()
    }
    if (img.complete && img.naturalWidth) {
      imageReady = true
      render()
    }

    const ro = new ResizeObserver(() => render())
    if (canvas.parentElement) ro.observe(canvas.parentElement)

    return () => {
      ro.disconnect()
      drawRef.current = null
    }
  }, [imageSrc])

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
