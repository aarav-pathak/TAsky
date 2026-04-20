// src/pages/AuthPage.jsx
// ─────────────────────────────────────────────────────────────────
// Combined Login / Signup page with Google sign-in.
// Tabs toggle between "Sign in" and "Create account" modes.
// ─────────────────────────────────────────────────────────────────
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { signInWithEmail, signUpWithEmail, signInWithGoogle } from '../lib/auth'

// ── Google Icon ────────────────────────────────────────────────
function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
      <path fill="#EA4335" d="M24 9.5c3.14 0 5.95 1.08 8.17 2.85l6.1-6.1C34.46 3.1 29.55 1 24 1 14.82 1 7.07 6.48 3.69 14.17l7.09 5.51C12.5 13.36 17.76 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.1 24.55c0-1.64-.15-3.22-.42-4.73H24v9.17h12.42c-.54 2.9-2.17 5.36-4.63 7.01l7.18 5.58C43.19 37.17 46.1 31.3 46.1 24.55z"/>
      <path fill="#FBBC05" d="M10.78 28.32A14.5 14.5 0 0 1 9.5 24c0-1.5.26-2.95.72-4.32l-7.09-5.51A23.02 23.02 0 0 0 1 24c0 3.7.88 7.2 2.44 10.28l7.34-5.96z"/>
      <path fill="#34A853" d="M24 47c5.55 0 10.2-1.84 13.6-4.99l-7.18-5.58c-1.88 1.27-4.3 2.02-6.42 2.02-6.24 0-11.5-3.86-13.22-9.13l-7.34 5.96C7.07 41.52 14.82 47 24 47z"/>
    </svg>
  )
}

// ── CheckSquare brand icon ─────────────────────────────────────
function BrandIcon({ size = 18, color = '#fff' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  )
}

// ── Friendly Firebase error messages ──────────────────────────
function friendlyError(code) {
  switch (code) {
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password.'
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.'
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.'
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed. Please try again.'
    case 'auth/network-request-failed':
      return 'Network error — check your connection.'
    default:
      return 'Something went wrong. Please try again.'
  }
}

export default function AuthPage() {
  const navigate       = useNavigate()
  const { user, loading } = useAuth()

  const [tab, setTab]         = useState('signin') // 'signin' | 'signup'
  const [email, setEmail]     = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy]       = useState(false)
  const [error, setError]     = useState('')

  // Redirect already-authenticated users straight to dashboard
  useEffect(() => {
    if (!loading && user) navigate('/dashboard', { replace: true })
  }, [user, loading, navigate])

  const clearError = () => setError('')

  // ── Email/Password submit ────────────────────────────────────
  async function handleEmailSubmit(e) {
    e.preventDefault()
    clearError()
    setBusy(true)
    try {
      if (tab === 'signin') {
        await signInWithEmail(email, password)
      } else {
        await signUpWithEmail(email, password)
      }
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(friendlyError(err.code))
    } finally {
      setBusy(false)
    }
  }

  // ── Google sign-in ───────────────────────────────────────────
  async function handleGoogle() {
    clearError()
    setBusy(true)
    try {
      await signInWithGoogle()
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(friendlyError(err.code))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-container">
      <div className="auth-card">

        {/* Logo */}
        <div className="auth-logo">
          <div className="auth-logo-icon">
            <BrandIcon size={16} color="#fff" />
          </div>
          <span className="auth-logo-label">TaskFlow</span>
        </div>

        {/* Heading */}
        <h1 className="auth-heading">
          {tab === 'signin' ? 'Welcome back' : 'Create an account'}
        </h1>
        <p className="auth-subheading">
          {tab === 'signin'
            ? 'Sign in to continue to your workspace.'
            : 'Start organizing your work in seconds.'}
        </p>

        {/* Tab toggle */}
        <div className="tab-group" role="tablist">
          <button
            role="tab"
            id="tab-signin"
            aria-selected={tab === 'signin'}
            className={`tab-btn ${tab === 'signin' ? 'active' : ''}`}
            onClick={() => { setTab('signin'); clearError() }}
          >
            Sign in
          </button>
          <button
            role="tab"
            id="tab-signup"
            aria-selected={tab === 'signup'}
            className={`tab-btn ${tab === 'signup' ? 'active' : ''}`}
            onClick={() => { setTab('signup'); clearError() }}
          >
            Create account
          </button>
        </div>

        {/* Error banner */}
        {error && (
          <div className="error-banner" role="alert">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{flexShrink:0,marginTop:1}}>
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            {error}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleEmailSubmit} noValidate>
          <div className="form-group">
            <label className="form-label" htmlFor="auth-email">Email address</label>
            <input
              id="auth-email"
              type="email"
              className="form-input"
              placeholder="you@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              autoComplete="email"
              disabled={busy}
            />
          </div>

          <div className="form-group" style={{marginBottom:'1.25rem'}}>
            <label className="form-label" htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              className="form-input"
              placeholder={tab === 'signup' ? 'Min. 6 characters' : '••••••••'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              autoComplete={tab === 'signin' ? 'current-password' : 'new-password'}
              disabled={busy}
            />
          </div>

          <button
            id="btn-email-submit"
            type="submit"
            className="btn-primary"
            disabled={busy || !email || !password}
          >
            {busy && <span className="spinner" />}
            {tab === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        {/* Divider */}
        <div className="divider">
          <div className="divider-line" />
          <span className="divider-text">or</span>
          <div className="divider-line" />
        </div>

        {/* Google */}
        <button
          id="btn-google-signin"
          type="button"
          className="btn-google"
          onClick={handleGoogle}
          disabled={busy}
        >
          <GoogleIcon />
          Continue with Google
        </button>

      </div>
    </div>
  )
}
