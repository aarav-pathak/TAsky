import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, Download, Share2, X } from 'lucide-react'
import { NotchCard, TaskFlowMark } from '../design'

function renderInviteCanvas({ projectTitle, hostName, joinCode, joinUrl, inviteEmail }) {
  const w = 960
  const h = 600
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // Outer backdrop
  ctx.fillStyle = '#0c0d0e'
  ctx.fillRect(0, 0, w, h)

  // Card path with smooth top-right concave notch
  const pad = 36
  const cw = w - pad * 2
  const ch = h - pad * 2
  const r = 34
  const nw = 220
  const nh = 74
  const nr = 24
  const x0 = pad + cw - nw
  const y0 = pad + nh

  ctx.save()
  ctx.beginPath()
  ctx.moveTo(pad + r, pad)
  ctx.lineTo(x0 - nr, pad)
  ctx.arcTo(x0, pad, x0, pad + nr, nr)
  ctx.lineTo(x0, y0 - nr)
  ctx.arcTo(x0, y0, x0 + nr, y0, nr)
  ctx.lineTo(pad + cw - nr, y0)
  ctx.arcTo(pad + cw, y0, pad + cw, y0 + nr, nr)
  ctx.lineTo(pad + cw, pad + ch - r)
  ctx.arcTo(pad + cw, pad + ch, pad + cw - r, pad + ch, r)
  ctx.lineTo(pad + r, pad + ch)
  ctx.arcTo(pad, pad + ch, pad, pad + ch - r, r)
  ctx.lineTo(pad, pad + r)
  ctx.arcTo(pad, pad, pad + r, pad, r)
  ctx.closePath()

  const cardGrad = ctx.createRadialGradient(pad + 120, pad + 60, 20, pad + 260, pad + 220, 620)
  cardGrad.addColorStop(0, '#1d463c')
  cardGrad.addColorStop(0.55, '#121a18')
  cardGrad.addColorStop(1, '#111214')
  ctx.fillStyle = cardGrad
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.clip()

  // Bottom footer bar
  ctx.fillStyle = 'rgba(0,0,0,0.34)'
  ctx.fillRect(pad, pad + ch - 110, cw, 110)
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'
  ctx.beginPath()
  ctx.moveTo(pad, pad + ch - 110)
  ctx.lineTo(pad + cw, pad + ch - 110)
  ctx.stroke()
  ctx.restore()

  // Notch pill
  ctx.fillStyle = '#181a1b'
  ctx.beginPath()
  ctx.roundRect(pad + cw - nw + 16, pad + 4, nw - 20, nh - 16, 28)
  ctx.fill()
  ctx.strokeStyle = 'rgba(142,182,155,0.3)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = '#DAF1DE'
  ctx.font = '600 16px "JetBrains Mono", monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('WORKSPACE', pad + cw - nw / 2 + 6, pad + (nh - 8) / 2)

  // Brand mark + name
  ctx.textAlign = 'left'
  ctx.fillStyle = '#ededed'
  ctx.beginPath()
  ctx.roundRect(pad + 44, pad + 42, 44, 44, 11)
  ctx.fill()
  ctx.fillStyle = '#141415'
  ctx.fillRect(pad + 54, pad + 52, 10, 10)
  ctx.fillRect(pad + 68, pad + 66, 10, 10)
  ctx.globalAlpha = 0.45
  ctx.fillRect(pad + 68, pad + 52, 10, 10)
  ctx.fillRect(pad + 54, pad + 66, 10, 10)
  ctx.globalAlpha = 1

  ctx.fillStyle = '#ededed'
  ctx.font = '600 24px Inter, system-ui, sans-serif'
  ctx.fillText('TaskFlow', pad + 104, pad + 65)

  // Main title
  ctx.fillStyle = '#ffffff'
  ctx.font = '600 46px Inter, system-ui, sans-serif'
  ctx.fillText(`Join ${projectTitle}`, pad + 44, pad + 158)

  // Metadata 3 columns
  const metaY = pad + 230
  const cols = [
    { label: inviteEmail ? 'Invited' : 'Role', value: inviteEmail || 'Team Member' },
    { label: 'Host', value: hostName || 'Workspace Lead' },
    { label: 'Invite Code', value: joinCode || 'TASKFLOW' },
  ]
  cols.forEach((col, i) => {
    const cx = pad + 44 + i * 265
    if (i > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.14)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(cx - 24, metaY - 12)
      ctx.lineTo(cx - 24, metaY + 34)
      ctx.stroke()
    }
    ctx.fillStyle = '#8EB69B'
    ctx.font = '500 15px Inter, system-ui, sans-serif'
    ctx.fillText(col.label, cx, metaY)
    ctx.fillStyle = '#f4f4f5'
    ctx.font = '600 22px Inter, system-ui, sans-serif'
    const text = col.value.length > 18 ? `${col.value.slice(0, 17)}…` : col.value
    ctx.fillText(text, cx, metaY + 30)
  })

  // Description
  ctx.fillStyle = '#a1a1a6'
  ctx.font = '400 20px Inter, system-ui, sans-serif'
  ctx.fillText('Collaborate on tasks, standups, notes, and meetings in one shared workspace.', pad + 44, pad + 332)

  // Footer
  ctx.fillStyle = '#DAF1DE'
  ctx.font = '500 19px "JetBrains Mono", monospace'
  const shortUrl = joinUrl.length > 44 ? `${joinUrl.slice(0, 43)}…` : joinUrl
  ctx.fillText(shortUrl, pad + 44, pad + ch - 55)

  ctx.fillStyle = '#235347'
  ctx.beginPath()
  ctx.roundRect(pad + cw - 220, pad + ch - 82, 176, 54, 27)
  ctx.fill()
  ctx.fillStyle = '#DAF1DE'
  ctx.font = '600 18px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('Join Workspace', pad + cw - 132, pad + ch - 54)

  return canvas
}

function downloadInvitePng(params) {
  const canvas = renderInviteCanvas(params)
  if (!canvas) return
  const link = document.createElement('a')
  link.download = `taskflow-invite-${params.joinCode || 'workspace'}.png`
  link.href = canvas.toDataURL('image/png')
  link.click()
}

export default function InviteCardModal({
  isOpen,
  onClose,
  projectTitle = 'Workspace',
  hostName = 'Workspace Lead',
  joinCode = '',
  inviteEmail = '',
}) {
  const [copied, setCopied] = useState(false)
  const [shareNote, setShareNote] = useState('')

  if (!isOpen) return null

  const joinUrl = joinCode
    ? `${window.location.origin}/join/${joinCode}`
    : `${window.location.origin}/dashboard`

  const inviteMessage = [
    `You're invited to join ${projectTitle} on TaskFlow.`,
    `Host: ${hostName}`,
    joinCode ? `Code: ${joinCode}` : null,
    `Join: ${joinUrl}`,
  ]
    .filter(Boolean)
    .join('\n')

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteMessage)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error(err)
    }
  }

  const handleShareCard = async () => {
    setShareNote('')
    const canvas = renderInviteCanvas({ projectTitle, hostName, joinCode, joinUrl, inviteEmail })
    if (canvas && navigator.share) {
      try {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
        if (blob) {
          const file = new File([blob], `taskflow-invite-${joinCode || 'workspace'}.png`, {
            type: 'image/png',
          })
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({
              title: `Join ${projectTitle} on TaskFlow`,
              text: inviteMessage,
              files: [file],
            })
            return
          }
        }
      } catch (err) {
        if (err?.name === 'AbortError') return
      }
    }

    // Fallback: download PNG card + copy message & open WhatsApp with full invite message
    downloadInvitePng({ projectTitle, hostName, joinCode, joinUrl, inviteEmail })
    try {
      await navigator.clipboard.writeText(inviteMessage)
    } catch {
      // ignore clipboard errors
    }
    setShareNote('Card PNG downloaded and invite message copied.')
    window.open(
      `https://wa.me/?text=${encodeURIComponent(inviteMessage)}`,
      '_blank',
      'noopener,noreferrer'
    )
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Share workspace invite card"
    >
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-[500px] flex flex-col gap-3">
        <NotchCard
          corner="tr"
          notchWidth={132}
          notchHeight={44}
          radius={24}
          notchRadius={16}
          notch={
            <span className="px-3.5 h-8 rounded-full bg-[#163832]/90 border border-[#8EB69B]/25 text-[#DAF1DE] text-[11px] font-mono-tabular font-medium tracking-wide flex items-center justify-center">
              WORKSPACE
            </span>
          }
          contentClassName="grain-surface overflow-hidden bg-[radial-gradient(ellipse_at_top_left,rgba(35,83,71,0.45),rgba(17,18,20,0.96)_68%)] text-[#ededed] border border-white/[0.1]"
        >
          <div className="p-6 flex flex-col gap-5">
            {/* Brand + Close */}
            <div className="flex items-center justify-between pr-32">
              <div className="flex items-center gap-2.5">
                <TaskFlowMark size={28} />
                <span className="text-[14px] font-medium text-[#ededed]">TaskFlow</span>
              </div>
            </div>

            {/* Title */}
            <div>
              <h2 className="text-[22px] sm:text-[24px] font-semibold tracking-[-0.02em] text-white leading-tight">
                Join {projectTitle}
              </h2>
            </div>

            {/* 3-Column Metadata */}
            <div className="grid grid-cols-3 gap-3 py-1 border-y border-white/[0.08]">
              <div className="py-2 pr-2 border-r border-white/[0.08]">
                <div className="text-[11px] text-[#8EB69B]">
                  {inviteEmail ? 'Invited' : 'Role'}
                </div>
                <div className="text-[13px] font-medium text-[#f4f4f5] truncate mt-0.5">
                  {inviteEmail || 'Member'}
                </div>
              </div>
              <div className="py-2 pr-2 border-r border-white/[0.08]">
                <div className="text-[11px] text-[#8EB69B]">Host</div>
                <div className="text-[13px] font-medium text-[#f4f4f5] truncate mt-0.5">
                  {hostName}
                </div>
              </div>
              <div className="py-2">
                <div className="text-[11px] text-[#8EB69B]">Code</div>
                <div className="text-[13px] font-mono-tabular font-medium text-[#DAF1DE] truncate mt-0.5">
                  {joinCode || 'OPEN'}
                </div>
              </div>
            </div>

            <p className="text-[13px] text-[#a1a1a6] leading-relaxed">
              Collaborate on tasks, daily standups, notes, and scheduled meetings in one shared workspace.
            </p>
          </div>

          {/* Card Footer */}
          <div className="px-6 py-4 bg-black/35 border-t border-white/[0.08] flex items-center justify-between gap-3">
            <span className="text-[12px] font-mono-tabular text-[#8EB69B] truncate">
              {joinUrl.replace(/^https?:\/\//, '')}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="h-9 px-4 rounded-full bg-[linear-gradient(135deg,#235347_0%,#163832_58%,#051F20_100%)] text-[#DAF1DE] border border-[#8EB69B]/25 text-[12px] font-medium inline-flex items-center gap-1.5 shrink-0 hover:brightness-110 transition-all cursor-pointer"
            >
              {copied ? <Check size={13} strokeWidth={2} /> : <Copy size={13} strokeWidth={1.6} />}
              <span>{copied ? 'Copied' : 'Copy link'}</span>
            </button>
          </div>
        </NotchCard>

        {/* Share & Download Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadInvitePng({ projectTitle, hostName, joinCode, joinUrl, inviteEmail })
              }
              className="h-9 px-4 rounded-full bg-white/90 text-[#141415] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-white transition-colors cursor-pointer"
            >
              <Download size={14} strokeWidth={1.6} />
              <span>Download PNG</span>
            </button>

            <button
              type="button"
              onClick={handleShareCard}
              className="h-9 px-4 rounded-full bg-[#163832] text-[#DAF1DE] border border-[#8EB69B]/25 text-[12px] font-medium inline-flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer"
            >
              <Share2 size={14} strokeWidth={1.6} />
              <span>Share card &amp; link</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close invite card"
            className="w-9 h-9 rounded-full bg-white/10 text-[#ededed] border border-white/[0.12] flex items-center justify-center hover:bg-white/20 transition-colors cursor-pointer"
          >
            <X size={15} strokeWidth={1.6} />
          </button>
        </div>

        {shareNote && (
          <p className="text-[12px] text-[#8EB69B] px-2">{shareNote}</p>
        )}
      </div>
    </div>,
    document.body
  )
}
