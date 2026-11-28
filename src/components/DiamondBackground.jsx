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

export default function DiamondBackground() {
  const canvasRef = useRef(null)
  const { theme } = useTheme()
  const themeRef = useRef(theme)
  const rebuildBlurRef = useRef(null)

  useEffect(() => {
    themeRef.current = theme
    rebuildBlurRef.current?.()
  }, [theme])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const blurCanvas = document.createElement('canvas')
    const sampleCanvas = document.createElement('canvas')
    const blurCtx = blurCanvas.getContext('2d')
    const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true })

    const cellSize = 13
    let width = 0
    let height = 0
    let cols = 0
    let rows = 0
    let cells = []
    let rafId = 0
    let imageReady = false

    const img = new Image()
    img.src = imgSrc

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const rebuildBlur = () => {
      if (!imageReady || !blurCtx || !width || !height) return
      blurCtx.clearRect(0, 0, width, height)
      blurCtx.filter =
        themeRef.current === 'light'
          ? 'blur(10px) brightness(1.2) contrast(0.95) saturate(0.85)'
          : 'blur(10px) contrast(1.1) brightness(0.9)'
      drawImageCover(blurCtx, img, width, height)
      blurCtx.filter = 'none'
    }
    rebuildBlurRef.current = rebuildBlur

    const rebuildBuffers = () => {
      if (!imageReady) return
      width = Math.max(320, window.innerWidth)
      height = Math.max(320, window.innerHeight)

      canvas.width = width
      canvas.height = height
      blurCanvas.width = width
      blurCanvas.height = height
      rebuildBlur()

      cols = Math.ceil(width / cellSize)
      rows = Math.ceil(height / cellSize)
      sampleCanvas.width = cols
      sampleCanvas.height = rows

      if (sampleCtx) {
        sampleCtx.clearRect(0, 0, cols, rows)
        drawImageCover(sampleCtx, img, cols, rows)
        const { data } = sampleCtx.getImageData(0, 0, cols, rows)
        cells = new Array(cols * rows)

        const cx = cols * 0.5
        const cy = rows * 0.5
        const maxDist = Math.hypot(cx, cy) || 1

        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const i = y * cols + x
            const idx = i * 4
            const r = data[idx]
            const g = data[idx + 1]
            const b = data[idx + 2]
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
            const dist = Math.hypot(x - cx, y - cy) / maxDist
            cells[i] = { x, y, lum, dist, r, g, b }
          }
        }
      }
    }

    let lastDraw = 0

    const renderFrame = (timeMs) => {
      if (!imageReady) return
      if (!reducedMotion && document.hidden) {
        rafId = requestAnimationFrame(renderFrame)
        return
      }
      if (!reducedMotion && lastDraw && timeMs - lastDraw < 50) {
        rafId = requestAnimationFrame(renderFrame)
        return
      }
      lastDraw = timeMs
      const t = timeMs / 1000
      const isLight = themeRef.current === 'light'

      ctx.clearRect(0, 0, width, height)
      ctx.drawImage(blurCanvas, 0, 0, width, height)

      // Diamond raster pass
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i]
        const wave = reducedMotion ? 0 : Math.sin(cell.dist * 10 - t * 1.8) * 0.12
        const v = Math.max(0, Math.min(1, cell.lum + wave))
        if (v < 0.14) continue

        const half = Math.max(1.2, v * cellSize * 0.44)
        const cx = cell.x * cellSize + cellSize * 0.5
        const cy = cell.y * cellSize + cellSize * 0.5

        ctx.beginPath()
        ctx.moveTo(cx, cy - half)
        ctx.lineTo(cx + half, cy)
        ctx.lineTo(cx, cy + half)
        ctx.lineTo(cx - half, cy)
        ctx.closePath()

        if (isLight) {
          ctx.fillStyle = `rgba(22, 56, 50, ${Math.min(0.42, v * 0.38)})`
        } else {
          ctx.fillStyle = `rgba(${Math.min(255, cell.r + 35)}, ${Math.min(255, cell.g + 45)}, ${Math.min(255, cell.b + 40)}, ${Math.min(0.55, v * 0.5)})`
        }
        ctx.fill()
      }

      // Soft vignette
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        Math.min(width, height) * 0.22,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.76
      )
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)')
      vig.addColorStop(1, isLight ? 'rgba(232, 235, 232, 0.45)' : 'rgba(10, 12, 11, 0.65)')
      ctx.fillStyle = vig
      ctx.fillRect(0, 0, width, height)

      if (!reducedMotion) {
        rafId = requestAnimationFrame(renderFrame)
      }
    }

    img.onload = () => {
      imageReady = true
      rebuildBuffers()
      rafId = requestAnimationFrame(renderFrame)
    }

    const handleResize = () => rebuildBuffers()
    window.addEventListener('resize', handleResize)

    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', handleResize)
      rebuildBlurRef.current = null
    }
  }, [])

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <canvas ref={canvasRef} className="w-full h-full block opacity-60 dark:opacity-65" />
      <div className="absolute inset-0 bg-[#fafafa]/35 dark:bg-[#141415]/40" />
    </div>
  )
}
