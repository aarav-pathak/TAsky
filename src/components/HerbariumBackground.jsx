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

// ponytail: pre-render blurred photo + subtle static glyphs ONCE, then animate only falling rain trails at ~12fps
export default function HerbariumBackground({ imageSrc = bgImageSrc, fullScreen = false } = {}) {
  const canvasRef = useRef(null)
  const { theme } = useTheme()
  const themeRef = useRef(theme)
  const rebuildBaseRef = useRef(null)

  useEffect(() => {
    themeRef.current = theme
    rebuildBaseRef.current?.()
  }, [theme])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const baseCanvas = document.createElement('canvas')
    const baseCtx = baseCanvas.getContext('2d')
    const sampleCanvas = document.createElement('canvas')
    const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true })

    const cellSize = 14
    let width = 0
    let height = 0
    let cols = 0
    let rows = 0
    let lumGrid = new Float32Array(0)
    let rainCols = []
    let rafId = 0
    let imageReady = false

    const img = new Image()
    img.src = imageSrc

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const rebuildBase = () => {
      if (!imageReady || !baseCtx || !width || !height) return
      const isLight = themeRef.current === 'light'
      baseCtx.clearRect(0, 0, width, height)
      baseCtx.filter = isLight
        ? 'blur(8px) brightness(1.18) contrast(0.95) saturate(0.85)'
        : 'blur(8px) contrast(1.06) brightness(0.9)'
      drawImageCover(baseCtx, img, width, height)
      baseCtx.filter = 'none'

      // Faint static structural glyph texture baked once
      baseCtx.font = '500 10px "JetBrains Mono", ui-monospace, monospace'
      baseCtx.textAlign = 'center'
      baseCtx.textBaseline = 'middle'
      for (let x = 0; x < cols; x++) {
        for (let y = 0; y < rows; y++) {
          const lum = lumGrid[y * cols + x]
          if (lum < 0.24) continue
          const ch = GLYPHS[(x * 17 + y * 31) % GLYPHS.length]
          const alpha = Math.min(0.24, (lum - 0.2) * 0.28)
          baseCtx.fillStyle = isLight
            ? `rgba(38, 46, 42, ${alpha})`
            : `rgba(185, 198, 190, ${alpha})`
          baseCtx.fillText(ch, x * cellSize + cellSize * 0.5, y * cellSize + cellSize * 0.5)
        }
      }
    }
    rebuildBaseRef.current = rebuildBase

    const rebuildBuffers = () => {
      if (!imageReady) return
      const rect = canvas.parentElement?.getBoundingClientRect()
      width = Math.max(320, Math.floor(rect?.width || window.innerWidth))
      height = Math.max(320, Math.floor(rect?.height || window.innerHeight))

      canvas.width = width
      canvas.height = height
      baseCanvas.width = width
      baseCanvas.height = height

      cols = Math.ceil(width / cellSize)
      rows = Math.ceil(height / cellSize)
      sampleCanvas.width = cols
      sampleCanvas.height = rows

      if (sampleCtx) {
        sampleCtx.clearRect(0, 0, cols, rows)
        drawImageCover(sampleCtx, img, cols, rows)
        const { data } = sampleCtx.getImageData(0, 0, cols, rows)
        lumGrid = new Float32Array(cols * rows)
        for (let i = 0; i < cols * rows; i++) {
          const idx = i * 4
          lumGrid[i] = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255
        }
      }

      // Animate every 2nd column to keep main-thread work < 0.5ms/frame
      rainCols = []
      for (let x = 0; x < cols; x += 2) {
        rainCols.push({
          x,
          speed: 3.2 + ((x * 37) % 9) * 0.45,
          offset: ((x * 53) % 29) * 1.1,
        })
      }

      rebuildBase()
    }

    let lastDraw = 0
    const renderFrame = (timeMs) => {
      if (!imageReady) return
      if (!reducedMotion && document.hidden) {
        rafId = requestAnimationFrame(renderFrame)
        return
      }
      if (!reducedMotion && lastDraw && timeMs - lastDraw < 85) {
        rafId = requestAnimationFrame(renderFrame)
        return
      }
      lastDraw = timeMs
      const t = timeMs / 1000
      const isLight = themeRef.current === 'light'

      ctx.clearRect(0, 0, width, height)
      ctx.drawImage(baseCanvas, 0, 0)

      ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const trailLen = 9
      for (let c = 0; c < rainCols.length; c++) {
        const col = rainCols[c]
        const head = (t * col.speed + col.offset) % (rows + trailLen + 4)
        const headRow = Math.floor(head)

        for (let step = 0; step < trailLen; step++) {
          const y = headRow - step
          if (y < 0 || y >= rows) continue
          const lum = lumGrid[y * cols + col.x]
          if (lum < 0.16) continue

          const ch = GLYPHS[Math.abs(Math.floor(col.x * 17 + y * 31 + t * 3)) % GLYPHS.length]
          const fade = 1 - step / trailLen
          if (step === 0) {
            ctx.fillStyle = isLight
              ? `rgba(20, 25, 23, ${Math.min(0.82, lum * 0.6 + 0.25)})`
              : `rgba(238, 244, 240, ${Math.min(0.85, lum * 0.65 + 0.22)})`
          } else {
            const alpha = Math.min(0.55, fade * (lum * 0.48 + 0.15))
            ctx.fillStyle = isLight
              ? `rgba(38, 46, 42, ${alpha})`
              : `rgba(185, 198, 190, ${alpha})`
          }
          ctx.fillText(ch, col.x * cellSize + cellSize * 0.5, y * cellSize + cellSize * 0.5)
        }
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(renderFrame)
      }
    }

    img.onload = () => {
      imageReady = true
      rebuildBuffers()
      rafId = requestAnimationFrame(renderFrame)
    }
    if (img.complete && img.naturalWidth) {
      imageReady = true
      rebuildBuffers()
      rafId = requestAnimationFrame(renderFrame)
    }

    let rafResize = 0
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafResize)
      rafResize = requestAnimationFrame(rebuildBuffers)
    })
    if (canvas.parentElement) ro.observe(canvas.parentElement)

    return () => {
      cancelAnimationFrame(rafId)
      cancelAnimationFrame(rafResize)
      ro.disconnect()
      rebuildBaseRef.current = null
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
