import { useEffect, useRef } from 'react'
import img404 from '../assets/404img.png'

// Bayer 4x4 threshold matrix normalized 0..1 for ordered dither
const BAYER_4X4 = [
  0 / 16, 8 / 16, 2 / 16, 10 / 16,
  12 / 16, 4 / 16, 14 / 16, 6 / 16,
  3 / 16, 11 / 16, 1 / 16, 9 / 16,
  15 / 16, 7 / 16, 13 / 16, 5 / 16,
]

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

export default function Herbarium404Background() {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const bgCanvas = document.createElement('canvas')
    const bloomCanvas = document.createElement('canvas')
    const sampleCanvas = document.createElement('canvas')
    const bgCtx = bgCanvas.getContext('2d')
    const bloomCtx = bloomCanvas.getContext('2d')
    const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true })

    // Herbarium parameters
    const cellSize = 13
    const bgBlur = 12
    const bgOpacity = 0.9
    const contrast = 1.15
    const grayscale = 0.28
    const tint = '#d8b46a'
    const tintOpacity = 0.38
    const vignetteIntensity = 0.55
    const bloomIntensity = 0.45
    const animIntensity = 0.6

    let width = 0
    let height = 0
    let cols = 0
    let rows = 0
    let cells = []
    let rafId = 0
    let imageReady = false

    const img = new Image()
    img.src = img404

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const rebuildBuffers = () => {
      if (!imageReady) return
      width = Math.max(320, window.innerWidth)
      height = Math.max(320, window.innerHeight)

      canvas.width = width
      canvas.height = height
      bgCanvas.width = width
      bgCanvas.height = height
      bloomCanvas.width = Math.max(64, Math.floor(width / 4))
      bloomCanvas.height = Math.max(64, Math.floor(height / 4))

      // 1. Pre-render blurred background + color adjustments (contrast, grayscale, soft-light tint)
      if (bgCtx) {
        bgCtx.clearRect(0, 0, width, height)
        bgCtx.save()
        bgCtx.globalAlpha = bgOpacity
        bgCtx.filter = `blur(${bgBlur}px) contrast(${contrast * 100}%) grayscale(${grayscale * 100}%)`
        drawImageCover(bgCtx, img, width, height)
        bgCtx.restore()

        bgCtx.save()
        bgCtx.globalCompositeOperation = 'soft-light'
        bgCtx.globalAlpha = tintOpacity
        bgCtx.fillStyle = tint
        bgCtx.fillRect(0, 0, width, height)
        bgCtx.restore()
      }

      // Pre-render soft bloom layer (4x downsampled)
      if (bloomCtx) {
        const bw = bloomCanvas.width
        const bh = bloomCanvas.height
        bloomCtx.clearRect(0, 0, bw, bh)
        bloomCtx.filter = 'blur(14px) brightness(1.25)'
        drawImageCover(bloomCtx, img, bw, bh)
        bloomCtx.filter = 'none'
      }

      // 2. Sample grid of cellSize px cells
      cols = Math.ceil(width / cellSize)
      rows = Math.ceil(height / cellSize)
      sampleCanvas.width = cols
      sampleCanvas.height = rows

      if (sampleCtx) {
        sampleCtx.clearRect(0, 0, cols, rows)
        sampleCtx.filter = `contrast(${contrast * 100}%) grayscale(${grayscale * 100}%)`
        drawImageCover(sampleCtx, img, cols, rows)
        sampleCtx.filter = 'none'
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
            const bayer = BAYER_4X4[(y & 3) * 4 + (x & 3)]
            const dist = Math.hypot(x - cx, y - cy) / maxDist

            // Warm #d8b46a tint blend for cell fill
            const tr = Math.round(r * 0.72 + 216 * 0.28)
            const tg = Math.round(g * 0.72 + 180 * 0.28)
            const tb = Math.round(b * 0.72 + 106 * 0.28)

            cells[i] = {
              x,
              y,
              lum,
              bayer,
              dist,
              color: `rgb(${tr}, ${tg}, ${tb})`,
            }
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
      if (!reducedMotion && lastDraw && timeMs - lastDraw < 42) {
        rafId = requestAnimationFrame(renderFrame)
        return
      }
      lastDraw = timeMs
      const t = timeMs / 1000

      ctx.clearRect(0, 0, width, height)
      ctx.fillStyle = '#0e0e0f'
      ctx.fillRect(0, 0, width, height)

      // 1. Blurred tinted base
      ctx.drawImage(bgCanvas, 0, 0, width, height)

      // 3. Dither cell pass with radial ripple animation
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i]
        const ripple = reducedMotion
          ? 0
          : Math.sin(cell.dist * 14 - t * 2.4) * 0.18 * animIntensity
        const v = Math.max(0, Math.min(1, cell.lum + ripple))

        if (v <= cell.bayer * 0.75) continue

        const size = Math.max(1.5, (v - cell.bayer * 0.35) * cellSize * 0.78)
        const px = cell.x * cellSize + (cellSize - size) * 0.5
        const py = cell.y * cellSize + (cellSize - size) * 0.5

        ctx.globalAlpha = Math.min(0.88, 0.28 + v * 0.6)
        ctx.fillStyle = cell.color
        ctx.fillRect(px, py, size, size)
      }

      // 4. Soft-light #d8b46a tint unification
      ctx.save()
      ctx.globalCompositeOperation = 'soft-light'
      ctx.globalAlpha = tintOpacity * 0.65
      ctx.fillStyle = tint
      ctx.fillRect(0, 0, width, height)
      ctx.restore()

      // 5. Bloom pass (intensity 45)
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      ctx.globalAlpha = bloomIntensity * 0.42
      ctx.drawImage(bloomCanvas, 0, 0, width, height)
      ctx.restore()

      // 6. Vignette pass (intensity 55)
      ctx.globalAlpha = 1
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.46,
        Math.min(width, height) * 0.2,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.74
      )
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)')
      vig.addColorStop(1, `rgba(8, 8, 9, ${0.42 + vignetteIntensity * 0.52})`)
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
    }
  }, [])

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#0e0e0f]" aria-hidden="true">
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div className="absolute inset-0 bg-[#0e0e0f]/35" />
    </div>
  )
}
