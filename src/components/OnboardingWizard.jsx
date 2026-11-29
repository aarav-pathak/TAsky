import { useState } from 'react'
import { updateProfile } from 'firebase/auth'
import { addDoc, arrayUnion, collection, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { db } from '../lib/firebase'
import { createJoinCode } from '../lib/firestoreQueries'
import { AVATARS, NotchCard, getAvatarById } from '../design'
import { Button } from './ui/button'
import { Select } from './ui/select'
import AppTour from './AppTour'
import { cn } from '../lib/utils'

const ROLES = [
  { value: 'Founder', label: 'Founder' },
  { value: 'Product', label: 'Product' },
  { value: 'Engineering', label: 'Engineering' },
  { value: 'Design', label: 'Design' },
  { value: 'Operations', label: 'Operations' },
]

export default function OnboardingWizard({ user, initialName = '', onComplete }) {
  const [step, setStep] = useState(1)
  const [displayName, setDisplayName] = useState(
    initialName || user?.displayName || user?.email?.split('@')[0] || ''
  )
  const [role, setRole] = useState('Product')
  const [avatarId, setAvatarId] = useState(
    () => getAvatarById(user?.photoURL)?.id || AVATARS[0].id
  )
  const [projectName, setProjectName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [videoFinished, setVideoFinished] = useState(false)
  const [introTab, setIntroTab] = useState('film') // 'film' | 'tour'

  const selectedAvatarObj = AVATARS.find((a) => a.id === avatarId) || AVATARS[0]

  const handleFinish = async (skipInvite = false) => {
    if (!user) return
    setLoading(true)
    setError('')
    try {
      const cleanName = displayName.trim() || user.email?.split('@')[0] || 'Member'
      const photoURL = `avatar:${avatarId}`
      localStorage.setItem(`taskflow_avatar_${user.uid}`, photoURL)

      await updateProfile(user, { displayName: cleanName, photoURL })
      await setDoc(
        doc(db, 'users', user.uid),
        {
          uid: user.uid,
          email: user.email || '',
          displayName: cleanName,
          role,
          photoURL,
          onboardedAt: serverTimestamp(),
        },
        { merge: true }
      )

      let createdProjectId = null
      if (projectName.trim()) {
        const joinCode = createJoinCode()
        const projRef = doc(collection(db, 'projects'))
        const batch = writeBatch(db)
        batch.set(projRef, {
          title: projectName.trim(),
          leaderId: user.uid,
          memberIds: [user.uid],
          joinCode,
          members: [{ uid: user.uid, email: user.email, designation: role || 'Project Lead' }],
          healthStatus: 'on_track',
          createdAt: serverTimestamp(),
        })
        batch.set(doc(db, 'project_invites', joinCode), {
          projectId: projRef.id,
          workspaceId: user.uid,
          createdAt: serverTimestamp(),
        })
        await batch.commit()
        createdProjectId = projRef.id
      }

      const cleanInvite = !skipInvite ? inviteEmail.trim().toLowerCase() : ''
      if (cleanInvite) {
        await addDoc(collection(db, 'workspace_members'), {
          email: cleanInvite,
          role: 'Member',
          status: 'Pending',
          workspaceId: user.uid,
          createdAt: serverTimestamp(),
        })
        if (createdProjectId) {
          await updateDoc(doc(db, 'projects', createdProjectId), {
            members: arrayUnion({
              email: cleanInvite,
              designation: 'Member',
              uid: `pending_${cleanInvite}`,
            }),
          })
        }
      }

      setStep('video')
    } catch (err) {
      setError(err.message || 'Could not complete onboarding.')
    } finally {
      setLoading(false)
    }
  }

  const completeAndEnter = () => {
    if (user?.uid) {
      localStorage.removeItem(`taskflow_needs_onboarding_${user.uid}`)
    }
    onComplete?.()
  }

  if (step === 'video') {
    return (
      <NotchCard
        corner="tr"
        notchWidth={92}
        notchHeight={42}
        notch={
          <span className="px-2.5 h-7 rounded-full bg-[#5E3A5C] text-[#F3F3EE] text-[11px] font-mono-tabular flex items-center justify-center">
            Tour
          </span>
        }
        className="w-full max-w-[680px]"
        contentClassName="p-5 sm:p-6 flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pr-20">
          <div>
            <h1 className="text-[20px] sm:text-[22px] font-semibold tracking-[-0.02em] text-[#20201F] dark:text-[#F3F3EE]">
              Welcome to TaskFlow
            </h1>
            <p className="text-[13px] text-[#686861] dark:text-[#9A9A93] mt-0.5">
              Watch the 20-second launch film to unlock your workspace.
            </p>
          </div>
          <div className="flex gap-1 p-1 rounded-lg bg-[#ECECE8] dark:bg-[#292926]">
            {[
              { id: 'film', label: 'Launch film' },
              { id: 'tour', label: 'App tour' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setIntroTab(t.id)}
                className={cn(
                  'h-7 px-3 rounded-md text-[12px] font-medium transition-colors cursor-pointer',
                  introTab === t.id
                    ? 'bg-white dark:bg-[#20201F] text-[#20201F] dark:text-[#F3F3EE]'
                    : 'text-[#686861] dark:text-[#9A9A93] hover:text-[#20201F] dark:hover:text-[#F3F3EE]'
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {introTab === 'film' ? (
          <div className="w-full overflow-hidden rounded-xl border border-[#30242F]/15 dark:border-[#A1A19A]/15 bg-black">
            <video
              src="/taskflow-launch.mp4"
              poster="/taskflow-launch.jpg"
              autoPlay
              playsInline
              controls
              onEnded={() => {
                setVideoFinished(true)
                completeAndEnter()
              }}
              onError={() => setVideoFinished(true)}
              className="w-full aspect-video object-cover block"
            />
          </div>
        ) : (
          <AppTour compact />
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[12px] text-[#686861] dark:text-[#9A9A93]">
            {videoFinished ? 'Ready to enter your workspace.' : 'Plays automatically (20s)'}
          </span>
          <Button
            type="button"
            variant="accent"
            disabled={!videoFinished}
            onClick={completeAndEnter}
            className="h-10 px-5"
          >
            <span>Enter workspace</span>
            <ArrowRight size={15} strokeWidth={1.6} />
          </Button>
        </div>
      </NotchCard>
    )
  }

  return (
    <NotchCard
      corner="tr"
      notchWidth={82}
      notchHeight={42}
      notch={
        <span className="px-2.5 h-7 rounded-full bg-[#5E3A5C] text-[#F3F3EE] text-[11px] font-mono-tabular flex items-center justify-center">
          {step}/3
        </span>
      }
      className="w-full max-w-[440px]"
      contentClassName="p-6 sm:p-7 flex flex-col gap-5"
    >
      {/* Progress Dots */}
      <div className="flex items-center gap-1.5 pr-16">
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={cn(
              'h-1.5 rounded-full transition-all duration-200',
              n <= step ? 'w-7 bg-[#5E3A5C]' : 'w-5 bg-black/[0.08] dark:bg-white/[0.1]'
            )}
          />
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="px-3 py-2.5 rounded-lg text-[13px] bg-[#dc2626]/10 text-[#dc2626] dark:text-[#e5484d] border border-[#dc2626]/20"
        >
          {error}
        </div>
      )}

      {step === 1 && (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            if (!displayName.trim()) {
              setError('Please enter your full name.')
              return
            }
            setError('')
            setStep(2)
          }}
          className="flex flex-col gap-4"
        >
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#20201F] dark:text-[#F3F3EE]">
              Set up your profile
            </h1>
            <p className="text-[13px] text-[#525252] dark:text-[#a1a1a6] mt-1">
              Choose how teammates see your name, role, and avatar.
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="wizard-name" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
              Full name
            </label>
            <input
              id="wizard-name"
              type="text"
              required
              autoFocus
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Aarav Pathak"
              className="h-10 px-3 rounded-xl text-[14px] bg-[#F7F7F4]/85 dark:bg-[#292926]/85 border border-black/[0.08] dark:border-white/[0.08] text-[#20201F] dark:text-[#F3F3EE] focus:outline-none focus:border-[#5E3A5C]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="wizard-role" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
              Role
            </label>
            <Select
              id="wizard-role"
              value={role}
              onChange={setRole}
              options={ROLES}
              ariaLabel="Role"
              className="h-10 w-full"
            />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                Avatar
              </span>
              <span className="text-[11px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                {selectedAvatarObj.label}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2.5">
              {AVATARS.map((av) => {
                const active = av.id === avatarId
                return (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setAvatarId(av.id)}
                    aria-label={`Select ${av.label} avatar`}
                    aria-pressed={active}
                    className={cn(
                      'h-11 rounded-full flex items-center justify-center transition-all cursor-pointer',
                      av.bg,
                      active
                        ? 'ring-2 ring-[#5E3A5C] dark:ring-[#F3F3EE] scale-[1.04]'
                        : 'opacity-75 hover:opacity-100'
                    )}
                  >
                    {av.render(22)}
                  </button>
                )
              })}
            </div>
          </div>

          <Button type="submit" variant="accent" disabled={!displayName.trim()} className="h-10 w-full mt-1">
            <span>Continue</span>
            <ArrowRight size={15} strokeWidth={1.6} />
          </Button>
        </form>
      )}

      {step === 2 && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setStep(3)
          }}
          className="flex flex-col gap-4"
        >
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#20201F] dark:text-[#F3F3EE]">
              Name your first project
            </h1>
            <p className="text-[13px] text-[#525252] dark:text-[#a1a1a6] mt-1">
              Create a project folder now, or skip and create one later.
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="wizard-project" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
              Project name
            </label>
            <input
              id="wizard-project"
              type="text"
              autoFocus
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Product Launch"
              className="h-10 px-3 rounded-xl text-[14px] bg-[#F7F7F4]/85 dark:bg-[#292926]/85 border border-black/[0.08] dark:border-white/[0.08] text-[#20201F] dark:text-[#F3F3EE] focus:outline-none focus:border-[#5E3A5C]"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setStep(1)} className="h-10 px-3">
              <ArrowLeft size={15} strokeWidth={1.6} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setProjectName('')
                setStep(3)
              }}
              className="h-10 px-3 text-[13px]"
            >
              Skip for now
            </Button>
            <Button type="submit" variant="accent" className="h-10 flex-1">
              <span>Continue</span>
              <ArrowRight size={15} strokeWidth={1.6} />
            </Button>
          </div>
        </form>
      )}

      {step === 3 && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleFinish(false)
          }}
          className="flex flex-col gap-4"
        >
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#20201F] dark:text-[#F3F3EE]">
              Invite a teammate
            </h1>
            <p className="text-[13px] text-[#525252] dark:text-[#a1a1a6] mt-1">
              Optional. You can always invite collaborators from Team later.
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="wizard-invite" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
              Teammate email (optional)
            </label>
            <input
              id="wizard-invite"
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@company.com"
              className="h-10 px-3 rounded-xl text-[14px] bg-[#F7F7F4]/85 dark:bg-[#292926]/85 border border-black/[0.08] dark:border-white/[0.08] text-[#20201F] dark:text-[#F3F3EE] focus:outline-none focus:border-[#5E3A5C]"
            />
          </div>

          {/* Summary Recap */}
          <div className="rounded-xl p-3.5 bg-white/60 dark:bg-[#151514]/60 border border-black/[0.06] dark:border-white/[0.07] flex items-center gap-3">
            <span className={cn('w-9 h-9 rounded-full flex items-center justify-center shrink-0', selectedAvatarObj.bg)}>
              {selectedAvatarObj.render(20)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-[#20201F] dark:text-[#F3F3EE] truncate">
                {displayName.trim() || 'Member'} · {role}
              </div>
              <div className="text-[11px] font-mono-tabular text-[#737373] dark:text-[#85858b] truncate">
                {projectName.trim() ? `Project: ${projectName.trim()}` : 'Ready to open workspace'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep(2)}
              disabled={loading}
              className="h-10 px-3"
            >
              <ArrowLeft size={15} strokeWidth={1.6} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={loading}
              onClick={() => handleFinish(true)}
              className="h-10 px-3 text-[13px]"
            >
              Skip
            </Button>
            <Button type="submit" variant="accent" disabled={loading} className="h-10 flex-1">
              <Check size={15} strokeWidth={1.7} />
              <span>{loading ? 'Setting up…' : 'Continue'}</span>
            </Button>
          </div>
        </form>
      )}
    </NotchCard>
  )
}
