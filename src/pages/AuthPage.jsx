import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import DiamondBackground from '../components/DiamondBackground'
import { useTheme } from '../contexts/ThemeContext'
import {
  signInWithEmail,
  signUpWithEmail,
  signInWithGoogle,
  handleGoogleRedirectResult,
  resetPassword,
} from '../lib/auth'
import {
  ArrowRight,
  Sun,
  Moon,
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
import OnboardingWizard from '../components/OnboardingWizard'
import DownloadAppCard from '../components/DownloadAppCard'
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
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential' || code === 'auth/user-not-found') {
    return 'Incorrect email or password.'
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Switch to Sign in.'
  }
  if (code === 'auth/weak-password') return 'Password must be at least 6 characters.'
  if (code === 'auth/invalid-email') return 'Please enter a valid email address.'
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Sign-in popup was closed before completing.'
  }
  if (code === 'auth/popup-blocked') return 'Google sign-in popup was blocked. Please allow popups for this site in your browser settings and try again.'
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists with this email using a different sign-in method.'
  }
  if (code === 'auth/network-request-failed') return 'Network error. Check your internet connection and try again.'
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a moment and try again.'
  if (code === 'auth/operation-not-allowed') return 'This sign-in method is not enabled in Firebase Console.'
  if (code === 'auth/unauthorized-domain') return 'This domain is not authorized in Firebase Console.'
  return err?.message || 'Authentication failed.'
}

function isNewFirebaseUser(firebaseUser) {
  const created = Date.parse(firebaseUser?.metadata?.creationTime || '')
  const lastSignIn = Date.parse(firebaseUser?.metadata?.lastSignInTime || '')
  if (Number.isNaN(created) || Number.isNaN(lastSignIn)) return false
  return Math.abs(lastSignIn - created) < 5000
}

export default function AuthPage() {
  const [mode, setMode] = useState('signin') // 'signin' | 'signup'
  const [step, setStep] = useState('form') // 'form' | 'onboarding'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)

  const emailInputRef = useRef(null)
  const pendingOnboardingRef = useRef(false)
  const authLockRef = useRef(false)
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()
  const { theme, toggleTheme } = useTheme()

  useEffect(() => {
    handleGoogleRedirectResult()
      .then((result) => {
        if (result?.user) {
          if (isNewFirebaseUser(result.user)) {
            localStorage.setItem(`taskflow_needs_onboarding_${result.user.uid}`, '1')
            pendingOnboardingRef.current = true
            setDisplayName(result.user.displayName || result.user.email?.split('@')[0] || '')
            setStep('onboarding')
          } else {
            navigate('/dashboard', { replace: true })
          }
        }
      })
      .catch((err) => {
        if (err?.code !== 'auth/no-auth-event') {
          setError(formatAuthError(err))
        }
      })
  }, [navigate])

  useEffect(() => {
    if (!authLoading && user && step !== 'onboarding' && !pendingOnboardingRef.current) {
      const needsOnboarding = localStorage.getItem(`taskflow_needs_onboarding_${user.uid}`) === '1'
      if (needsOnboarding) {
        pendingOnboardingRef.current = true
        setDisplayName(user.displayName || user.email?.split('@')[0] || '')
        setStep('onboarding')
        return
      }
      navigate('/dashboard', { replace: true })
    }
  }, [user, authLoading, navigate, step])

  const focusAuthInput = () => {
    emailInputRef.current?.focus()
  }

  const handleEmailSubmit = async (e) => {
    e.preventDefault()
    if (authLockRef.current) return
    const trimmed = email.trim()
    setNotice('')
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Please enter a valid email address.')
      emailInputRef.current?.focus()
      return
    }
    if (!password) {
      setError('Please enter your password.')
      return
    }
    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    authLockRef.current = true
    setLoading(true)
    setError('')
    try {
      if (mode === 'signup') {
        pendingOnboardingRef.current = true
        const cred = await signUpWithEmail(trimmed, password)
        if (cred?.user?.uid) {
          localStorage.setItem(`taskflow_needs_onboarding_${cred.user.uid}`, '1')
        }
        setDisplayName(trimmed.split('@')[0])
        setStep('onboarding')
      } else {
        await signInWithEmail(trimmed, password)
        navigate('/dashboard', { replace: true })
      }
    } catch (err) {
      pendingOnboardingRef.current = false
      setError(formatAuthError(err))
    } finally {
      authLockRef.current = false
      setLoading(false)
    }
  }

  const handleForgotPassword = async () => {
    if (authLockRef.current) return
    const trimmed = email.trim()
    setError('')
    setNotice('')
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Enter your email address above first to receive a password reset link.')
      emailInputRef.current?.focus()
      return
    }
    authLockRef.current = true
    setLoading(true)
    try {
      await resetPassword(trimmed)
      setNotice(`Password reset link sent to ${trimmed}. Check your inbox.`)
    } catch (err) {
      setError(formatAuthError(err))
    } finally {
      authLockRef.current = false
      setLoading(false)
    }
  }

  const handleGoogleSubmit = async () => {
    if (authLockRef.current) return
    authLockRef.current = true
    setLoading(true)
    setError('')
    setNotice('')
    try {
      const result = await signInWithGoogle()
      if (result?.user) {
        if (isNewFirebaseUser(result.user)) {
          localStorage.setItem(`taskflow_needs_onboarding_${result.user.uid}`, '1')
          pendingOnboardingRef.current = true
          setDisplayName(result.user.displayName || result.user.email?.split('@')[0] || '')
          setStep('onboarding')
        } else {
          navigate('/dashboard', { replace: true })
        }
      }
    } catch (err) {
      pendingOnboardingRef.current = false
      setError(formatAuthError(err))
    } finally {
      authLockRef.current = false
      setLoading(false)
    }
  }

  return (
    <div className="min-h-[100dvh] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] relative overflow-x-hidden bg-[#F3F3EE] dark:bg-[#151514] text-[#20201F] dark:text-[#F3F3EE] flex flex-col">
      <DiamondBackground />

      {/* Top Bar */}
      <header className="relative z-10 h-14 px-6 border-b border-[#30242F]/12 dark:border-[#A1A19A]/12 flex items-center justify-between max-w-6xl w-full mx-auto">
        <TaskFlowLogo size={28} />

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="h-8 w-8 rounded-lg flex items-center justify-center text-[#585853] dark:text-[#9A9A93] border border-[#30242F]/15 dark:border-[#A1A19A]/15 bg-white dark:bg-[#20201F] hover:bg-[#ECECE8] dark:hover:bg-[#292926] transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun size={15} strokeWidth={1.5} /> : <Moon size={15} strokeWidth={1.5} />}
        </button>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center gap-6 p-4 sm:p-6">
        {step === 'onboarding' ? (
          <OnboardingWizard
            user={user}
            initialName={displayName}
            onComplete={() => {
              pendingOnboardingRef.current = false
              navigate('/dashboard', { replace: true })
            }}
          />
        ) : (
          <>
            <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-8 items-center">
              {/* Auth Card */}
              <div className="w-full cut-box rounded-[24px] p-7">
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#ECECE8] dark:bg-[#292926] rounded-lg mb-6">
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
                        setNotice('')
                      }}
                      className={
                        mode === tab.id
                          ? 'h-8 rounded-md text-[13px] font-medium bg-white dark:bg-[#20201F] text-[#20201F] dark:text-[#F3F3EE] shadow-[0_1px_2px_rgba(0,0,0,0.06)] cursor-pointer'
                          : 'h-8 rounded-md text-[13px] font-medium text-[#686861] dark:text-[#9A9A93] hover:text-[#20201F] dark:hover:text-[#F3F3EE] cursor-pointer'
                      }
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <h1 className="text-[22px] font-semibold tracking-[-0.02em] leading-[1.2] mb-1.5">
                  {mode === 'signin' ? 'Welcome back' : 'Create your workspace'}
                </h1>
                <p className="text-[14px] text-[#686861] dark:text-[#9A9A93] mb-5">
                  {mode === 'signin'
                    ? 'Sign in with your existing TaskFlow account.'
                    : 'Set up your profile, first project, and quick tour.'}
                </p>

                {error && (
                  <div
                    role="alert"
                    className="mb-4 px-3 py-2.5 rounded-lg text-[13px] bg-[#9B3B4E]/10 dark:bg-[#2C141E] text-[#8F2D42] dark:text-[#E5A4B3] border border-[#9B3B4E]/25 dark:border-[#A1A19A]/28"
                  >
                    {error}
                    {error.includes('popups') && (
                      <p className="mt-1.5 text-[12px] opacity-80">
                        Safari: Settings → Websites → Pop-up Windows → Allow for this site. Then try again.
                      </p>
                    )}
                  </div>
                )}

                {notice && (
                  <div
                    role="status"
                    className="mb-4 px-3 py-2.5 rounded-lg text-[13px] bg-[#5E3A5C]/12 dark:bg-[#5E3A5C]/30 text-[#30242F] dark:text-[#A1A19A] border border-[#5E3A5C]/25"
                  >
                    {notice}
                  </div>
                )}

                <div className="flex flex-col gap-4">
                  <form noValidate onSubmit={handleEmailSubmit} className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="auth-email" className="text-[13px] font-medium text-[#585853] dark:text-[#9A9A93]">
                        Email
                      </label>
                      <input
                        ref={emailInputRef}
                        id="auth-email"
                        type="email"
                        autoFocus
                        autoComplete="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value)
                          if (error) setError('')
                        }}
                        placeholder="name@company.com"
                        className="h-10 px-3 rounded-lg text-[14px] bg-[#F7F7F4] dark:bg-[#292926] border border-[#30242F]/15 dark:border-[#A1A19A]/15 text-[#20201F] dark:text-[#F3F3EE] placeholder:text-[#686861] dark:placeholder:text-[#9A9A93] focus:outline-none focus:border-[#5E3A5C] transition-colors"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="auth-password" className="text-[13px] font-medium text-[#585853] dark:text-[#9A9A93]">
                          Password
                        </label>
                        {mode === 'signin' && (
                          <button
                            type="button"
                            onClick={handleForgotPassword}
                            disabled={loading}
                            className="text-[12px] font-medium text-[#5E3A5C] dark:text-[#A1A19A] hover:underline cursor-pointer"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <input
                        id="auth-password"
                        type="password"
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value)
                          if (error) setError('')
                        }}
                        placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                        className="h-10 px-3 rounded-lg text-[14px] bg-[#F7F7F4] dark:bg-[#292926] border border-[#30242F]/15 dark:border-[#A1A19A]/15 text-[#20201F] dark:text-[#F3F3EE] placeholder:text-[#686861] dark:placeholder:text-[#9A9A93] focus:outline-none focus:border-[#5E3A5C] transition-colors"
                      />
                    </div>

                    <Button type="submit" variant="accent" disabled={loading} className="w-full h-10 mt-1">
                      <span>
                        {loading
                          ? mode === 'signin'
                            ? 'Signing in…'
                            : 'Creating account…'
                          : mode === 'signin'
                            ? 'Sign in'
                            : 'Create account'}
                      </span>
                      <ArrowRight size={16} strokeWidth={1.5} />
                    </Button>
                  </form>

                  <div className="flex items-center gap-3 my-1">
                    <div className="h-px flex-1 bg-[#30242F]/12 dark:bg-[#A1A19A]/12" />
                    <span className="text-[12px] text-[#686861] dark:text-[#9A9A93]">or</span>
                    <div className="h-px flex-1 bg-[#30242F]/12 dark:bg-[#A1A19A]/12" />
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

            <DownloadAppCard dismissible className="max-w-6xl" />
          </>
        )}
      </main>

      <footer className="relative z-10 py-4 px-6 flex items-center justify-center gap-4 text-[12px] text-[#686861] dark:text-[#9A9A93]">
        <button
          type="button"
          onClick={() => navigate('/about')}
          className="hover:text-[#20201F] dark:hover:text-[#F3F3EE] transition-colors cursor-pointer"
        >
          About &amp; Credits · Terms · Privacy · Cookies
        </button>
      </footer>
    </div>
  )
}
