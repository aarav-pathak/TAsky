import { useEffect, useRef } from 'react'
import { useTheme } from '../contexts/ThemeContext'
import bgImageSrc from '../assets/image.png'

// ponytail: uses the imported local asset directly with object-cover math + Canvas2D matrix/hex glyph pass.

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

export default function HerbariumBackground({ imageSrc = bgImageSrc, fullScreen = false } = {}) {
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
    let lumGrid = []
    let colSeeds = []
    let rafId = 0
    let imageReady = false

    const img = new Image()
    img.src = imageSrc

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const rebuildBlur = () => {
      if (!imageReady || !blurCtx || !width || !height) return
      blurCtx.clearRect(0, 0, width, height)
      blurCtx.filter =
        themeRef.current === 'light'
          ? 'blur(10px) brightness(1.22) contrast(0.92) saturate(0.85)'
          : 'blur(10px)'
      drawImageCover(blurCtx, img, width, height)
      blurCtx.filter = 'none'
    }
    rebuildBlurRef.current = rebuildBlur

    const rebuildBuffers = () => {
      if (!imageReady) return
      const rect = canvas.parentElement?.getBoundingClientRect()
      width = Math.max(320, Math.floor(rect?.width || window.innerWidth))
      height = Math.max(320, Math.floor(rect?.height || window.innerHeight))

      canvas.width = width
      canvas.height = height
      ctx.setTransform(1, 0, 0, 1, 0, 0)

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
        lumGrid = new Float32Array(cols * rows)
        for (let i = 0; i < cols * rows; i++) {
          const idx = i * 4
          lumGrid[i] = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255
        }
      }

      colSeeds = Array.from({ length: cols }, (_, x) => ({
        speed: 2.5 + ((x * 37) % 11) * 0.35,
        offset: ((x * 53) % 29) * 1.1,
      }))
    }

    let lastDraw = 0

    const renderFrame = (timeMs) => {
      if (!imageReady) return
      if (!reducedMotion && document.hidden) {
        rafId = requestAnimationFrame(renderFrame)
        return
      }
      if (!reducedMotion && lastDraw && timeMs - lastDraw < 62) {
        rafId = requestAnimationFrame(renderFrame)
        return
      }
      lastDraw = timeMs
      const t = timeMs / 1000
      ctx.clearRect(0, 0, width, height)

      // 1. Blurred source photo
      ctx.drawImage(blurCanvas, 0, 0, width, height)

      // 2. Sage-green matrix / hex glyph pass
      ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      for (let x = 0; x < cols; x++) {
        const dropHead = (t * colSeeds[x].speed + colSeeds[x].offset) % (rows + 14)

        for (let y = 0; y < rows; y++) {
          const lum = lumGrid[y * cols + x]
          if (lum < 0.2) continue

          const distToHead = dropHead - y
          const isTrail = distToHead >= 0 && distToHead < 10
          const trailBoost = isTrail ? (1 - distToHead / 10) * 0.35 : 0

          const glyphIdx = Math.floor((x * 17 + y * 31 + Math.floor(t * 2.5 + x)) % GLYPHS.length)
          const ch = GLYPHS[Math.abs(glyphIdx)]

          if (themeRef.current === 'light') {
            if (isTrail && distToHead < 1.2) {
              ctx.fillStyle = `rgba(11, 43, 38, ${Math.min(0.85, lum * 0.65 + 0.25)})`
            } else {
              const alpha = Math.min(0.62, (lum - 0.12) * 0.48 + trailBoost)
              ctx.fillStyle = `rgba(35, 83, 71, ${alpha})`
            }
          } else if (isTrail && distToHead < 1.2) {
            ctx.fillStyle = `rgba(180, 235, 195, ${Math.min(0.85, lum * 0.7 + 0.2)})`
          } else {
            const alpha = Math.min(0.6, (lum - 0.15) * 0.45 + trailBoost)
            ctx.fillStyle = `rgba(42, 96, 60, ${alpha})`
          }

          ctx.fillText(ch, x * cellSize + cellSize * 0.5, y * cellSize + cellSize * 0.5)
        }
      }

      // 3. Soft vignette
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        Math.min(width, height) * 0.25,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.78
      )
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)')
      vig.addColorStop(
        1,
        themeRef.current === 'light' ? 'rgba(220, 224, 220, 0.35)' : 'rgba(10, 12, 10, 0.55)'
      )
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

    const ro = new ResizeObserver(() => rebuildBuffers())
    if (canvas.parentElement) ro.observe(canvas.parentElement)

    return () => {
      cancelAnimationFrame(rafId)
      ro.disconnect()
      rebuildBlurRef.current = null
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
      <canvas
        ref={canvasRef}
        className="w-full h-full block opacity-65 dark:opacity-55 transition-opacity duration-300"
      />
      <div className="absolute inset-0 bg-[#fafafa]/25 dark:bg-[#141415]/35" />
    </div>
  )
}
