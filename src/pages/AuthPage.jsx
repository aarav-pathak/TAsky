import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import {
  signInWithEmail,
  signUpWithEmail,
  signInWithGoogle,
  handleGoogleRedirectResult,
  sendPhoneOtp,
  verifyPhoneOtp,
  clearRecaptcha,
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
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') return 'Incorrect email or password.'
  if (code === 'auth/email-already-in-use') return 'An account with this email already exists. Try signing in.'
  if (code === 'auth/weak-password') return 'Password must be at least 6 characters.'
  if (code === 'auth/invalid-email') return 'Please enter a valid email address.'
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Sign-in popup was closed before completing.'
  }
  if (code === 'auth/popup-blocked') return 'Popup was blocked. Redirecting to Google sign-in…'
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists with this email using a different sign-in method.'
  }
  if (code === 'auth/invalid-phone-number') return 'Please enter a valid phone number with country code.'
  if (code === 'auth/missing-phone-number') return 'Please enter your phone number.'
  if (code === 'auth/invalid-verification-code') return 'Invalid verification code. Please check and try again.'
  if (code === 'auth/code-expired') return 'Verification code expired. Please request a new one.'
  if (code === 'auth/captcha-check-failed') return 'reCAPTCHA verification failed. Please try again.'
  if (code === 'auth/quota-exceeded') return 'SMS quota exceeded. Please try again later or use email.'
  if (code === 'auth/network-request-failed') return 'Network error. Check your internet connection and try again.'
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a moment and try again.'
  if (code === 'auth/operation-not-allowed') return 'This sign-in method is not enabled in Firebase Console.'
  if (code === 'auth/unauthorized-domain') return 'This domain is not authorized in Firebase Console.'
  return err?.message || 'Authentication failed.'
}

const COUNTRY_CODES = [
  { code: '+1', label: 'US/CA (+1)' },
  { code: '+91', label: 'IN (+91)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+61', label: 'AU (+61)' },
  { code: '+65', label: 'SG (+65)' },
  { code: '+49', label: 'DE (+49)' },
  { code: '+971', label: 'AE (+971)' },
]

export default function AuthPage() {
  const [mode, setMode] = useState('signin') // 'signin' | 'signup'
  const [authMethod, setAuthMethod] = useState('email') // 'email' | 'phone'
  const [step, setStep] = useState('email') // 'email' | 'password' | 'otp' | 'onboarding'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [countryCode, setCountryCode] = useState('+91')
  const [phoneInput, setPhoneInput] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [confirmationResult, setConfirmationResult] = useState(null)
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const emailInputRef = useRef(null)
  const pendingOnboardingRef = useRef(false)
  const authLockRef = useRef(false)
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()
  const { theme, toggleTheme } = useTheme()

  useEffect(() => () => clearRecaptcha(), [])

  useEffect(() => {
    handleGoogleRedirectResult()
      .then((result) => {
        if (result?.user) {
          const isNew =
            result.user.metadata?.creationTime &&
            result.user.metadata.creationTime === result.user.metadata.lastSignInTime
          if (isNew) {
            pendingOnboardingRef.current = true
            setDisplayName(result.user.displayName || result.user.email?.split('@')[0] || '')
            setStep('onboarding')
            pendingOnboardingRef.current = false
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
      navigate('/dashboard', { replace: true })
    }
  }, [user, authLoading, navigate, step])

  const focusAuthInput = () => {
    emailInputRef.current?.focus()
  }

  const handleEmailStep = (e) => {
    e.preventDefault()
    const trimmed = email.trim()
    if (!trimmed) {
      setError('Please enter your email address.')
      emailInputRef.current?.focus()
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Please enter a valid email address.')
      emailInputRef.current?.focus()
      return
    }
    setError('')
    setStep('password')
  }

  const handlePasswordSubmit = async (e) => {
    e.preventDefault()
    if (!password) {
      setError('Please enter your password.')
      return
    }
    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    setLoading(true)
    setError('')
    try {
      if (mode === 'signup') {
        pendingOnboardingRef.current = true
        await signUpWithEmail(email.trim(), password)
        setDisplayName(email.trim().split('@')[0])
        setStep('onboarding')
        pendingOnboardingRef.current = false
      } else {
        await signInWithEmail(email.trim(), password)
        navigate('/dashboard', { replace: true })
      }
    } catch (err) {
      pendingOnboardingRef.current = false
      if (mode === 'signin' && (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential')) {
        try {
          pendingOnboardingRef.current = true
          await signUpWithEmail(email.trim(), password)
          setDisplayName(email.trim().split('@')[0])
          setStep('onboarding')
          pendingOnboardingRef.current = false
        } catch (signUpErr) {
          pendingOnboardingRef.current = false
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
    if (authLockRef.current) return
    authLockRef.current = true
    setLoading(true)
    setError('')
    try {
      const result = await signInWithGoogle()
      if (result?.user) {
        const isNew =
          result.user.metadata?.creationTime &&
          result.user.metadata.creationTime === result.user.metadata.lastSignInTime
        if (isNew) {
          pendingOnboardingRef.current = true
          setDisplayName(result.user.displayName || result.user.email?.split('@')[0] || '')
          setStep('onboarding')
          pendingOnboardingRef.current = false
        } else {
          navigate('/dashboard', { replace: true })
        }
      }
    } catch (err) {
      setError(formatAuthError(err))
    } finally {
      authLockRef.current = false
      setLoading(false)
    }
  }

  const handlePhoneSendOtp = async (e) => {
    e.preventDefault()
    if (authLockRef.current) return
    const digits = phoneInput.replace(/[^\d]/g, '')
    if (digits.length < 6 || digits.length > 15) {
      setError('Please enter a valid phone number.')
      return
    }
    const e164 = `${countryCode}${digits}`
    authLockRef.current = true
    setLoading(true)
    setError('')
    try {
      const confirmation = await sendPhoneOtp(e164, 'recaptcha-container')
      setConfirmationResult(confirmation)
      setOtpCode('')
      setStep('otp')
    } catch (err) {
      setError(formatAuthError(err))
    } finally {
      authLockRef.current = false
      setLoading(false)
    }
  }

  const handleOtpVerify = async (e) => {
    e.preventDefault()
    if (authLockRef.current) return
    const cleanOtp = otpCode.replace(/\s+/g, '')
    if (cleanOtp.length < 6) {
      setError('Please enter the 6-digit verification code.')
      return
    }
    authLockRef.current = true
    setLoading(true)
    setError('')
    try {
      const result = await verifyPhoneOtp(confirmationResult, cleanOtp)
      clearRecaptcha()
      if (result?.user) {
        const isNew =
          result.user.metadata?.creationTime &&
          result.user.metadata.creationTime === result.user.metadata.lastSignInTime
        if (isNew) {
          pendingOnboardingRef.current = true
          setDisplayName(result.user.displayName || result.user.phoneNumber || '')
          setStep('onboarding')
          pendingOnboardingRef.current = false
        } else {
          navigate('/dashboard', { replace: true })
        }
      }
    } catch (err) {
      setError(formatAuthError(err))
    } finally {
      authLockRef.current = false
      setLoading(false)
    }
  }

  return (
    <div className="min-h-[100dvh] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] relative overflow-x-hidden bg-[#fafafa] dark:bg-[#141415] text-[#171717] dark:text-[#ededed] flex flex-col">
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
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center gap-6 p-4 sm:p-6">
        {step === 'onboarding' ? (
          <OnboardingWizard
            user={user}
            initialName={displayName}
            onComplete={() => navigate('/dashboard', { replace: true })}
          />
        ) : (
          <>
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
                  : step === 'otp'
                    ? 'Verify phone number'
                    : 'Enter your password'}
              </h1>
              <p className="text-[14px] text-[#525252] dark:text-[#a1a1a6] mb-5">
                {step === 'email'
                  ? 'Projects, tasks, notes, and meetings in one place.'
                  : step === 'otp'
                    ? `Enter the 6-digit code sent to ${countryCode}${phoneInput.replace(/[^\d]/g, '')}`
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
                  <div className="flex items-center gap-2 text-[12px]">
                    {[
                      { id: 'email', label: 'Email' },
                      { id: 'phone', label: 'Phone' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setAuthMethod(m.id)
                          setError('')
                        }}
                        className={
                          authMethod === m.id
                            ? 'px-3 py-1 rounded-md font-medium bg-[#2D6A4F]/15 dark:bg-[#2D6A4F]/35 text-[#1B4335] dark:text-[#95D5B2] border border-[#2D6A4F]/25 cursor-pointer'
                            : 'px-3 py-1 rounded-md font-medium text-[#5C6B64] dark:text-[#94A89E] hover:text-[#141917] dark:hover:text-[#F1F5F2] cursor-pointer'
                        }
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {authMethod === 'email' ? (
                    <form noValidate onSubmit={handleEmailStep} className="flex flex-col gap-3">
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="auth-email" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                          Email
                        </label>
                        <input
                          ref={emailInputRef}
                          id="auth-email"
                          type="email"
                          autoFocus
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value)
                            if (error) setError('')
                          }}
                          placeholder="name@company.com"
                          className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#1E2824] border border-[#1B4335]/15 dark:border-[#95D5B2]/15 text-[#141917] dark:text-[#F1F5F2] placeholder:text-[#5C6B64] dark:placeholder:text-[#94A89E] focus:outline-none focus:border-[#2D6A4F] transition-colors"
                        />
                      </div>
                      <Button type="submit" variant="accent" className="w-full h-10">
                        <span>Continue</span>
                        <ArrowRight size={16} strokeWidth={1.5} />
                      </Button>
                    </form>
                  ) : (
                    <form noValidate onSubmit={handlePhoneSendOtp} className="flex flex-col gap-3">
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="auth-phone" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                          Phone number
                        </label>
                        <div className="flex gap-2">
                          <select
                            aria-label="Country code"
                            value={countryCode}
                            onChange={(e) => setCountryCode(e.target.value)}
                            className="h-10 px-2 rounded-lg text-[13px] font-mono-tabular bg-[#fafafa] dark:bg-[#1E2824] border border-[#1B4335]/15 dark:border-[#95D5B2]/15 text-[#141917] dark:text-[#F1F5F2] focus:outline-none focus:border-[#2D6A4F]"
                          >
                            {COUNTRY_CODES.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <input
                            id="auth-phone"
                            type="tel"
                            inputMode="tel"
                            value={phoneInput}
                            onChange={(e) => {
                              setPhoneInput(e.target.value)
                              if (error) setError('')
                            }}
                            placeholder="9876543210"
                            className="flex-1 min-w-0 h-10 px-3 rounded-lg text-[14px] font-mono-tabular bg-[#fafafa] dark:bg-[#1E2824] border border-[#1B4335]/15 dark:border-[#95D5B2]/15 text-[#141917] dark:text-[#F1F5F2] placeholder:text-[#5C6B64] dark:placeholder:text-[#94A89E] focus:outline-none focus:border-[#2D6A4F] transition-colors"
                          />
                        </div>
                      </div>
                      <Button type="submit" variant="accent" disabled={loading} className="w-full h-10">
                        <span>{loading ? 'Sending code…' : 'Send verification code'}</span>
                        <ArrowRight size={16} strokeWidth={1.5} />
                      </Button>
                    </form>
                  )}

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
              ) : step === 'otp' ? (
                <form noValidate onSubmit={handleOtpVerify} className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="auth-otp" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                      Verification code
                    </label>
                    <input
                      id="auth-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      autoFocus
                      value={otpCode}
                      onChange={(e) => {
                        setOtpCode(e.target.value.replace(/[^\d]/g, ''))
                        if (error) setError('')
                      }}
                      placeholder="123456"
                      className="h-10 px-3 rounded-lg text-[14px] font-mono-tabular tracking-widest bg-[#fafafa] dark:bg-[#1E2824] border border-[#1B4335]/15 dark:border-[#95D5B2]/15 text-[#141917] dark:text-[#F1F5F2] placeholder:text-[#5C6B64] dark:placeholder:text-[#94A89E] focus:outline-none focus:border-[#2D6A4F] transition-colors"
                    />
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={loading}
                      onClick={() => {
                        clearRecaptcha()
                        setConfirmationResult(null)
                        setStep('email')
                        setError('')
                      }}
                      className="h-10 px-3"
                    >
                      <ArrowLeft size={16} strokeWidth={1.5} />
                      <span>Back</span>
                    </Button>
                    <Button type="submit" variant="accent" disabled={loading} className="flex-1 h-10">
                      {loading ? 'Verifying…' : 'Verify & continue'}
                    </Button>
                  </div>
                </form>
              ) : (
                <form noValidate onSubmit={handlePasswordSubmit} className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="auth-password" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                      Password
                    </label>
                    <input
                      id="auth-password"
                      type="password"
                      autoFocus
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value)
                        if (error) setError('')
                      }}
                      placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                      className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#232325] border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] placeholder:text-[#737373] dark:placeholder:text-[#85858b] focus:outline-none focus:border-[#235347] dark:focus:border-[#8EB69B] transition-colors"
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

            <DownloadAppCard dismissible className="max-w-6xl" />
          </>
        )}
        <div id="recaptcha-container" aria-hidden="true" />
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
