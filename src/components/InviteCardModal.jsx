import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, Download, Share2, X } from 'lucide-react'
import { NotchCard, TaskFlowMark } from '../design'

function renderInviteCanvas({ projectTitle, hostName, role, joinCode, joinUrl, inviteEmail }) {
  const w = 960
  const h = 600
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // Outer backdrop — deep forest neutral
  ctx.fillStyle = '#151514'
  ctx.fillRect(0, 0, w, h)

  // Card path with smooth top-right concave notch
  const pad = 36
  const cw = w - pad * 2
  const ch = h - pad * 2
  const r = 24
  const nw = 220
  const nh = 74
  const nr = 20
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

  ctx.fillStyle = '#20201F'
  ctx.fill()
  ctx.strokeStyle = 'rgba(149, 213, 178, 0.22)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.clip()

  // Subtle top forest header band
  ctx.fillStyle = '#30242F'
  ctx.fillRect(pad, pad, cw, 6)

  // Bottom footer bar
  ctx.fillStyle = 'rgba(16, 43, 36, 0.72)'
  ctx.fillRect(pad, pad + ch - 110, cw, 110)
  ctx.strokeStyle = 'rgba(149, 213, 178, 0.14)'
  ctx.beginPath()
  ctx.moveTo(pad, pad + ch - 110)
  ctx.lineTo(pad + cw, pad + ch - 110)
  ctx.stroke()
  ctx.restore()

  // Notch pill
  ctx.fillStyle = '#30242F'
  ctx.beginPath()
  ctx.roundRect(pad + cw - nw + 16, pad + 4, nw - 20, nh - 16, 18)
  ctx.fill()
  ctx.strokeStyle = 'rgba(149, 213, 178, 0.3)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = '#F3F3EE'
  ctx.font = '600 15px "JetBrains Mono", monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('WORKSPACE', pad + cw - nw / 2 + 6, pad + (nh - 8) / 2)

  // Brand mark + name
  ctx.textAlign = 'left'
  ctx.fillStyle = '#F3F3EE'
  ctx.beginPath()
  ctx.roundRect(pad + 44, pad + 42, 44, 44, 11)
  ctx.fill()
  ctx.fillStyle = '#151514'
  ctx.fillRect(pad + 54, pad + 52, 10, 10)
  ctx.fillRect(pad + 68, pad + 66, 10, 10)
  ctx.globalAlpha = 0.45
  ctx.fillRect(pad + 68, pad + 52, 10, 10)
  ctx.fillRect(pad + 54, pad + 66, 10, 10)
  ctx.globalAlpha = 1

  ctx.fillStyle = '#F3F3EE'
  ctx.font = '600 24px Inter, system-ui, sans-serif'
  ctx.fillText('TaskFlow', pad + 104, pad + 65)

  // Main title
  ctx.fillStyle = '#F3F3EE'
  ctx.font = '600 42px Inter, system-ui, sans-serif'
  const cleanTitle = projectTitle.length > 26 ? `${projectTitle.slice(0, 25)}…` : projectTitle
  ctx.fillText(`Join ${cleanTitle}`, pad + 44, pad + 154)

  if (inviteEmail) {
    ctx.fillStyle = '#A1A19A'
    ctx.font = '400 18px Inter, system-ui, sans-serif'
    ctx.fillText(`Invited: ${inviteEmail}`, pad + 44, pad + 192)
  }

  // Metadata 3 columns
  const metaY = pad + 236
  const cols = [
    { label: 'Role', value: role || 'Collaborator' },
    { label: 'Host', value: hostName || 'Workspace Lead' },
    { label: 'Invite Code', value: joinCode || 'OPEN' },
  ]
  cols.forEach((col, i) => {
    const cx = pad + 44 + i * 265
    if (i > 0) {
      ctx.strokeStyle = 'rgba(149, 213, 178, 0.16)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(cx - 24, metaY - 12)
      ctx.lineTo(cx - 24, metaY + 34)
      ctx.stroke()
    }
    ctx.fillStyle = '#A1A19A'
    ctx.font = '500 15px Inter, system-ui, sans-serif'
    ctx.fillText(col.label, cx, metaY)
    ctx.fillStyle = '#F3F3EE'
    ctx.font = '600 22px Inter, system-ui, sans-serif'
    const text = col.value.length > 18 ? `${col.value.slice(0, 17)}…` : col.value
    ctx.fillText(text, cx, metaY + 30)
  })

  // Description
  ctx.fillStyle = '#B6B6AF'
  ctx.font = '400 19px Inter, system-ui, sans-serif'
  ctx.fillText('Collaborate on tasks, standups, notes, and meetings in one shared workspace.', pad + 44, pad + 338)

  // Footer
  ctx.fillStyle = '#A1A19A'
  ctx.font = '500 18px "JetBrains Mono", monospace'
  const shortUrl = joinUrl.length > 44 ? `${joinUrl.slice(0, 43)}…` : joinUrl
  ctx.fillText(shortUrl, pad + 44, pad + ch - 55)

  ctx.fillStyle = '#5E3A5C'
  ctx.beginPath()
  ctx.roundRect(pad + cw - 220, pad + ch - 82, 176, 54, 14)
  ctx.fill()
  ctx.fillStyle = '#F3F3EE'
  ctx.font = '600 18px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('Join Workspace', pad + cw - 132, pad + ch - 54)

  return canvas
}

function downloadInvitePng(params) {
  const canvas = renderInviteCanvas(params)
  if (!canvas) return false
  const link = document.createElement('a')
  link.download = `taskflow-invite-${params.joinCode || 'workspace'}.png`
  link.href = canvas.toDataURL('image/png')
  link.click()
  return true
}

export default function InviteCardModal({
  isOpen,
  onClose,
  projectTitle = 'Workspace',
  hostName = 'Workspace Lead',
  role = 'Collaborator',
  joinCode = '',
  inviteEmail = '',
}) {
  const [copied, setCopied] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [shareNote, setShareNote] = useState('')
  const shareLockRef = useRef(false)

  if (!isOpen) return null

  const resolvedRole = role?.trim() || 'Collaborator'
  const resolvedCode = joinCode?.trim() || ''
  const joinUrl = resolvedCode
    ? `${window.location.origin}/join/${resolvedCode}`
    : `${window.location.origin}/dashboard`

  const inviteMessage = [
    `You're invited to join ${projectTitle} on TaskFlow.`,
    '',
    `Host: ${hostName}`,
    `Role: ${resolvedRole}`,
    resolvedCode ? `Invite Code: ${resolvedCode}` : null,
    '',
    `Join here: ${joinUrl}`,
  ]
    .filter((line) => line !== null)
    .join('\n')

  const copyText = async (text) => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  }

  const handleCopy = async () => {
    setShareNote('')
    try {
      await copyText(inviteMessage)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error(err)
      setShareNote('Could not copy invite link. Please copy it manually.')
    }
  }

  const handleDownloadPng = () => {
    setShareNote('')
    const ok = downloadInvitePng({
      projectTitle,
      hostName,
      role: resolvedRole,
      joinCode: resolvedCode,
      joinUrl,
      inviteEmail,
    })
    if (ok) {
      setShareNote('Invitation card PNG downloaded.')
    }
  }

  const handleShareCard = async () => {
    if (shareLockRef.current) return
    shareLockRef.current = true
    setSharing(true)
    setShareNote('')

    try {
      const canvas = renderInviteCanvas({
        projectTitle,
        hostName,
        role: resolvedRole,
        joinCode: resolvedCode,
        joinUrl,
        inviteEmail,
      })

      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
      if (canvas && isMobile && navigator.share) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
        if (blob) {
          const file = new File([blob], `taskflow-invite-${resolvedCode || 'workspace'}.png`, {
            type: 'image/png',
          })
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({
              title: `Join ${projectTitle} on TaskFlow`,
              text: inviteMessage,
              files: [file],
            })
            setShareNote('Invitation shared.')
            return
          }
        }

        // Native text share fallback on mobile
        await navigator.share({
          title: `Join ${projectTitle} on TaskFlow`,
          text: inviteMessage,
        })
        setShareNote('Invitation shared.')
        return
      }

      // Desktop / unsupported browser fallback: copy clean invite + download PNG once
      await copyText(inviteMessage).catch(() => {})
      downloadInvitePng({
        projectTitle,
        hostName,
        role: resolvedRole,
        joinCode: resolvedCode,
        joinUrl,
        inviteEmail,
      })
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
      setShareNote('Invitation message copied and PNG card downloaded.')
    } catch (err) {
      if (err?.name === 'AbortError') return
      console.error('Share failed:', err)
      try {
        await copyText(inviteMessage)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
        setShareNote('Native share unavailable. Clean invitation copied to clipboard.')
      } catch {
        setShareNote('Could not share invitation. Please use Copy link.')
      }
    } finally {
      shareLockRef.current = false
      setSharing(false)
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Share workspace invite card"
    >
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-[500px] flex flex-col gap-3 my-auto">
        <NotchCard
          corner="tr"
          notchWidth={132}
          notchHeight={44}
          radius={20}
          notchRadius={14}
          notch={
            <span className="px-3.5 h-8 rounded-full bg-[#30242F] border border-[#A1A19A]/25 text-[#F3F3EE] text-[11px] font-mono-tabular font-medium tracking-wide flex items-center justify-center">
              WORKSPACE
            </span>
          }
          contentClassName="overflow-hidden bg-[#20201F] text-[#F3F3EE] border border-[#A1A19A]/15"
        >
          <div className="p-5 sm:p-6 flex flex-col gap-5">
            {/* Brand */}
            <div className="flex items-center justify-between pr-28 sm:pr-32">
              <div className="flex items-center gap-2.5">
                <TaskFlowMark size={28} />
                <span className="text-[14px] font-medium text-[#F3F3EE]">TaskFlow</span>
              </div>
            </div>

            {/* Title */}
            <div>
              <h2 className="text-[20px] sm:text-[24px] font-semibold tracking-[-0.02em] text-[#F3F3EE] leading-tight break-words">
                Join {projectTitle}
              </h2>
              {inviteEmail && (
                <p className="text-[12px] text-[#A1A19A] mt-1 truncate">
                  Invited: {inviteEmail}
                </p>
              )}
            </div>

            {/* 3-Column Metadata */}
            <div className="grid grid-cols-3 gap-3 py-1 border-y border-[#A1A19A]/12">
              <div className="py-2 pr-2 border-r border-[#A1A19A]/12 min-w-0">
                <div className="text-[11px] text-[#A1A19A]">Role</div>
                <div className="text-[13px] font-medium text-[#F3F3EE] truncate mt-0.5">
                  {resolvedRole}
                </div>
              </div>
              <div className="py-2 pr-2 border-r border-[#A1A19A]/12 min-w-0">
                <div className="text-[11px] text-[#A1A19A]">Host</div>
                <div className="text-[13px] font-medium text-[#F3F3EE] truncate mt-0.5">
                  {hostName}
                </div>
              </div>
              <div className="py-2 min-w-0">
                <div className="text-[11px] text-[#A1A19A]">Invite Code</div>
                <div className="text-[13px] font-mono-tabular font-medium text-[#F3F3EE] truncate mt-0.5">
                  {resolvedCode || 'OPEN'}
                </div>
              </div>
            </div>

            <p className="text-[13px] text-[#B6B6AF] leading-relaxed">
              Collaborate on tasks, daily standups, notes, and scheduled meetings in one shared workspace.
            </p>
          </div>

          {/* Card Footer */}
          <div className="px-5 sm:px-6 py-4 bg-[#151514] border-t border-[#A1A19A]/12 flex items-center justify-between gap-3">
            <span className="text-[12px] font-mono-tabular text-[#A1A19A] truncate">
              {joinUrl.replace(/^https?:\/\//, '')}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="h-9 px-4 rounded-lg bg-[#5E3A5C] text-[#F3F3EE] border border-[#A1A19A]/20 text-[12px] font-medium inline-flex items-center gap-1.5 shrink-0 hover:bg-[#30242F] transition-colors cursor-pointer"
            >
              {copied ? <Check size={13} strokeWidth={2} /> : <Copy size={13} strokeWidth={1.6} />}
              <span>{copied ? 'Copied' : 'Copy link'}</span>
            </button>
          </div>
        </NotchCard>

        {/* Share & Download Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="h-9 px-4 rounded-lg bg-[#F3F3EE] text-[#151514] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-white transition-colors cursor-pointer"
            >
              <Download size={14} strokeWidth={1.6} />
              <span>Download PNG</span>
            </button>

            <button
              type="button"
              onClick={handleShareCard}
              disabled={sharing}
              className="h-9 px-4 rounded-lg bg-[#5E3A5C] text-[#F3F3EE] border border-[#A1A19A]/25 text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[#30242F] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Share2 size={14} strokeWidth={1.6} />
              <span>{sharing ? 'Sharing…' : 'Share invite'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close invite card"
            className="w-9 h-9 rounded-lg bg-[#20201F] text-[#F3F3EE] border border-[#A1A19A]/15 flex items-center justify-center hover:bg-[#292926] transition-colors cursor-pointer"
          >
            <X size={15} strokeWidth={1.6} />
          </button>
        </div>

        {shareNote && (
          <p className="text-[12px] text-[#A1A19A] px-1" role="status">
            {shareNote}
          </p>
        )}
      </div>
    </div>,
    document.body
  )
}
