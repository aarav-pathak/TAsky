import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { updateProfile } from 'firebase/auth'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { db } from '../lib/firebase'
import {
  signInWithEmail,
  signUpWithEmail,
  signInWithGoogle,
  handleGoogleRedirectResult,
} from '../lib/auth'
import {
  ArrowRight,
  ArrowLeft,
  Sun,
  Moon,
  Check,
  FolderKanban,
  CheckSquare,
  Calendar,
  FileText,
  Users,
  Video,
  Layers,
} from 'lucide-react'
import { Button } from '../components/ui/button'
import { DataConnectorShowcase } from '../components/ui/data-connector-showcase'
import DiamondBackground from '../components/DiamondBackground'
import { TaskFlowLogo } from '../design'

const WORKSPACE_CONNECTORS = [
  { id: 'projects', name: 'Projects', status: 'Synced', latencyMs: 12, side: 'left', slot: 'top', icon: FolderKanban },
  { id: 'tasks', name: 'Tasks', status: 'Ready', latencyMs: 9, side: 'left', slot: 'middle', icon: CheckSquare },
  { id: 'calendar', name: 'Calendar', status: 'Synced', latencyMs: 14, side: 'left', slot: 'bottom', icon: Calendar },
  { id: 'notes', name: 'Notes', status: 'Ready', latencyMs: 11, side: 'right', slot: 'top', icon: FileText },
  { id: 'team', name: 'Team', status: 'Synced', latencyMs: 16, side: 'right', slot: 'middle', icon: Users },
  { id: 'meetings', name: 'Meetings', status: 'Streaming', latencyMs: 18, side: 'right', slot: 'bottom', icon: Video },
]

function formatAuthError(err) {
  const code = err?.code || ''
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') return 'Incorrect email or password.'
  if (code === 'auth/email-already-in-use') return 'An account with this email already exists. Try signing in.'
  if (code === 'auth/weak-password') return 'Password must be at least 6 characters.'
  if (code === 'auth/invalid-email') return 'Please enter a valid email address.'
  if (code === 'auth/popup-closed-by-user') return 'Sign-in popup was closed.'
  return err?.message || 'Authentication failed.'
}

export default function AuthPage() {
  const [mode, setMode] = useState('signin') // 'signin' | 'signup'
  const [step, setStep] = useState('email') // 'email' | 'password' | 'onboarding'
  const [onboardStep, setOnboardStep] = useState(1) // 1 | 2
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [firstProject, setFirstProject] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const emailInputRef = useRef(null)
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()
  const { theme, toggleTheme } = useTheme()

  useEffect(() => {
    handleGoogleRedirectResult()
      .then((result) => {
        if (result?.user) navigate('/dashboard', { replace: true })
      })
      .catch((err) => {
        if (err?.code !== 'auth/no-auth-event') {
          console.error('Redirect error:', err)
        }
      })
  }, [navigate])

  useEffect(() => {
    if (!authLoading && user && step !== 'onboarding') {
      navigate('/dashboard', { replace: true })
    }
  }, [user, authLoading, navigate, step])

  const focusAuthInput = () => {
    emailInputRef.current?.focus()
  }

  const handleEmailStep = (e) => {
    e.preventDefault()
    if (!email.trim()) return
    setError('')
    setStep('password')
  }

  const handlePasswordSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      if (mode === 'signup') {
        await signUpWithEmail(email.trim(), password)
        setDisplayName(email.trim().split('@')[0])
        setStep('onboarding')
        setOnboardStep(1)
      } else {
        await signInWithEmail(email.trim(), password)
        navigate('/dashboard', { replace: true })
      }
    } catch (err) {
      if (mode === 'signin' && (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential')) {
        try {
          await signUpWithEmail(email.trim(), password)
          setDisplayName(email.trim().split('@')[0])
          setStep('onboarding')
          setOnboardStep(1)
        } catch (signUpErr) {
          setError(formatAuthError(signUpErr))
        }
      } else {
        setError(formatAuthError(err))
      }
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleSubmit = async () => {
    setLoading(true)
    setError('')
    try {
      const result = await signInWithGoogle()
      if (result?.user) {
        const isNew =
          result.user.metadata?.creationTime &&
          result.user.metadata.creationTime === result.user.metadata.lastSignInTime
        if (isNew) {
          setDisplayName(result.user.displayName || result.user.email?.split('@')[0] || '')
          setStep('onboarding')
          setOnboardStep(1)
        } else {
          navigate('/dashboard', { replace: true })
        }
      }
    } catch (err) {
      setError(formatAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  const handleFinishOnboarding = async (e) => {
    e.preventDefault()
    if (!user) return
    setLoading(true)
    setError('')
    try {
      if (displayName.trim() && displayName.trim() !== user.displayName) {
        await updateProfile(user, { displayName: displayName.trim() })
      }
      if (firstProject.trim()) {
        await addDoc(collection(db, 'projects'), {
          title: firstProject.trim(),
          leaderId: user.uid,
          members: [{ uid: user.uid, email: user.email, designation: 'Project Lead' }],
          healthStatus: 'on_track',
          createdAt: serverTimestamp(),
        })
      }
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err.message || 'Could not complete setup.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen relative overflow-hidden bg-[#fafafa] dark:bg-[#141415] text-[#171717] dark:text-[#ededed] flex flex-col">
      <DiamondBackground />

      {/* Top Bar */}
      <header className="relative z-10 h-14 px-6 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between max-w-6xl w-full mx-auto">
        <TaskFlowLogo size={28} />

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="h-8 w-8 rounded-lg flex items-center justify-center text-[#525252] dark:text-[#a1a1a6] border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#19191b] hover:bg-[#f4f4f5] dark:hover:bg-[#232325] transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun size={15} strokeWidth={1.5} /> : <Moon size={15} strokeWidth={1.5} />}
        </button>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-6">
        {step === 'onboarding' ? (
          <div className="w-full max-w-[420px] cut-box grain-surface rounded-[24px] p-8">
            <div className="flex items-center justify-between mb-6">
              <span className="text-[12px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                Step {onboardStep} of 2
              </span>
              <div className="flex gap-1.5">
                <span className="w-6 h-1.5 rounded-full bg-[#235347]" />
                <span
                  className={
                    onboardStep === 2
                      ? 'w-6 h-1.5 rounded-full bg-[#235347]'
                      : 'w-6 h-1.5 rounded-full bg-black/[0.08] dark:bg-white/[0.08]'
                  }
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 px-3 py-2.5 rounded-lg text-[13px] bg-[#dc2626]/10 text-[#dc2626] dark:text-[#e5484d] border border-[#dc2626]/20"
              >
                {error}
              </div>
            )}

            {onboardStep === 1 ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  setOnboardStep(2)
                }}
                className="flex flex-col gap-4"
              >
                <div>
                  <h1 className="text-[22px] font-semibold tracking-[-0.02em] mb-1">
                    Set up your profile
                  </h1>
                  <p className="text-[14px] text-[#525252] dark:text-[#a1a1a6]">
                    How should teammates see your name across projects and standups?
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="onboard-name" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                    Full name
                  </label>
                  <input
                    id="onboard-name"
                    type="text"
                    required
                    autoFocus
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] focus:outline-none focus:border-[#2563eb]"
                  />
                </div>

                <Button type="submit" variant="accent" className="h-10 w-full mt-2">
                  <span>Continue</span>
                  <ArrowRight size={16} strokeWidth={1.5} />
                </Button>
              </form>
            ) : (
              <form onSubmit={handleFinishOnboarding} className="flex flex-col gap-4">
                <div>
                  <h1 className="text-[22px] font-semibold tracking-[-0.02em] mb-1">
                    Create your first project
                  </h1>
                  <p className="text-[14px] text-[#525252] dark:text-[#a1a1a6]">
                    Start tracking tasks right away, or skip and explore the workspace.
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="onboard-project" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                    Project name (optional)
                  </label>
                  <input
                    id="onboard-project"
                    type="text"
                    autoFocus
                    value={firstProject}
                    onChange={(e) => setFirstProject(e.target.value)}
                    placeholder="Q4 Product Launch"
                    className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] focus:outline-none focus:border-[#2563eb]"
                  />
                </div>

                <div className="flex gap-2 mt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setOnboardStep(1)}
                    disabled={loading}
                    className="h-10 px-3"
                  >
                    <ArrowLeft size={16} strokeWidth={1.5} />
                  </Button>
                  <Button type="submit" variant="accent" disabled={loading} className="h-10 flex-1">
                    <Check size={16} strokeWidth={1.5} />
                    <span>{loading ? 'Finishing…' : 'Open workspace'}</span>
                  </Button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-8 items-center">
            {/* Auth Card */}
            <div className="w-full cut-box grain-surface rounded-[24px] p-7">
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#f4f4f5] dark:bg-[#232325] rounded-lg mb-6">
                {[
                  { id: 'signin', label: 'Sign in' },
                  { id: 'signup', label: 'Create account' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setMode(tab.id)
                      setError('')
                    }}
                    className={
                      mode === tab.id
                        ? 'h-8 rounded-md text-[13px] font-medium bg-white dark:bg-[#19191b] text-[#171717] dark:text-[#ededed] shadow-[0_1px_2px_rgba(0,0,0,0.05)] cursor-pointer'
                        : 'h-8 rounded-md text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6] hover:text-[#171717] dark:hover:text-[#ededed] cursor-pointer'
                    }
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <h1 className="text-[22px] font-semibold tracking-[-0.02em] leading-[1.2] mb-1.5">
                {step === 'email'
                  ? mode === 'signin'
                    ? 'Sign in to TaskFlow'
                    : 'Create your workspace'
                  : 'Enter your password'}
              </h1>
              <p className="text-[14px] text-[#525252] dark:text-[#a1a1a6] mb-6">
                {step === 'email'
                  ? 'Projects, tasks, notes, and meetings in one place.'
                  : email}
              </p>

              {error && (
                <div
                  role="alert"
                  className="mb-4 px-3 py-2.5 rounded-lg text-[13px] bg-[#dc2626]/10 dark:bg-[#e5484d]/15 text-[#dc2626] dark:text-[#e5484d] border border-[#dc2626]/20 dark:border-[#e5484d]/25"
                >
                  {error}
                </div>
              )}

              {step === 'email' ? (
                <div className="flex flex-col gap-4">
                  <form onSubmit={handleEmailStep} className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="auth-email" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                        Email
                      </label>
                      <input
                        ref={emailInputRef}
                        id="auth-email"
                        type="email"
                        required
                        autoFocus
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] dark:placeholder:text-[#85858b] focus:outline-none focus:border-[#2563eb] dark:focus:border-[#3b82f6] transition-colors"
                      />
                    </div>
                    <Button type="submit" variant="accent" className="w-full h-10">
                      <span>Continue</span>
                      <ArrowRight size={16} strokeWidth={1.5} />
                    </Button>
                  </form>

                  <div className="flex items-center gap-3 my-1">
                    <div className="h-px flex-1 bg-black/[0.08] dark:bg-white/[0.08]" />
                    <span className="text-[12px] text-[#737373] dark:text-[#85858b]">or</span>
                    <div className="h-px flex-1 bg-black/[0.08] dark:bg-white/[0.08]" />
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleGoogleSubmit}
                    disabled={loading}
                    className="w-full h-10"
                  >
                    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
                      <path fill="#EA4335" d="M24 9.5c3.14 0 5.95 1.08 8.17 2.85l6.1-6.1C34.46 3.1 29.55 1 24 1 14.82 1 7.07 6.48 3.69 14.17l7.09 5.51C12.5 13.36 17.76 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.1 24.55c0-1.64-.15-3.22-.42-4.73H24v9.17h12.42c-.54 2.9-2.17 5.36-4.63 7.01l7.18 5.58C43.19 37.17 46.1 31.3 46.1 24.55z" />
                      <path fill="#FBBC05" d="M10.78 28.32A14.5 14.5 0 0 1 9.5 24c0-1.5.26-2.95.72-4.32l-7.09-5.51A23.02 23.02 0 0 0 1 24c0 3.7.88 7.2 2.44 10.28l7.34-5.96z" />
                      <path fill="#34A853" d="M24 47c5.55 0 10.2-1.84 13.6-4.99l-7.18-5.58c-1.88 1.27-4.3 2.02-6.42 2.02-6.24 0-11.5-3.86-13.22-9.13l-7.34 5.96C7.07 41.52 14.82 47 24 47z" />
                    </svg>
                    <span>Continue with Google</span>
                  </Button>
                </div>
              ) : (
                <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="auth-password" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                      Password
                    </label>
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      autoFocus
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                      className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] dark:placeholder:text-[#85858b] focus:outline-none focus:border-[#2563eb] dark:focus:border-[#3b82f6] transition-colors"
                    />
                  </div>

                  <div className="flex gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={loading}
                      onClick={() => {
                        setStep('email')
                        setError('')
                      }}
                      className="h-10 px-3"
                    >
                      <ArrowLeft size={16} strokeWidth={1.5} />
                      <span>Back</span>
                    </Button>
                    <Button type="submit" variant="accent" disabled={loading} className="flex-1 h-10">
                      {loading ? 'Working…' : mode === 'signin' ? 'Sign in' : 'Create account'}
                    </Button>
                  </div>
                </form>
              )}
            </div>

            {/* Workflow Showcase */}
            <DataConnectorShowcase
              badge="Workflow sync"
              badgeIcon={<Layers size={14} strokeWidth={1.5} aria-hidden="true" />}
              title="Connect your work"
              description="Projects, tasks, calendars, notes, and meetings synced in one workspace."
              ctaLabel="Get started"
              connectors={WORKSPACE_CONNECTORS}
              defaultActiveId={null}
              showStatusPill
              animatePulse
              onCtaClick={focusAuthInput}
              onHubClick={focusAuthInput}
            />
          </div>
        )}
      </main>

      <footer className="relative z-10 py-4 px-6 flex items-center justify-center gap-4 text-[12px] text-[#737373] dark:text-[#85858b]">
        <button
          type="button"
          onClick={() => navigate('/about')}
          className="hover:text-[#171717] dark:hover:text-[#ededed] transition-colors cursor-pointer"
        >
          About &amp; Credits · Terms · Privacy · Cookies
        </button>
      </footer>
    </div>
  )
}
